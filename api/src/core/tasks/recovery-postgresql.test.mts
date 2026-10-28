import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import { databasePool, type TransactionContext } from '../../database/pool.ts';
import { TASK_RESOURCE_DEFAULTS } from './configuration.ts';
import { TaskQueueFullError, TaskRepository } from './repository.ts';
import { QueueManagementService, QueueTaskMutationRejectedError } from '../task-management/service.ts';
import { TaskWorker } from './worker.ts';
import { TaskRegistry } from './registry.ts';

test('restricted PostgreSQL queue admits atomically, fences stale work, accounts crashes and retains dedup keys', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is required for queue recovery acceptance.',
  timeout: 30_000,
}, async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 4, connectionTimeoutMillis: 5_000, statement_timeout: 5_000, lock_timeout: 2_000 });
  const queue = `recovery_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
  const resources = { ...TASK_RESOURCE_DEFAULTS, activeCapacity: 2, storedCapacity: 3, leaseMs: 100, renewMs: 25, retentionMs: 1_000, cleanupBatchSize: 1 };
  async function transaction<T>(context: TransactionContext, operation: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE app_runtime');
      await client.query(`SELECT set_config('app.task_worker', $1, true), set_config('app.task_producer', $2, true),
        set_config('app.is_platform_admin', $3, true), set_config('app.network_id', $4, true), set_config('app.site_id', $5, true)`,
      [String(context.taskWorker ?? false), String(context.taskProducer ?? false), String(context.platformAdmin ?? false), context.networkId ?? '', context.siteId ?? '']);
      const result = await operation(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }
  const repository = new TaskRepository(resources, { write: transaction, read: transaction });
  const key = `${queue}:once`;
  const first = { taskType: 'core.recovery', queueKey: queue, maxAttempts: 2, deduplicationKey: key };
  try {
    const duplicateRace = await Promise.all([repository.enqueue(first), repository.enqueue(first)]);
    assert.equal(duplicateRace.filter(Boolean).length, 1);
    assert.equal(duplicateRace.filter((id) => id === null).length, 1);
    const id = duplicateRace.find(Boolean)!;
    const secondId = await repository.enqueue({ taskType: 'core.secondary', queueKey: queue });
    await assert.rejects(() => repository.enqueue({ taskType: 'core.third', queueKey: queue }), TaskQueueFullError);
    assert.equal(await repository.enqueue(first), null, 'a duplicate is harmless even at capacity');
    await transaction({ taskProducer: true }, async (client) => {
      assert.equal((await client.query('SELECT id FROM background_tasks WHERE queue_key = $1', [queue])).rowCount, 0, 'admission restores write-only producer authority');
    });
    await assert.rejects(() => transaction({ taskProducer: true }, async (client) => {
      await client.query('INSERT INTO background_tasks (task_type, queue_key) VALUES ($1, $2)', ['core.raw', queue]);
    }), (error: unknown) => Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'PQT02'));

    const initial = new Date(Date.now() + 1_000);
    const [claimed] = await repository.claim(queue, ['core.recovery'], 1, initial);
    assert.ok(claimed);
    assert.equal(claimed.id, id);
    assert.equal(claimed.attemptCount, 1);
    assert.equal(await repository.complete({ ...claimed, leaseToken: randomUUID() }, 1, initial), false);
    assert.equal(await repository.renew(claimed, new Date(initial.getTime() + 20)), true);
    const expired = new Date(initial.getTime() + 121);
    assert.equal(await repository.complete(claimed, 1, expired), false, 'expiry itself fences late completion');
    assert.equal(await repository.renew(claimed, expired), false);
    assert.deepEqual(await repository.claim(queue, ['core.recovery'], 1, expired), [], 'crash recovery observes retry backoff');
    const retryTime = new Date(initial.getTime() + 1_122);
    const [retried] = await repository.claim(queue, ['core.recovery'], 1, retryTime);
    assert.ok(retried);
    assert.equal(retried.attemptCount, 2);
    assert.notEqual(retried.leaseToken, claimed.leaseToken);
    assert.equal(await repository.fail(claimed, 'stale', retryTime), 'lost');
    assert.equal(await repository.complete(retried, 42, retryTime), true);
    assert.equal(await repository.complete(retried, 42, retryTime), false, 'duplicate completion cannot duplicate attempt logs');
    const detail = await transaction({ taskWorker: true }, async (client) => client.query('SELECT attempt_number, outcome, error_code, duration_ms FROM background_task_attempts WHERE task_id = $1 ORDER BY attempt_number', [id]));
    assert.deepEqual(detail.rows, [
      { attempt_number: 1, outcome: 'retry', error_code: 'lease_expired', duration_ms: 0 },
      { attempt_number: 2, outcome: 'completed', error_code: null, duration_ms: 42 },
    ]);

    const races = await Promise.all([repository.claim(queue, ['core.secondary'], 1, retryTime), repository.claim(queue, ['core.secondary'], 1, retryTime)]);
    assert.equal(races.flat().length, 1, 'concurrent workers own disjoint leases');
    const secondary = races.flat()[0]!;
    assert.equal(secondary.id, secondId);
    assert.equal(await repository.complete(secondary, 1, retryTime), true);
    await repository.enqueue({ taskType: 'core.third', queueKey: queue });
    await assert.rejects(() => repository.enqueue({ taskType: 'core.fourth', queueKey: queue }), TaskQueueFullError, 'terminal storage is bounded separately from active work');
    assert.equal(await repository.enqueue(first), null, 'terminal dedup is preserved during retention');
    assert.equal(await repository.cleanup(queue), 0, 'recent terminal rows are retained');
    assert.equal(await repository.cleanup(queue, new Date(Date.now() + 10_000)), 1, 'cleanup obeys its batch ceiling');
    assert.ok(await repository.enqueue(first), 'an expired dedup window permits a new generation');

    // A final crashed claim consumes its last attempt and becomes terminal.
    await repository.cleanup(queue, new Date(Date.now() + 10_000));
    const [last] = await repository.claim(queue, ['core.third'], 1, new Date(Date.now() + 10_000));
    assert.ok(last);
    await transaction({ taskWorker: true }, async (client) => {
      await client.query('UPDATE background_tasks SET max_attempts = attempt_count WHERE id = $1', [last.id]);
    });
    await repository.claim(queue, [], 1, new Date(Date.now() + 20_000));
    const terminal = await transaction({ taskWorker: true }, async (client) => client.query('SELECT status, attempt_count FROM background_tasks WHERE id = $1', [last.id]));
    assert.equal(terminal.rows[0]?.status, 'failed');
    assert.equal(terminal.rows[0]?.attempt_count, 1);
    const management = new QueueManagementService(transaction, transaction);
    const actor = { userId: '1', platformAdmin: true };
    const revived = await management.retry(actor, last.id);
    assert.equal(revived.maxAttempts, 2, 'explicit retry reserves a further bounded attempt');
    assert.equal(revived.attemptCount, 1, 'retry preserves crash history');
    await assert.rejects(() => management.replay(actor, last.id), QueueTaskMutationRejectedError);
    await transaction({ taskWorker: true }, async (client) => { await client.query('DELETE FROM background_tasks WHERE queue_key = $1', [queue]); });
    // PostgreSQL NOW has submillisecond precision; immediate claims need already-due fixtures.
    const availableAt = new Date(0);
    const permanentId = await repository.enqueue({ taskType: 'core.permanent', queueKey: queue, maxAttempts: 5, availableAt });
    const [permanent] = await repository.claim(queue, ['core.permanent'], 1, new Date());
    assert.ok(permanent);
    assert.equal(await repository.fail(permanent, 'generation_unavailable', new Date(), 7, false), 'failed');
    const permanentDetail = await transaction({ taskWorker: true }, async (client) => client.query('SELECT status, attempt_count, max_attempts FROM background_tasks WHERE id = $1', [permanentId]));
    assert.deepEqual(permanentDetail.rows[0], { status: 'failed', attempt_count: 1, max_attempts: 5 });
    const unknownId = await repository.enqueue({ taskType: 'core.removed', queueKey: queue, maxAttempts: 5, availableAt });
    const missingWorker = new TaskWorker({ repository, queueKey: queue, registry: new TaskRegistry(), resources });
    assert.equal((await missingWorker.runBatch()).failed, 1);
    const unknown = await transaction({ taskWorker: true }, (client) => client.query('SELECT status, attempt_count, max_attempts, last_error_code FROM background_tasks WHERE id=$1', [unknownId]));
    assert.deepEqual(unknown.rows[0], { status: 'failed', attempt_count: 1, max_attempts: 5, last_error_code: 'handler_unavailable' });
  } finally {
    await transaction({ taskWorker: true }, async (client) => { await client.query('DELETE FROM background_tasks WHERE queue_key = $1', [queue]); });
    await pool.end();
  }
});

test('concurrent PostgreSQL producers cannot exceed configured active capacity', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is required for queue capacity acceptance.',
  timeout: 30_000,
}, async () => {
  const queue = `capacity_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
  const repository = new TaskRepository({ ...TASK_RESOURCE_DEFAULTS, activeCapacity: 1, storedCapacity: 2 });
  try {
    const results = await Promise.allSettled(Array.from({ length: 4 }, () => repository.enqueue({ taskType: 'core.capacity', queueKey: queue })));
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(results.filter((result) => result.status === 'rejected' && result.reason instanceof TaskQueueFullError).length, 3);
  } finally {
    try {
      await repository.writeTransaction({ taskWorker: true }, async (client) => { await client.query('DELETE FROM background_tasks WHERE queue_key = $1', [queue]); });
    } finally { await databasePool().end(); }
  }
});
