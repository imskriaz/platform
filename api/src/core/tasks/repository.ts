import { randomUUID } from 'node:crypto';
import { withReadOnlyTransaction, withTransaction } from '../../database/pool.ts';
import type { BackgroundTask, EnqueueTaskInput, TaskAttemptLog, TaskQueueSnapshot } from './types.ts';
import { MAX_TASK_TYPES, validateTaskDate, validateTaskInput, validateTaskQueue, validateTaskType } from './validation.ts';
import type { PoolClient } from 'pg';
import { TASK_WORKER_MAX_BATCH_SIZE, taskResourceConfiguration, validateTaskResourceConfiguration, type TaskResourceConfiguration } from './configuration.ts';

const MAX_BACKOFF_MS = 15 * 60_000;

export class TaskQueueFullError extends Error {
  readonly code = 'task_queue_full';
  constructor() { super('The background queue is full. Retry after existing work is processed.'); }
}

export async function configureTaskAdmission(client: PoolClient, configuration = taskResourceConfiguration()): Promise<void> {
  await client.query(`SELECT set_config('app.task_active_capacity', $1, true),
    set_config('app.task_stored_capacity', $2, true)`, [String(configuration.activeCapacity), String(configuration.storedCapacity)]);
}

export class TaskRepository {
  readonly resources: TaskResourceConfiguration;
  readonly writeTransaction: typeof withTransaction;
  readonly readTransaction: typeof withReadOnlyTransaction;

  constructor(resources = taskResourceConfiguration(), transactions: { write?: typeof withTransaction; read?: typeof withReadOnlyTransaction } = {}) {
    this.resources = validateTaskResourceConfiguration(resources);
    this.writeTransaction = transactions.write ?? withTransaction;
    this.readTransaction = transactions.read ?? withReadOnlyTransaction;
  }

  async enqueue(input: EnqueueTaskInput): Promise<string | null> {
    const task = validateTaskInput(input);
    return this.writeTransaction({ networkId: task.networkId, siteId: task.siteId, taskProducer: true },
      (client) => this.enqueueInTransaction(client, task));
  }

