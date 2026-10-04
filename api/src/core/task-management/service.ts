import { withReadOnlyTransaction, withTransaction, type TransactionContext } from '../../database/pool.ts';
import type { PoolClient } from 'pg';
import { configureTaskAdmission } from '../tasks/repository.ts';
import { CONNECTION_TASK_TYPE } from '../channels/connection-task-configuration.ts';
import { MAX_TASK_ATTEMPTS } from '../tasks/validation.ts';

export type QueueTaskStatus = 'pending' | 'running' | 'completed' | 'failed';

export type QueueTaskSummary = {
  id: string;
  taskType: string;
  queueKey: string;
  networkId?: string;
  siteId?: string;
  priority: number;
  status: QueueTaskStatus;
  attemptCount: number;
  maxAttempts: number;
  availableAt: string;
  leaseExpiresAt?: string;
  lastErrorCode?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
};

export type QueueTaskDetail = QueueTaskSummary & {
  payload: Record<string, unknown>;
  deduplicationKey?: string;
  attempts: readonly QueueTaskAttempt[];
};

export type QueueTaskAttempt = {
  id: string;
  taskId: string;
  attemptNumber: number;
  outcome: 'completed' | 'retry' | 'failed';
  errorCode?: string;
  durationMs: number;
  createdAt: string;
};

export type QueueTaskListInput = {
  queueKey?: string;
  status?: QueueTaskStatus;
  taskType?: string;
  limit?: number;
  offset?: number;
};

export type QueueTaskListResult = {
  items: readonly QueueTaskSummary[];
  page: { limit: number; offset: number; total: number; hasMore: boolean };
};

export type QueueHealthSnapshot = {
  generatedAt: string;
  queues: readonly {
    queueKey: string;
    pending: number;
    running: number;
    failed: number;
    completedLastHour: number;
    oldestPendingAt?: string;
  }[];
};

export class QueueTaskNotFoundError extends Error {}
export class QueueTaskMutationRejectedError extends Error {}
export class QueueTaskForbiddenError extends Error {}

export type QueueTaskActor = { userId: string; platformAdmin: boolean };

type TransactionRunner = <T>(context: TransactionContext, operation: (client: PoolClient) => Promise<T>) => Promise<T>;

// Keep administrative reads deliberately projection-based. This prevents payloads and
// future ledger columns from leaking into summary paths and keeps row width bounded.
const TASK_SUMMARY_COLUMNS = `id::text AS id, task_type, queue_key, network_id, site_id, priority, status,
  attempt_count, max_attempts, available_at, lease_expires_at,
  last_error_code, created_at, updated_at, completed_at`;
const TASK_DETAIL_COLUMNS = `${TASK_SUMMARY_COLUMNS}, payload, deduplication_key`;

/**
 * Administrative operations over the durable PostgreSQL task ledger.
 *
 * This service deliberately does not claim tasks or run handlers. The central
 * task repository remains the sole worker/scheduler authority; this layer is
 * limited to bounded inspection and explicit operator controls.
 */
export class QueueManagementService {
  private readonly readTransaction: TransactionRunner;
  private readonly writeTransaction: TransactionRunner;

  constructor(
    readTransaction: TransactionRunner = withReadOnlyTransaction,
    writeTransaction: TransactionRunner = withTransaction,
  ) {
    this.readTransaction = readTransaction;
    this.writeTransaction = writeTransaction;
  }

  async list(actor: QueueTaskActor, input: QueueTaskListInput = {}): Promise<QueueTaskListResult> {
    const context = taskAdminContext(actor);
    const limit = boundedInteger(input.limit, 50, 1, 100);
    const offset = boundedInteger(input.offset, 0, 0, 1_000_000);
    const queueKey = optionalToken(input.queueKey, 80);
    const taskType = optionalToken(input.taskType, 120);
    const status = input.status;
    return this.readTransaction(context, async (client) => {
      const args: unknown[] = [];
      const predicates: string[] = [];
      if (queueKey) { args.push(queueKey); predicates.push(`queue_key = $${args.length}`); }
      if (taskType) { args.push(taskType); predicates.push(`task_type = $${args.length}`); }
      if (status) { args.push(status); predicates.push(`status = $${args.length}`); }
      const where = predicates.length ? `WHERE ${predicates.join(' AND ')}` : '';
      const count = await client.query<{ total: string }>(`SELECT COUNT(*)::text AS total FROM background_tasks ${where}`, args);
      args.push(limit, offset);
      const rows = await client.query<Record<string, unknown>>(`
        SELECT ${TASK_SUMMARY_COLUMNS}
        FROM background_tasks ${where}
        ORDER BY created_at DESC, id DESC
        LIMIT $${args.length - 1} OFFSET $${args.length}
      `, args);
      return {
        items: rows.rows.map(toSummary),
        page: { limit, offset, total: Number(count.rows[0]?.total ?? 0), hasMore: offset + rows.rows.length < Number(count.rows[0]?.total ?? 0) },
      };
    });
  }

