import assert from 'node:assert/strict';
import test from 'node:test';
import { TaskRegistry } from './registry.ts';
import { runTaskLoop, TaskHandlerUnresponsiveError, TaskScheduler, TaskWorker } from './worker.ts';
import { validateTaskInput } from './validation.ts';
import type { BackgroundTask, EnqueueTaskInput } from './types.ts';
import { TaskQueueFullError, TaskRepository } from './repository.ts';
import { TASK_RESOURCE_DEFAULTS, taskResourceConfiguration } from './configuration.ts';

class FakeRepository extends TaskRepository {
  readonly queued: EnqueueTaskInput[] = [];
  readonly completed: string[] = [];
  readonly failed: string[] = [];
  readonly retryability: boolean[] = [];
  claimed: BackgroundTask[] = [];
  readonly limits: number[] = [];
  renewals = 0;
  owned = true;
  override async enqueue(input: EnqueueTaskInput) { this.queued.push(input); return `task-${this.queued.length}`; }
  override async claim(_queue: string, _types: readonly string[] | undefined, limit: number) { this.limits.push(limit); const index = this.claimed.findIndex((item) => _types === undefined || _types.includes(item.taskType)); return index < 0 ? [] : this.claimed.splice(index, 1); }
  override async cleanup() { return 0; }
  override async renew() { this.renewals += 1; return this.owned; }
  override async complete(task: Pick<BackgroundTask, 'id' | 'leaseToken'>) { this.completed.push(task.id); return true; }
  override async fail(task: Pick<BackgroundTask, 'id' | 'leaseToken' | 'attemptCount' | 'maxAttempts'>, code: string, _now?: Date, _duration?: number, retryable = true) { this.failed.push(`${task.id}:${code}`); this.retryability.push(retryable); return 'failed' as const; }
}

function task(type: string): BackgroundTask {
  const now = new Date();
  return { id: '1', taskType: type, queueKey: 'default', payload: {}, priority: 5, status: 'running', attemptCount: 1, maxAttempts: 2, availableAt: now, leaseToken: 'lease', leaseExpiresAt: new Date(now.getTime() + TASK_RESOURCE_DEFAULTS.leaseMs), createdAt: now, updatedAt: now };
}

test('validates bounded, scoped task input', () => {
    assert.throws(() => validateTaskInput({ taskType: 'core.cleanup', siteId: '2' }), /require a network/);
    assert.doesNotThrow(() => validateTaskInput({ taskType: 'core.cleanup', networkId: '1', siteId: '2' }));
    assert.throws(() => validateTaskInput({ taskType: 'core.cleanup', payload: { value: 'x'.repeat(66_000) } }), /64 KiB/);
  });

test('explicit nonretryable failures terminate the owned attempt without rewriting its configured budget', async () => {
  const repository = new FakeRepository();
  const claimed = task('core.stale');
  repository.claimed = [claimed];
  const registry = new TaskRegistry();
  registry.register({ taskType: 'core.stale', handle: async () => {
    throw Object.assign(new Error('The installed generation is unavailable.'), { code: 'generation_unavailable', retryable: false });
  } });
  const result = await new TaskWorker({ repository, registry }).runBatch();
  assert.equal(result.failed, 1);
  assert.deepEqual(repository.retryability, [false]);
  assert.equal(claimed.attemptCount, 1);
  assert.equal(claimed.maxAttempts, 2);
});

test('leases only the next task and renews ownership during long work', async () => {
  const repository = new FakeRepository();
  repository.claimed = [task('core.cleanup'), { ...task('core.cleanup'), id: '2' }];
  const registry = new TaskRegistry();
  registry.register({ taskType: 'core.cleanup', handle: async () => {
    assert.ok(repository.limits.every((limit) => limit === 1));
    await new Promise((resolve) => setTimeout(resolve, 35));
  } });
  const resources = { ...TASK_RESOURCE_DEFAULTS, renewMs: 10, leaseMs: 100, deadlineMs: 300 };
  const result = await new TaskWorker({ repository, registry, resources }).runBatch();
  assert.equal(result.completed, 2);
  assert.ok(repository.renewals >= 2);
  const renewals = repository.renewals;
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(repository.renewals, renewals, 'renewal timers are released after work');
});

