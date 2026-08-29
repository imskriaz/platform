import assert from 'node:assert/strict';
import test from 'node:test';
import { NotificationWorkerUnavailableError, QueueWorkerControlService } from './worker-control.ts';

const actor = { userId: '1', platformAdmin: true };
const environment = {
  NOTIFICATION_WORKER_BATCH_SIZE: '8',
  NOTIFICATION_WORKER_POLL_MS: '750',
  NOTIFICATION_WORKER_HEARTBEAT_MS: '1000',
  NOTIFICATION_WORKER_HEARTBEAT_STALE_MS: '4000',
};

test('projects typed queue settings and a bounded worker heartbeat', () => {
  const service = new QueueWorkerControlService(environment, () => ({
    configured: true, healthy: true, pid: 1234, heartbeatAt: 49_500, ageMs: 500, staleAfterMs: 4_000,
  }), undefined, () => 50_000);
  assert.deepEqual(service.inspect(actor), {
    settings: { queueKey: 'server', batchSize: 8, pollMs: 750, heartbeatMs: 1_000, heartbeatStaleMs: 4_000 },
    worker: { state: 'running', healthy: true, processId: 1234, heartbeatAt: '1970-01-01T00:00:49.500Z', heartbeatAgeMs: 500 },
  });
});

test('fails closed for non-Platform actors and unavailable shutdown targets', () => {
  const unavailable = () => { throw new NotificationWorkerUnavailableError(); };
  const service = new QueueWorkerControlService(environment, () => ({ configured: true, healthy: false }), unavailable);
  assert.throws(() => service.inspect({ userId: '2', platformAdmin: false }));
  assert.throws(() => service.requestShutdown(actor), NotificationWorkerUnavailableError);
});

test('returns the accepted worker snapshot after requesting a graceful stop', () => {
  let requested = false;
  const service = new QueueWorkerControlService(environment, undefined, () => {
    requested = true;
    return { configured: true, healthy: true, pid: 42, heartbeatAt: 10_000, ageMs: 0, staleAfterMs: 4_000 };
  }, () => 10_000);
  assert.equal(service.requestShutdown(actor).worker.processId, 42);
  assert.equal(requested, true);
});