  async health(actor: QueueTaskActor): Promise<QueueHealthSnapshot> {
    const context = taskAdminContext(actor);
    return this.readTransaction(context, async (client) => {
      const result = await client.query<Record<string, unknown>>(`
        WITH queue_keys AS (
          SELECT DISTINCT queue_key FROM background_tasks ORDER BY queue_key LIMIT 100
        )
        SELECT q.queue_key, counts.pending, counts.running, counts.failed,
          counts.completed_last_hour, counts.oldest_pending_at FROM queue_keys q
        CROSS JOIN LATERAL (
          SELECT COUNT(*) FILTER (WHERE status = 'pending')::text AS pending,
            COUNT(*) FILTER (WHERE status = 'running')::text AS running,
            COUNT(*) FILTER (WHERE status = 'failed')::text AS failed,
            COUNT(*) FILTER (WHERE status = 'completed')::text AS completed_last_hour,
            MIN(available_at) FILTER (WHERE status = 'pending') AS oldest_pending_at
          FROM background_tasks
          WHERE queue_key = q.queue_key AND (status IN ('pending', 'running', 'failed')
            OR (status = 'completed' AND completed_at >= NOW() - INTERVAL '1 hour'))
        ) counts ORDER BY q.queue_key
      `);
      return {
        generatedAt: new Date().toISOString(),
        queues: result.rows.map((row) => ({
          queueKey: String(row.queue_key), pending: Number(row.pending), running: Number(row.running),
          failed: Number(row.failed), completedLastHour: Number(row.completed_last_hour),
          ...(row.oldest_pending_at == null ? {} : { oldestPendingAt: new Date(String(row.oldest_pending_at)).toISOString() }),
        })),
      };
    });
  }

  async get(actor: QueueTaskActor, taskId: string): Promise<QueueTaskDetail> {
    const context = taskAdminContext(actor);
    const id = requiredId(taskId);
    return this.readTransaction(context, async (client) => {
      const task = await client.query<Record<string, unknown>>(`SELECT ${TASK_DETAIL_COLUMNS} FROM background_tasks WHERE id = $1`, [id]);
      const row = task.rows[0];
      if (!row) throw new QueueTaskNotFoundError();
      const attempts = await client.query<Record<string, unknown>>(`
        SELECT id, task_id, attempt_number, outcome, error_code, duration_ms, created_at
        FROM background_task_attempts WHERE task_id = $1 ORDER BY attempt_number LIMIT $2
      `, [id, MAX_TASK_ATTEMPTS]);
      return { ...toSummary(row), payload: isObject(row.payload) ? row.payload : {}, deduplicationKey: optionalString(row.deduplication_key), attempts: attempts.rows.map(toAttempt) };
    });
  }

  async retry(actor: QueueTaskActor, taskId: string): Promise<QueueTaskSummary> {
    const context = { ...taskAdminContext(actor), taskWorker: true };
    const id = requiredId(taskId);
    return this.writeTransaction(context, async (client) => {
      await configureTaskAdmission(client);
      const result = await client.query<Record<string, unknown>>(`
        UPDATE background_tasks
        SET status = 'pending', available_at = NOW(), lease_token = NULL,
          lease_expires_at = NULL, last_error_code = NULL, updated_at = NOW(),
          max_attempts = GREATEST(max_attempts, attempt_count + 1)
        WHERE id = $1 AND status = 'failed' AND attempt_count < $3 AND task_type <> $2
        RETURNING ${TASK_SUMMARY_COLUMNS}
      `, [id, CONNECTION_TASK_TYPE, MAX_TASK_ATTEMPTS]);
      const row = result.rows[0];
      if (!row) {
        const exists = await client.query('SELECT 1 FROM background_tasks WHERE id = $1', [id]);
        if (exists.rowCount === 0) throw new QueueTaskNotFoundError();
        throw new QueueTaskMutationRejectedError('Only failed tasks with remaining attempt capacity can be retried.');
      }
      return toSummary(row);
    }).catch(rethrowQueueCapacity);
  }