test('deadline abort waits for cooperative cleanup and never records success', async () => {
  const repository = new FakeRepository();
  repository.claimed = [task('core.cleanup')];
  const registry = new TaskRegistry();
  let cleaned = false;
  registry.register({ taskType: 'core.cleanup', handle: async (_task, signal) => {
    await new Promise<void>((resolve) => signal.addEventListener('abort', () => { cleaned = true; resolve(); }, { once: true }));
  } });
  await new TaskWorker({ repository, registry, resources: { ...TASK_RESOURCE_DEFAULTS, deadlineMs: 20, cancellationGraceMs: 20 } }).runBatch();
  assert.equal(cleaned, true);
  assert.deepEqual(repository.completed, []);
  assert.deepEqual(repository.failed, ['1:task_deadline']);
});

test('renewal retains ownership while cooperative cancellation cleanup is still running', async () => {
  let cleanupStarted = false; let cleanupRenewals = 0;
  let finishCleanup!: () => void;
  class CleanupRepository extends FakeRepository {
    override async renew() {
      const owned = await super.renew();
      if (cleanupStarted) { cleanupRenewals += 1; finishCleanup(); }
      return owned;
    }
  }
  const repository = new CleanupRepository();
  repository.claimed = [task('core.cleanup')];
  const registry = new TaskRegistry();
  registry.register({ taskType: 'core.cleanup', handle: async (_task, signal) => {
    await new Promise<void>((resolve) => {
      finishCleanup = resolve;
      signal.addEventListener('abort', () => { cleanupStarted = true; }, { once: true });
    });
  } });
  const worker = new TaskWorker({ repository, registry,
    resources: { ...TASK_RESOURCE_DEFAULTS, leaseMs: 1000, renewMs: 10, deadlineMs: 20, cancellationGraceMs: 500 },
  });
  await worker.runBatch();
  assert.ok(cleanupRenewals > 0, 'cancellation must not stop renewal before cleanup settles');
  assert.deepEqual(repository.completed, []);
});

test('unresponsive handler poisons worker and leaves its attempt leased for process recovery', async () => {
  const repository = new FakeRepository();
  repository.claimed = [task('core.cleanup'), task('core.cleanup')];
  const registry = new TaskRegistry();
  registry.register({ taskType: 'core.cleanup', handle: async () => new Promise<void>(() => {}) });
  const worker = new TaskWorker({ repository, registry, resources: { ...TASK_RESOURCE_DEFAULTS, deadlineMs: 10, cancellationGraceMs: 10 } });
  await assert.rejects(() => worker.runBatch(), TaskHandlerUnresponsiveError);
  await assert.rejects(() => worker.runBatch(), TaskHandlerUnresponsiveError);
  assert.deepEqual(repository.failed, []);
  assert.deepEqual(repository.completed, []);
  assert.equal(repository.claimed.length, 1);
});

test('a stalled renewal cannot retain an unresponsive handler beyond its remaining lease', { timeout: 2000 }, async () => {
  const repository = new FakeRepository();
  repository.claimed = [{ ...task('core.cleanup'), leaseExpiresAt: new Date(Date.now() + 90) }];
  repository.renew = async () => new Promise<boolean>(() => {});
  const registry = new TaskRegistry();
  registry.register({ taskType: 'core.cleanup', handle: async () => new Promise<void>(() => {}) });
  const worker = new TaskWorker({ repository, registry,
    resources: { ...TASK_RESOURCE_DEFAULTS, leaseMs: 90, renewMs: 20, deadlineMs: 1000, cancellationGraceMs: 5000 },
  });
  const started = Date.now();
  await assert.rejects(() => worker.runBatch(), TaskHandlerUnresponsiveError);
  assert.ok(Date.now() - started < 1000, 'lease fencing shortens the configured five-second grace');
  assert.deepEqual(repository.completed, []);
  assert.deepEqual(repository.failed, []);
});

