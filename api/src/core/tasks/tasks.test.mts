import assert from 'node:assert/strict';
import test from 'node:test';
import { TaskRegistry } from './registry.ts';
import { runTaskLoop, TaskScheduler, TaskWorker } from './worker.ts';
import { validateTaskInput } from './validation.ts';
import type { BackgroundTask, EnqueueTaskInput } from './types.ts';
import { TaskRepository } from './repository.ts';

class FakeRepository extends TaskRepository {
  readonly queued: EnqueueTaskInput[] = [];
  readonly completed: string[] = [];
  readonly failed: string[] = [];
  claimed: BackgroundTask[] = [];
  override async enqueue(input: EnqueueTaskInput) { this.queued.push(input); return `task-${this.queued.length}`; }
  override async claim() { return this.claimed; }
  override async complete(task: Pick<BackgroundTask, 'id' | 'leaseToken'>) { this.completed.push(task.id); return true; }
  override async fail(task: Pick<BackgroundTask, 'id' | 'leaseToken' | 'attemptCount' | 'maxAttempts'>, code: string) { this.failed.push(`${task.id}:${code}`); return 'failed' as const; }
  override async logAttempt() {}
}

function task(type: string): BackgroundTask {
  const now = new Date();
  return { id: '1', taskType: type, queueKey: 'default', payload: {}, priority: 5, status: 'running', attemptCount: 0, maxAttempts: 2, availableAt: now, leaseToken: 'lease', leaseExpiresAt: new Date(now.getTime() + 1000), createdAt: now, updatedAt: now };
}

test('validates bounded, scoped task input', () => {
    assert.throws(() => validateTaskInput({ taskType: 'core.cleanup', siteId: '2' }), /require a network/);
    assert.doesNotThrow(() => validateTaskInput({ taskType: 'core.cleanup', networkId: '1', siteId: '2' }));
    assert.throws(() => validateTaskInput({ taskType: 'core.cleanup', payload: { value: 'x'.repeat(66_000) } }), /64 KiB/);
  });

test('seals handler registration and runs handlers with completion accounting', async () => {
    const repository = new FakeRepository();
    repository.claimed = [task('core.cleanup'), task('core.missing')];
    const registry = new TaskRegistry();
    registry.register({ taskType: 'core.cleanup', handle: async (item) => { assert.deepEqual(item.payload, {}); } });
    registry.seal();
    assert.throws(() => registry.register({ taskType: 'core.other', handle: async () => {} }), /sealed/);
    const result = await new TaskWorker({ repository, registry }).runBatch();
    assert.deepEqual(result, { claimed: 2, completed: 1, retried: 0, failed: 1 });
    assert.deepEqual(repository.completed, ['1']);
    assert.deepEqual(repository.failed, ['1:handler_unavailable']);
  });

test('enqueues each interval schedule once per time bucket', async () => {
  const repository = new FakeRepository();
  const scheduler = new TaskScheduler([{ key: 'membership.expiry', taskType: 'memberships.expire', intervalMs: 30_000 }], repository);
  assert.equal(await scheduler.scheduleDue(30_000), 1);
  assert.equal(await scheduler.scheduleDue(30_001), 0);
  assert.equal(await scheduler.scheduleDue(60_000), 1);
  assert.deepEqual(repository.queued.map((entry) => entry.deduplicationKey), ['schedule:membership.expiry:1', 'schedule:membership.expiry:2']);
});

test('resumes after a transient scheduler failure and stops on cancellation', async () => {
  const controller = new AbortController();
  let scheduleCalls = 0;
  let workerCalls = 0;
  const failures: number[] = [];
  const delays: number[] = [];
  const scheduler = {
    scheduleDue: async () => {
      scheduleCalls += 1;
      if (scheduleCalls === 1) throw new Error('database unavailable');
      return 1;
    },
  };
  const worker = {
    runBatch: async () => {
      workerCalls += 1;
      return { claimed: 0, completed: 0, retried: 0, failed: 0 };
    },
  };
  await runTaskLoop({
    scheduler,
    worker,
    signal: controller.signal,
    batchSize: 1,
    idleWaitMs: 25,
    sleep: async (milliseconds) => {
      delays.push(milliseconds);
      if (delays.length === 2) controller.abort();
    },
    onError: (_error, count) => failures.push(count),
  });
  assert.equal(scheduleCalls, 2);
  assert.equal(workerCalls, 1);
  assert.deepEqual(failures, [1]);
  assert.deepEqual(delays, [1_000, 25]);
});
