import assert from 'node:assert/strict';
import test from 'node:test';

import {
  notificationWorkerConfiguration,
  runNotificationDeliveryWorker,
  type NotificationOutboxBatchResult,
} from './notification-delivery.ts';

const emptyBatch: NotificationOutboxBatchResult = {
  processed: 0,
  sent: 0,
  terminalFailures: 0,
  retryableFailures: 0,
};

test('worker configuration is small and explicitly bounded', () => {
  assert.deepEqual(notificationWorkerConfiguration({}), {
    batchSize: 16,
    pollMs: 1_000,
    heartbeatMs: 2_000,
    heartbeatStaleMs: 10_000,
  });
  assert.deepEqual(notificationWorkerConfiguration({
    NOTIFICATION_WORKER_BATCH_SIZE: '64',
    NOTIFICATION_WORKER_POLL_MS: '250',
    NOTIFICATION_WORKER_HEARTBEAT_MS: '500',
    NOTIFICATION_WORKER_HEARTBEAT_STALE_MS: '1500',
  }), { batchSize: 64, pollMs: 250, heartbeatMs: 500, heartbeatStaleMs: 1_500 });
  assert.throws(
    () => notificationWorkerConfiguration({ NOTIFICATION_WORKER_BATCH_SIZE: '65' }),
    /between 1 and 64/u,
  );
  assert.throws(
    () => notificationWorkerConfiguration({ NOTIFICATION_WORKER_POLL_MS: '249' }),
    /between 250 and 60000/u,
  );
  assert.throws(
    () => notificationWorkerConfiguration({
      NOTIFICATION_WORKER_HEARTBEAT_MS: '2000',
      NOTIFICATION_WORKER_HEARTBEAT_STALE_MS: '5000',
    }),
    /at least three heartbeat intervals/u,
  );
});

test('worker runs one batch at a time and skips the idle delay for a full batch', async () => {
  const controller = new AbortController();
  const delays: number[] = [];
  let active = 0;
  let maximumActive = 0;
  let calls = 0;

  await runNotificationDeliveryWorker({
    async processOutboxBatch(limit) {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      calls += 1;
      await Promise.resolve();
      active -= 1;
      if (calls === 1) {
        return { processed: limit, sent: limit, terminalFailures: 0, retryableFailures: 0 };
      }
      controller.abort();
      return emptyBatch;
    },
  }, {
    signal: controller.signal,
    configuration: configuration({ batchSize: 4, pollMs: 1_000 }),
    wait: async (milliseconds) => { delays.push(milliseconds); },
  });

  assert.equal(maximumActive, 1);
  assert.equal(calls, 2);
  assert.deepEqual(delays, [0, 1_000]);
});

test('worker backs off after infrastructure failures and resets after recovery', async () => {
  const controller = new AbortController();
  const delays: number[] = [];
  const logged: unknown[] = [];
  let calls = 0;
  let healthyCycles = 0;

  await runNotificationDeliveryWorker({
    async processOutboxBatch() {
      calls += 1;
      if (calls <= 2) throw new Error('database unavailable');
      if (calls === 3) return emptyBatch;
      controller.abort();
      throw new Error('stop');
    },
  }, {
    signal: controller.signal,
    configuration: configuration({ batchSize: 4, pollMs: 750 }),
    logger: { error: (...values) => { logged.push(values); } },
    onHealthy: () => { healthyCycles += 1; },
    wait: async (milliseconds) => { delays.push(milliseconds); },
  });

  assert.deepEqual(delays, [1_000, 2_000, 750]);
  assert.equal(logged.length, 2);
  assert.equal(healthyCycles, 1);
});

test('worker rejects inconsistent batch accounting and applies failure backoff', async () => {
  const controller = new AbortController();
  const logged: unknown[] = [];
  const delays: number[] = [];

  await runNotificationDeliveryWorker({
    async processOutboxBatch() {
      if (logged.length > 0) {
        controller.abort();
        return emptyBatch;
      }
      return { processed: 2, sent: 2, terminalFailures: 1, retryableFailures: 0 };
    },
  }, {
    signal: controller.signal,
    configuration: configuration({ batchSize: 4, pollMs: 1_000 }),
    logger: { error: (...values) => { logged.push(values); } },
    wait: async (milliseconds) => { delays.push(milliseconds); },
  });

  assert.equal(logged.length, 1);
  assert.deepEqual(delays, [1_000, 1_000]);
});

test('aborting an idle worker ends the loop without another batch', async () => {
  const controller = new AbortController();
  let calls = 0;
  const running = runNotificationDeliveryWorker({
    async processOutboxBatch() {
      calls += 1;
      return emptyBatch;
    },
  }, {
    signal: controller.signal,
    configuration: configuration({ batchSize: 4, pollMs: 60_000 }),
  });

  await new Promise((resolve) => setImmediate(resolve));
  controller.abort();
  await running;
  assert.equal(calls, 1);
});

function configuration(input: { batchSize: number; pollMs: number }) {
  return { ...input, heartbeatMs: 2_000, heartbeatStaleMs: 10_000 };
}
