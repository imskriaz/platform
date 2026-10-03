import assert from 'node:assert/strict';
import test from 'node:test';
import { QueueManagementService, QueueTaskForbiddenError, QueueTaskMutationRejectedError, QueueTaskNotFoundError } from './service.ts';

const actor = { userId: '1', platformAdmin: true };

function transaction(readRows: readonly Record<string, unknown>[], attemptRows: readonly Record<string, unknown>[] = []) {
  return async (_context: unknown, operation: (client: any) => Promise<unknown>) => operation({
    query: async (sql: string) => {
      if (sql.includes('COUNT(*)')) return { rows: [{ total: String(readRows.length) }] };
      if (sql.includes('background_task_attempts')) return { rows: attemptRows };
      if (sql.includes('SELECT * FROM background_tasks')) return { rows: readRows };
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
  const read = async (_context: unknown, operation: (client: any) => Promise<unknown>) => operation({
    query: async () => ({ rows: [{ queue_key: 'server', pending: '3', running: '1', failed: '2', completed_last_hour: '9', oldest_pending_at: '2026-08-29T00:00:00.000Z' }] }),
  });
  const service = new QueueManagementService(read as any, transaction([]) as any);
  const result = await service.health(actor);
  assert.deepEqual(result.queues, [{ queueKey: 'server', pending: 3, running: 1, failed: 2, completedLastHour: 9, oldestPendingAt: '2026-08-29T00:00:00.000Z' }]);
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