test('lost lease aborts the handler and prevents false completion', async () => {
  const repository = new FakeRepository();
  repository.claimed = [task('core.cleanup')];
  repository.owned = false;
  const registry = new TaskRegistry();
  registry.register({ taskType: 'core.cleanup', handle: async (_task, signal) => {
    await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
  } });
  await new TaskWorker({ repository, registry, resources: { ...TASK_RESOURCE_DEFAULTS, renewMs: 10, leaseMs: 100, deadlineMs: 100 } }).runBatch();
  assert.deepEqual(repository.completed, []);
  assert.deepEqual(repository.failed, ['1:task_lease_lost']);
});

test('pre-cancellation claims nothing and mid-task cancellation leaves later tasks pending', async () => {
  const repository = new FakeRepository();
  repository.claimed = [task('core.cleanup'), task('core.cleanup')];
  const controller = new AbortController();
  const registry = new TaskRegistry();
  registry.register({ taskType: 'core.cleanup', handle: async () => { controller.abort(); } });
  const worker = new TaskWorker({ repository, registry });
  await worker.runBatch(controller.signal);
  assert.equal(repository.claimed.length, 1);
  assert.deepEqual(repository.failed, ['1:task_cancelled']);
  await worker.runBatch(controller.signal);
  assert.equal(repository.claimed.length, 1);
});

test('overlapping calls cannot claim a second batch on the same worker', async () => {
  const repository = new FakeRepository();
  repository.claimed = [task('core.cleanup')];
  const registry = new TaskRegistry();
  let release: (() => void) | undefined;
  let started: (() => void) | undefined;
  const ready = new Promise<void>((resolve) => { started = resolve; });
  registry.register({ taskType: 'core.cleanup', handle: async () => {
    started?.(); await new Promise<void>((resolve) => { release = resolve; });
  } });
  const worker = new TaskWorker({ repository, registry });
  const active = worker.runBatch();
  await ready;
  await assert.rejects(() => worker.runBatch(), /active batch/);
  release?.();
  assert.equal((await active).completed, 1);
});

test('resource configuration rejects unsafe values and inconsistent limits', () => {
  assert.deepEqual(taskResourceConfiguration({}), TASK_RESOURCE_DEFAULTS);
  assert.throws(() => taskResourceConfiguration({ TASK_LEASE_MS: '1000', TASK_RENEW_MS: '1000' }), /three renewal/);
  assert.throws(() => taskResourceConfiguration({ TASK_STORED_CAPACITY: '1' }), /cover/);
  assert.throws(() => taskResourceConfiguration({ TASK_DEADLINE_MS: 'NaN' }), /integer/);
  assert.throws(() => taskResourceConfiguration({ TASK_RETENTION_MS: '0' }), /integer/);
});

test('saturated scheduling still drains work and fatal handlers stop the loop', async () => {
  const controller = new AbortController();
  let drained = false;
  await runTaskLoop({
    scheduler: { scheduleDue: async () => { throw new TaskQueueFullError(); } },
    worker: { runBatch: async () => { drained = true; return { claimed: 0, completed: 0, retried: 0, failed: 0 }; } },
    signal: controller.signal,
    sleep: async () => { controller.abort(); },
  });
  assert.equal(drained, true);
  await assert.rejects(() => runTaskLoop({
    scheduler: { scheduleDue: async () => 0 },
    worker: { runBatch: async () => { throw new TaskHandlerUnresponsiveError(); } },
    signal: new AbortController().signal,
  }), TaskHandlerUnresponsiveError);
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
    assert.deepEqual(repository.retryability, [false]);
  });

test('an explicit worker type partition retains unrelated pending tasks', async () => {
  const repository = new FakeRepository();
  repository.claimed = [task('core.other'), task('core.owned')];
  const registry = new TaskRegistry();
  registry.register({ taskType: 'core.owned', handle: async () => {} });
  const worker = new TaskWorker({ repository, registry, taskTypes: ['core.owned'] });
  assert.equal((await worker.runBatch()).completed, 1);
  assert.deepEqual(repository.claimed.map((item) => item.taskType), ['core.other']);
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