  /** Host callers keep task admission atomic with their authorized business fence. */
  async enqueueInTransaction(client: PoolClient, input: EnqueueTaskInput): Promise<string | null> {
      const task = validateTaskInput(input);
      await configureTaskAdmission(client, this.resources);
      await client.query('SAVEPOINT enqueue_background_task');
      try {
        await client.query(`
          INSERT INTO background_tasks
            (task_type, queue_key, payload, network_id, site_id, priority, max_attempts, available_at, deduplication_key,
             plugin_origin, plugin_owner_key, plugin_version, plugin_generation, plugin_task_key, plugin_requester_user_id)
          VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, COALESCE($8, NOW()), $9, $10, $11, $12, $13, $14, $15)
        `, [task.taskType, task.queueKey, JSON.stringify(task.payload), task.networkId ?? null, task.siteId ?? null,
          task.priority, task.maxAttempts, task.availableAt ?? null, task.deduplicationKey ?? null,
          task.pluginAuthority?.origin ?? null, task.pluginAuthority?.ownerKey ?? null, task.pluginAuthority?.version ?? null,
          task.pluginAuthority?.generation ?? null, task.pluginAuthority?.taskKey ?? null, task.pluginAuthority?.requesterUserId ?? null]);
        await client.query('RELEASE SAVEPOINT enqueue_background_task');
      } catch (error) {
        await client.query('ROLLBACK TO SAVEPOINT enqueue_background_task');
        await client.query('RELEASE SAVEPOINT enqueue_background_task');
        if (isTaskDeduplicationConflict(error)) return null;
        if (isTaskQueueFull(error)) throw new TaskQueueFullError();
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
  }

  async claim(queueKey: string, taskTypes: readonly string[] | undefined, limit: number, now = new Date()): Promise<BackgroundTask[]> {
    validateTaskQueue(queueKey);
    validateTaskDate(now);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > TASK_WORKER_MAX_BATCH_SIZE) throw new Error('Invalid task claim limit');
    if (taskTypes && taskTypes.length > MAX_TASK_TYPES) throw new Error('Task type capacity exceeded');
    taskTypes?.forEach(validateTaskType);
    const boundedLimit = limit;
    const leaseUntil = new Date(now.getTime() + this.resources.leaseMs);
    return this.writeTransaction({ taskWorker: true }, async (client) => {
      // A claim consumes an attempt, including process death. Recover a bounded
      // set before selecting new work; an exhausted lease becomes terminal.
      await client.query(`
        WITH expired AS (
          SELECT id FROM background_tasks
          WHERE queue_key = $1 AND status = 'running' AND lease_expires_at <= $2
          ORDER BY lease_expires_at, id FOR UPDATE SKIP LOCKED LIMIT $3
        ), recovered AS (
          UPDATE background_tasks task SET
            status = CASE WHEN attempt_count >= max_attempts THEN 'failed' ELSE 'pending' END,
            available_at = $2 + (LEAST($4, 1000 * power(2, LEAST(10, GREATEST(0, attempt_count - 1)))) * interval '1 millisecond'),
            lease_token = NULL, lease_expires_at = NULL, last_error_code = 'lease_expired'
          FROM expired WHERE task.id = expired.id
          RETURNING task.id, task.attempt_count, task.status
        )
        INSERT INTO background_task_attempts (task_id, attempt_number, outcome, error_code, duration_ms)
        SELECT id, attempt_count, CASE WHEN status = 'failed' THEN 'failed' ELSE 'retry' END, 'lease_expired', 0
        FROM recovered
        ON CONFLICT (task_id, attempt_number) DO NOTHING
      `, [queueKey, now, boundedLimit, MAX_BACKOFF_MS]);
      if (taskTypes?.length === 0) return [];
      const result = await client.query<Record<string, unknown>>(`
        WITH candidates AS (
          SELECT id FROM background_tasks
          WHERE queue_key = $1 AND ($2::text[] IS NULL OR task_type = ANY($2::text[]))
            AND attempt_count < max_attempts
            AND status = 'pending' AND available_at <= $3
          ORDER BY priority DESC, available_at, id
          FOR UPDATE SKIP LOCKED
          LIMIT $4
        )
        UPDATE background_tasks task
        SET status = 'running', lease_token = $5::uuid, lease_expires_at = $6,
          attempt_count = task.attempt_count + 1, completed_at = NULL
        FROM candidates
        WHERE task.id = candidates.id
        RETURNING task.*
      `, [queueKey, taskTypes ? [...taskTypes] : null, now, boundedLimit, randomUUID(), leaseUntil]);
      return result.rows.map(toTask);
    });
  }

  async complete(task: Pick<BackgroundTask, 'id' | 'leaseToken'>, durationMs = 0, now = new Date()): Promise<boolean> {
    validateTaskDate(now);
    if (!task.leaseToken) return false;
    return this.writeTransaction({ taskWorker: true }, async (client) => {
      const result = await client.query<{ attempt_count: number }>(`
        UPDATE background_tasks SET status = 'completed', lease_token = NULL,
          lease_expires_at = NULL, completed_at = $3
        WHERE id = $1 AND status = 'running' AND lease_token = $2::uuid AND lease_expires_at > $3
        RETURNING attempt_count
      `, [task.id, task.leaseToken, now]);
      if (result.rowCount !== 1) return false;
      await writeAttempt(client, task.id, result.rows[0]!.attempt_count, 'completed', durationMs);
      return true;
    });
  }