  async replay(actor: QueueTaskActor, taskId: string): Promise<QueueTaskSummary> {
    const context = { ...taskAdminContext(actor), taskWorker: true };
    const id = requiredId(taskId);
    return this.writeTransaction(context, async (client) => {
      await configureTaskAdmission(client);
      const source = await client.query<Record<string, unknown>>(`
        SELECT task_type, queue_key, payload, network_id, site_id, priority, max_attempts, status
        FROM background_tasks WHERE id = $1
      `, [id]);
      const row = source.rows[0];
      if (!row) throw new QueueTaskNotFoundError();
      if (row.status !== 'completed' && row.status !== 'failed') throw new QueueTaskMutationRejectedError('Only terminal tasks can be replayed.');
      if (row.task_type === CONNECTION_TASK_TYPE || row.task_type === 'plugins.dispatch') {
        throw new QueueTaskMutationRejectedError('This task must be managed through its owning feature.');
      }
      const inserted = await client.query<Record<string, unknown>>(`
        INSERT INTO background_tasks (task_type, queue_key, payload, network_id, site_id, priority, max_attempts, available_at, deduplication_key)
        VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, NOW(), NULL)
        RETURNING ${TASK_SUMMARY_COLUMNS}
      `, [row.task_type, row.queue_key, JSON.stringify(row.payload ?? {}), row.network_id ?? null, row.site_id ?? null, row.priority, row.max_attempts]);
      if (!inserted.rows[0]) throw new QueueTaskMutationRejectedError('The replay could not be created.');
      return toSummary(inserted.rows[0]);
    }).catch(rethrowQueueCapacity);
  }
}

function rethrowQueueCapacity(error: unknown): never {
  if (error && typeof error === 'object' && 'code' in error && error.code === 'PQT01') {
    throw new QueueTaskMutationRejectedError('The background queue is full. Retry after existing work is processed.');
  }
  throw error;
}

function toSummary(row: Record<string, unknown>): QueueTaskSummary {
  return {
    id: String(row.id), taskType: String(row.task_type), queueKey: String(row.queue_key),
    ...(row.network_id == null ? {} : { networkId: String(row.network_id) }),
    ...(row.site_id == null ? {} : { siteId: String(row.site_id) }),
    priority: Number(row.priority), status: row.status as QueueTaskStatus,
    attemptCount: Number(row.attempt_count), maxAttempts: Number(row.max_attempts),
    availableAt: new Date(String(row.available_at)).toISOString(),
    ...(row.lease_expires_at == null ? {} : { leaseExpiresAt: new Date(String(row.lease_expires_at)).toISOString() }),
    ...(row.last_error_code == null ? {} : { lastErrorCode: String(row.last_error_code) }),
    createdAt: new Date(String(row.created_at)).toISOString(), updatedAt: new Date(String(row.updated_at)).toISOString(),
    ...(row.completed_at == null ? {} : { completedAt: new Date(String(row.completed_at)).toISOString() }),
  };
}

function toAttempt(row: Record<string, unknown>): QueueTaskAttempt {
  return {
    id: String(row.id), taskId: String(row.task_id), attemptNumber: Number(row.attempt_number),
    outcome: row.outcome as QueueTaskAttempt['outcome'], ...(row.error_code == null ? {} : { errorCode: String(row.error_code) }),
    durationMs: Number(row.duration_ms), createdAt: new Date(String(row.created_at)).toISOString(),
  };
}

function requiredId(value: string): string {
  if (!/^\d{1,20}$/u.test(value)) throw new QueueTaskNotFoundError();
  return value;
}

function optionalToken(value: string | undefined, maximum: number): string | undefined {
  if (value === undefined || value.trim() === '') return undefined;
  const token = value.trim();
  if (token.length > maximum) throw new QueueTaskMutationRejectedError('The queue filter is too long.');
  return token;
}

function boundedInteger(value: number | undefined, fallback: number, minimum: number, maximum: number): number {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || value < minimum || value > maximum) throw new QueueTaskMutationRejectedError('The queue page is out of bounds.');
  return value;
}

function optionalString(value: unknown): string | undefined {
  return value == null ? undefined : String(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function taskAdminContext(actor: QueueTaskActor): TransactionContext {
  if (!actor.userId || !actor.platformAdmin) throw new QueueTaskForbiddenError();
  return { userId: actor.userId, platformAdmin: true };
}
