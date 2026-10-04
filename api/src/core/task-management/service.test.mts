import assert from 'node:assert/strict';
import test from 'node:test';
import { QueueManagementService, QueueTaskForbiddenError, QueueTaskMutationRejectedError, QueueTaskNotFoundError } from './service.ts';
import { MAX_TASK_ATTEMPTS } from '../tasks/validation.ts';

const actor = { userId: '1', platformAdmin: true };

function transaction(readRows: readonly Record<string, unknown>[], attemptRows: readonly Record<string, unknown>[] = []) {
  return async (_context: unknown, operation: (client: any) => Promise<unknown>) => operation({
    query: async (sql: string) => {
      if (sql.includes('COUNT(*)')) return { rows: [{ total: String(readRows.length) }] };
      if (sql.includes('background_task_attempts')) return { rows: attemptRows };
      if (sql.includes('FROM background_tasks WHERE id')) return { rows: readRows };
      if (sql.includes('ORDER BY created_at')) return { rows: readRows };
      return { rows: [] };
    },
  });
}

const task = {
  id: '7', task_type: 'notifications.deliver', queue_key: 'server', network_id: '2', site_id: '3',
  priority: 5, status: 'failed', attempt_count: 2, max_attempts: 3,
  available_at: '2026-08-29T00:00:00.000Z', lease_expires_at: null, last_error_code: 'timeout',
  created_at: '2026-08-28T00:00:00.000Z', updated_at: '2026-08-29T00:00:00.000Z', completed_at: null,
  payload: { notificationId: 'n1' }, deduplication_key: 'n1',
};

test('lists bounded task summaries without exposing payloads', async () => {
  const service = new QueueManagementService(transaction([task]) as any, transaction([]) as any);
  const result = await service.list(actor, { limit: 1 });
  assert.equal(result.items[0]?.id, '7');
  assert.equal('payload' in (result.items[0] ?? {}), false);
  assert.equal(result.page.hasMore, false);
});

test('returns task detail with ordered attempts', async () => {
  const attempts = [{ id: '9', task_id: '7', attempt_number: 1, outcome: 'failed', error_code: 'timeout', duration_ms: 42, created_at: '2026-08-29T00:00:01.000Z' }];
  const service = new QueueManagementService(transaction([task], attempts) as any, transaction([]) as any);
  const result = await service.get(actor, '7');
  assert.deepEqual(result.payload, { notificationId: 'n1' });
  assert.equal(result.attempts[0]?.durationMs, 42);
});

test('rejects malformed ids before opening a database transaction', async () => {
  let opened = false;
  const service = new QueueManagementService(async () => { opened = true; throw new Error('unexpected'); }, async () => { throw new Error('unexpected'); });
  await assert.rejects(() => service.get(actor, 'not-an-id'), QueueTaskNotFoundError);
  assert.equal(opened, false);
});

test('enforces bounded list filters', async () => {
  const service = new QueueManagementService(transaction([]) as any, transaction([]) as any);
  await assert.rejects(() => service.list(actor, { limit: 101 }), QueueTaskMutationRejectedError);
});

test('refuses to elevate non-Platform actors', async () => {
  const service = new QueueManagementService(transaction([]) as any, transaction([]) as any);
  await assert.rejects(() => service.list({ userId: '2', platformAdmin: false }), QueueTaskForbiddenError);
});

test('reports bounded per-queue health from the durable ledger', async () => {
  let healthSql = '';
  const read = async (_context: unknown, operation: (client: any) => Promise<unknown>) => operation({
    query: async (sql: string) => {
      healthSql = sql;
      return { rows: [{ queue_key: 'server', pending: '3', running: '1', failed: '2', completed_last_hour: '9', oldest_pending_at: '2026-08-29T00:00:00.000Z' }] };
    },
  });
  const service = new QueueManagementService(read as any, transaction([]) as any);
  const result = await service.health(actor);
  assert.deepEqual(result.queues, [{ queueKey: 'server', pending: 3, running: 1, failed: 2, completedLastHour: 9, oldestPendingAt: '2026-08-29T00:00:00.000Z' }]);
  assert.match(healthSql, /status IN \('pending', 'running', 'failed'\)/u);
  assert.match(healthSql, /LIMIT 100/u);
  assert.match(healthSql, /SELECT DISTINCT queue_key FROM background_tasks/u);
  assert.match(healthSql, /CROSS JOIN LATERAL/u);
});

test('health retains historical-only queues with zero counters and no pending timestamp', async () => {
  const read = async (_context: unknown, operation: (client: any) => Promise<unknown>) => operation({
    query: async () => ({ rows: [{ queue_key: 'historical', pending: '0', running: '0', failed: '0', completed_last_hour: '0', oldest_pending_at: null }] }),
  });
  const result = await new QueueManagementService(read as any).health(actor);
  assert.deepEqual(result.queues, [{ queueKey: 'historical', pending: 0, running: 0, failed: 0, completedLastHour: 0 }]);
});

test('detail attempt history is bounded by the worker attempt authority', async () => {
  const read = async (_context: unknown, operation: (client: any) => Promise<unknown>) => operation({
    query: async (sql: string, values: unknown[]) => {
      if (sql.includes('background_task_attempts')) {
        assert.match(sql, /ORDER BY attempt_number LIMIT \$2/u);
        assert.deepEqual(values, ['7', MAX_TASK_ATTEMPTS]);
        return { rows: [] };
      }
      return { rows: [task] };
    },
  });
  await new QueueManagementService(read as any).get(actor, '7');
});