  async fail(task: Pick<BackgroundTask, 'id' | 'leaseToken' | 'attemptCount' | 'maxAttempts'>, errorCode: string, now = new Date(), durationMs = 0, retryable = true): Promise<'retry' | 'failed' | 'lost'> {
    if (typeof retryable !== 'boolean') throw new Error('Task failure retryability must be a boolean.');
    validateTaskDate(now);
    if (!task.leaseToken) return 'lost';
    const safeCode = safeErrorCode(errorCode);
    return this.writeTransaction({ taskWorker: true }, async (client) => {
      const nextAttempt = task.attemptCount;
      const terminal = !retryable || nextAttempt >= task.maxAttempts;
      const delay = Math.min(MAX_BACKOFF_MS, 1_000 * (2 ** Math.min(10, Math.max(0, nextAttempt - 1))));
      const result = await client.query(`
        UPDATE background_tasks SET status = $3, attempt_count = $4,
          available_at = CASE WHEN $3 = 'pending' THEN $5 ELSE available_at END,
          lease_token = NULL, lease_expires_at = NULL, last_error_code = $6
        WHERE id = $1 AND status = 'running' AND lease_token = $2::uuid AND lease_expires_at > $7
      `, [task.id, task.leaseToken, terminal ? 'failed' : 'pending', nextAttempt,
        new Date(now.getTime() + delay), safeCode, now]);
      if (result.rowCount !== 1) return 'lost';
      await writeAttempt(client, task.id, nextAttempt, terminal ? 'failed' : 'retry', durationMs, safeCode);
      return terminal ? 'failed' : 'retry';
    });
  }

  async renew(task: Pick<BackgroundTask, 'id' | 'leaseToken'>, now = new Date()): Promise<boolean> {
    validateTaskDate(now);
    if (!task.leaseToken) return false;
    return this.writeTransaction({ taskWorker: true }, async (client) => {
      const result = await client.query(`UPDATE background_tasks SET lease_expires_at = $3
        WHERE id = $1 AND status = 'running' AND lease_token = $2::uuid AND lease_expires_at > $4`,
      [task.id, task.leaseToken, new Date(now.getTime() + this.resources.leaseMs), now]);
      return result.rowCount === 1;
    });
  }

  async cleanup(queueKey: string, now = new Date()): Promise<number> {
    validateTaskQueue(queueKey);
    validateTaskDate(now);
    return this.writeTransaction({ taskWorker: true }, async (client) => {
      const result = await client.query(`WITH obsolete AS (
        SELECT id FROM background_tasks WHERE queue_key = $1
          AND status IN ('completed', 'failed') AND updated_at < $2
        ORDER BY updated_at, id FOR UPDATE SKIP LOCKED LIMIT $3
      ) DELETE FROM background_tasks task USING obsolete WHERE task.id = obsolete.id`,
      [queueKey, new Date(now.getTime() - this.resources.retentionMs), this.resources.cleanupBatchSize]);
      return result.rowCount ?? 0;
    });
  }

  async snapshot(queueKey: string): Promise<TaskQueueSnapshot> {
    validateTaskQueue(queueKey);
    return this.readTransaction({ platformAdmin: true }, async (client) => {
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

async function writeAttempt(client: PoolClient, taskId: string, attempt: number, outcome: TaskAttemptLog['outcome'], durationMs: number, errorCode?: string): Promise<void> {
  await client.query(`INSERT INTO background_task_attempts (task_id, attempt_number, outcome, error_code, duration_ms)
    VALUES ($1, $2, $3, $4, $5)`, [taskId, attempt, outcome, errorCode ?? null,
    Number.isFinite(durationMs) ? Math.min(600_000, Math.max(0, Math.round(durationMs))) : 0]);
}

function safeErrorCode(code: string): string {
  const cleaned = code.replace(/[^a-z0-9_.-]/giu, '_').toLowerCase();
  return (/^[a-z]/u.test(cleaned) ? cleaned : `task_${cleaned}`).slice(0, 80) || 'task_failed';
}

function isTaskQueueFull(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'PQT01');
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
    ...(row.plugin_origin ? { pluginAuthority: { origin: row.plugin_origin as 'requester' | 'scheduled', ownerKey: String(row.plugin_owner_key), version: String(row.plugin_version), generation: String(row.plugin_generation), taskKey: String(row.plugin_task_key), ...(row.plugin_requester_user_id == null ? {} : { requesterUserId: String(row.plugin_requester_user_id) }) } } : {}),
  };
}
