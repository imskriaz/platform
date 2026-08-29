import { randomUUID } from 'node:crypto';
import { withReadOnlyTransaction, withTransaction } from '../../database/pool.ts';
import type { BackgroundTask, EnqueueTaskInput, TaskAttemptLog, TaskQueueSnapshot } from './types.ts';
import { validateTaskInput } from './validation.ts';

const LEASE_MS = 2 * 60_000;
const MAX_BACKOFF_MS = 15 * 60_000;

export class TaskRepository {
  async enqueue(input: EnqueueTaskInput): Promise<string | null> {
    const task = validateTaskInput(input);
    return withTransaction({ networkId: task.networkId, siteId: task.siteId, taskProducer: true }, async (client) => {
      await client.query('SAVEPOINT enqueue_background_task');
      try {
        await client.query(`
          INSERT INTO background_tasks
            (task_type, queue_key, payload, network_id, site_id, priority, max_attempts, available_at, deduplication_key)
          VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, COALESCE($8, NOW()), $9)
        `, [task.taskType, task.queueKey, JSON.stringify(task.payload), task.networkId ?? null, task.siteId ?? null,
          task.priority, task.maxAttempts, task.availableAt ?? null, task.deduplicationKey ?? null]);
        await client.query('RELEASE SAVEPOINT enqueue_background_task');
      } catch (error) {
        await client.query('ROLLBACK TO SAVEPOINT enqueue_background_task');
        await client.query('RELEASE SAVEPOINT enqueue_background_task');
        if (isTaskDeduplicationConflict(error)) return null;
        throw error;
      }

      // RETURNING and ON CONFLICT both require row visibility under forced
      // RLS. Producers stay write-only; the savepoint above handles the
      // deduplication race and this client-local sequence value identifies a
      // successful insert without broadening queue reads.
      const identity = await client.query<{ id: string }>(
        "SELECT currval('background_tasks_id_seq'::regclass)::text AS id",
      );
      return identity.rows[0]?.id ?? null;
    });
  }

  async claim(queueKey: string, taskTypes: readonly string[], limit: number, now = new Date()): Promise<BackgroundTask[]> {
    if (taskTypes.length === 0 || limit < 1) return [];
    const boundedLimit = Math.min(64, Math.max(1, Math.trunc(limit)));
    const leaseUntil = new Date(now.getTime() + LEASE_MS);
    return withTransaction({ taskWorker: true }, async (client) => {
      const result = await client.query<Record<string, unknown>>(`
        WITH candidates AS (
          SELECT id FROM background_tasks
          WHERE queue_key = $1 AND task_type = ANY($2::text[])
            AND attempt_count < max_attempts
            AND ((status = 'pending' AND available_at <= $3)
              OR (status = 'running' AND lease_expires_at <= $3))
          ORDER BY priority DESC, available_at, id
          FOR UPDATE SKIP LOCKED
          LIMIT $4
        )
        UPDATE background_tasks task
        SET status = 'running', lease_token = $5::uuid, lease_expires_at = $6
        FROM candidates
        WHERE task.id = candidates.id
        RETURNING task.*
      `, [queueKey, [...taskTypes], now, boundedLimit, randomUUID(), leaseUntil]);
      return result.rows.map(toTask);
    });
  }

  async complete(task: Pick<BackgroundTask, 'id' | 'leaseToken'>): Promise<boolean> {
    if (!task.leaseToken) return false;
    return withTransaction({ taskWorker: true }, async (client) => {
      const result = await client.query(`
        UPDATE background_tasks SET status = 'completed', lease_token = NULL,
          lease_expires_at = NULL, completed_at = NOW()
        WHERE id = $1 AND status = 'running' AND lease_token = $2::uuid
      `, [task.id, task.leaseToken]);
      return result.rowCount === 1;
    });
  }