test('replay returns the inserted summary without sequence lookup or readback', async () => {
  const sql: string[] = [];
  const write = async (_context: unknown, operation: (client: any) => Promise<unknown>) => operation({
    query: async (statement: string) => {
      sql.push(statement);
      if (statement.includes('SELECT task_type')) return { rows: [task] };
      if (statement.includes('INSERT INTO')) {
        assert.match(statement, /RETURNING id::text AS id/u);
        assert.doesNotMatch(statement, /RETURNING \*/u);
        return { rows: [{ ...task, id: '8', status: 'pending' }] };
      }
      return { rows: [] };
    },
  });
  const result = await new QueueManagementService(transaction([]) as any, write as any).replay(actor, '7');
  assert.equal(result.id, '8');
  assert.equal(result.status, 'pending');
  assert.equal('payload' in result, false);
  assert.equal(sql.length, 3);
  assert.equal(sql.some((statement) => statement.includes('currval')), false);
});

test('retry distinguishes deleted tasks from rejected or concurrently changed tasks', async () => {
  for (const present of [false, true]) {
    const write = async (_context: unknown, operation: (client: any) => Promise<unknown>) => operation({
      query: async (sql: string, values: unknown[]) => {
        if (sql.includes('UPDATE background_tasks')) {
          assert.equal(values[2], MAX_TASK_ATTEMPTS);
          return { rows: [] };
        }
        if (sql.includes('SELECT 1')) return { rows: present ? [{}] : [], rowCount: present ? 1 : 0 };
        return { rows: [] };
      },
    });
    await assert.rejects(() => new QueueManagementService(transaction([]) as any, write as any).retry(actor, '7'), present ? QueueTaskMutationRejectedError : QueueTaskNotFoundError);
  }
});

test('replay of a missing task performs no insert', async () => {
  let inserted = false;
  const write = async (_context: unknown, operation: (client: any) => Promise<unknown>) => operation({
    query: async (sql: string) => { inserted ||= sql.includes('INSERT INTO'); return { rows: [] }; },
  });
  await assert.rejects(() => new QueueManagementService(transaction([]) as any, write as any).replay(actor, '7'), QueueTaskNotFoundError);
  assert.equal(inserted, false);
});

test('task administrative SQL uses explicit projections', async () => {
  const sql: string[] = [];
  const read = async (_context: unknown, operation: (client: any) => Promise<unknown>) => operation({
    query: async (statement: string) => {
      sql.push(statement);
      if (statement.includes('COUNT(*)')) return { rows: [{ total: '0' }] };
      return { rows: [] };
    },
  });
  const service = new QueueManagementService(read as any, transaction([]) as any);
  await service.list(actor);
  await assert.rejects(() => service.get(actor, '7'), QueueTaskNotFoundError);
  assert.equal(sql.some((statement) => /SELECT \*|RETURNING \*/u.test(statement)), false);
});

test('rejects replay of active work before inserting another task', async () => {
  let inserted = false;
  const write = async (_context: unknown, operation: (client: any) => Promise<unknown>) => operation({
    query: async (sql: string) => {
      if (sql.includes('INSERT INTO')) inserted = true;
      if (sql.includes('FROM background_tasks WHERE id')) return { rows: [{ ...task, status: 'running' }] };
      return { rows: [] };
    },
  });
  const service = new QueueManagementService(transaction([]) as any, write as any);
  await assert.rejects(() => service.replay(actor, '7'), QueueTaskMutationRejectedError);
  assert.equal(inserted, false);
});

test('returns safe capacity conflicts for retry and replay', async () => {
  const write = async (_context: unknown, operation: (client: any) => Promise<unknown>) => operation({
    query: async (sql: string) => {
      if (sql.includes('set_config')) return { rows: [] };
      if (sql.includes('SELECT task_type')) return { rows: [task] };
      throw Object.assign(new Error('internal capacity'), { code: 'PQT01' });
    },
  });
  const service = new QueueManagementService(transaction([]) as any, write as any);
  await assert.rejects(() => service.retry(actor, '7'), /background queue is full/);
  await assert.rejects(() => service.replay(actor, '7'), /background queue is full/);
});

test('does not conceal storage and database failures behind a capacity conflict', async () => {
  const failure = Object.assign(new Error('database unavailable'), { code: '08006' });
  const service = new QueueManagementService(transaction([]) as any, async () => { throw failure; });
  await assert.rejects(() => service.retry(actor, '7'), (error) => error === failure);
});

test('queue controls never regenerate managed attempts or drop Plugin replay authority', async () => {
  for (const taskType of ['channels.connect', 'plugins.dispatch']) {
    let inserted = false;
    const write = async (_context: unknown, operation: (client: any) => Promise<unknown>) => operation({
      query: async (sql: string, values: unknown[] = []) => {
        if (sql.includes('INSERT INTO')) inserted = true;
        if (sql.includes('UPDATE background_tasks')) {
          assert.match(sql, /task_type <> \$2/u);
          assert.equal(values[1], 'channels.connect');
          return { rows: [] };
        }
        if (sql.includes('FROM background_tasks WHERE id')) return { rows: [{ ...task, task_type: taskType }], rowCount: 1 };
        return { rows: [] };
      },
    });
    const service = new QueueManagementService(transaction([]) as any, write as any);
    await assert.rejects(() => service.replay(actor, '7'), QueueTaskMutationRejectedError);
    if (taskType === 'channels.connect') await assert.rejects(() => service.retry(actor, '7'), QueueTaskMutationRejectedError);
    assert.equal(inserted, false);
  }
});