  async fail(task: Pick<BackgroundTask, 'id' | 'leaseToken' | 'attemptCount' | 'maxAttempts'>, errorCode: string, now = new Date()): Promise<'retry' | 'failed' | 'lost'> {
    if (!task.leaseToken) return 'lost';
    const safeCode = errorCode.replace(/[^a-z0-9_.-]/gi, '_').toLowerCase().slice(0, 80) || 'task_failed';
    return withTransaction({ taskWorker: true }, async (client) => {
      const nextAttempt = task.attemptCount + 1;
      const terminal = nextAttempt >= task.maxAttempts;
      const delay = Math.min(MAX_BACKOFF_MS, 1_000 * (2 ** Math.min(10, Math.max(0, nextAttempt - 1))));
      const result = await client.query(`
        UPDATE background_tasks SET status = $3, attempt_count = $4,
          available_at = CASE WHEN $3 = 'pending' THEN $5 ELSE available_at END,
          lease_token = NULL, lease_expires_at = NULL, last_error_code = $6
        WHERE id = $1 AND status = 'running' AND lease_token = $2::uuid
      `, [task.id, task.leaseToken, terminal ? 'failed' : 'pending', nextAttempt,
        new Date(now.getTime() + delay), safeCode]);
      if (result.rowCount !== 1) return 'lost';
      await client.query(`
        INSERT INTO background_task_attempts (task_id, attempt_number, outcome, error_code, duration_ms)
        VALUES ($1, $2, $3, $4, 0)
      `, [task.id, nextAttempt, terminal ? 'failed' : 'retry', safeCode]);
      return terminal ? 'failed' : 'retry';
    });
  }

  async logAttempt(taskId: string, attemptNumber: number, outcome: TaskAttemptLog['outcome'], durationMs: number, errorCode?: string): Promise<void> {
    await withTransaction({ taskWorker: true }, async (client) => {
      await client.query(`
        INSERT INTO background_task_attempts (task_id, attempt_number, outcome, error_code, duration_ms)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (task_id, attempt_number) DO UPDATE SET outcome = EXCLUDED.outcome,
          error_code = EXCLUDED.error_code, duration_ms = EXCLUDED.duration_ms
      `, [taskId, attemptNumber, outcome, errorCode ?? null, Math.min(600_000, Math.max(0, Math.round(durationMs)))]);
    });
  }

  async snapshot(queueKey: string): Promise<TaskQueueSnapshot> {
    return withReadOnlyTransaction({ platformAdmin: true }, async (client) => {
      const result = await client.query<{ pending: string; running: string; failed: string; completed_last_hour: string; oldest_pending_at: Date | null }>(`
        SELECT COUNT(*) FILTER (WHERE status = 'pending')::text AS pending,
          COUNT(*) FILTER (WHERE status = 'running')::text AS running,
          COUNT(*) FILTER (WHERE status = 'failed')::text AS failed,
          COUNT(*) FILTER (WHERE status = 'completed' AND completed_at >= NOW() - INTERVAL '1 hour')::text AS completed_last_hour,
          MIN(available_at) FILTER (WHERE status = 'pending') AS oldest_pending_at
        FROM background_tasks WHERE queue_key = $1
      `, [queueKey]);
      const row = result.rows[0];
      return { queueKey, pending: Number(row?.pending ?? 0), running: Number(row?.running ?? 0), failed: Number(row?.failed ?? 0), completedLastHour: Number(row?.completed_last_hour ?? 0), ...(row?.oldest_pending_at ? { oldestPendingAt: new Date(row.oldest_pending_at) } : {}) };
    });
  }
}

function isTaskDeduplicationConflict(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const postgresError = error as { code?: unknown; constraint?: unknown };
  return postgresError.code === '23505'
    && postgresError.constraint === 'background_tasks_active_dedup_idx';
}

function toTask(row: Record<string, unknown>): BackgroundTask {
  return {
    id: String(row.id), taskType: String(row.task_type), queueKey: String(row.queue_key),
    payload: (row.payload ?? {}) as Record<string, unknown>, networkId: row.network_id == null ? undefined : String(row.network_id),
    siteId: row.site_id == null ? undefined : String(row.site_id), priority: Number(row.priority), status: row.status as BackgroundTask['status'],
    attemptCount: Number(row.attempt_count), maxAttempts: Number(row.max_attempts), availableAt: new Date(String(row.available_at)),
    leaseToken: row.lease_token == null ? undefined : String(row.lease_token), leaseExpiresAt: row.lease_expires_at == null ? undefined : new Date(String(row.lease_expires_at)),
    deduplicationKey: row.deduplication_key == null ? undefined : String(row.deduplication_key), lastErrorCode: row.last_error_code == null ? undefined : String(row.last_error_code),
    createdAt: new Date(String(row.created_at)), updatedAt: new Date(String(row.updated_at)), completedAt: row.completed_at == null ? undefined : new Date(String(row.completed_at)),
  };
}
