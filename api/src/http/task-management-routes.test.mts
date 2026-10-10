import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuthSession } from '@platform/api-client';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import { QueueTaskForbiddenError, QueueTaskMutationRejectedError, type QueueTaskActor, type QueueTaskListInput } from '../core/task-management/service.ts';
import { NotificationWorkerUnavailableError } from '../core/task-management/worker-control.ts';
import { routeTaskManagementOperation } from './task-management-routes.ts';
import { apiRequestMetrics } from '../core/observability/metrics.ts';

const tenant: TenantContext = {
  network_id: '7', network_name: 'Network', site_id: '9', site_name: 'Site', site_icon_url: null,
  url: 'http://platform.localhost:3000', scope: 'site', status: 'public', origin: 'http://platform.localhost:3000', path_prefix: '/',
};

const session: AuthSession = {
  authenticated: true, expires_at: new Date(Date.now() + 60_000).toISOString(),
  user: { id: '1', email: 'admin@example.test', display_name: 'Admin', platform_admin: true, network_role: 'network_admin', network_member: true },
};

const summary = {
  id: '5', taskType: 'notifications.deliver', queueKey: 'server', priority: 5, status: 'failed' as const,
  attemptCount: 2, maxAttempts: 3, availableAt: '2026-08-29T00:00:00.000Z',
  createdAt: '2026-08-28T00:00:00.000Z', updatedAt: '2026-08-29T00:00:00.000Z',
};

const workerControl = {
  settings: { queueKey: 'server', batchSize: 16, pollMs: 1_000, heartbeatMs: 2_000, heartbeatStaleMs: 10_000 },
  worker: { state: 'running' as const, healthy: true, processId: 1234, heartbeatAt: '2026-08-29T00:00:00.000Z', heartbeatAgeMs: 250 },
};

test('lists the protected task ledger using bounded filters and API field names', async () => {
  let received: unknown;
  const response = await routeTaskManagementOperation('listAdminTasks', new Request('http://platform.localhost:3000/api/v1/admin/platform/tasks?status=failed&limit=10'), tenant, {}, {
    authentication: { session: async () => session },
    tasks: { list: async (_actor: QueueTaskActor, input: QueueTaskListInput) => { received = input; return { items: [summary], page: { limit: 10, offset: 0, total: 1, hasMore: false } }; } } as never,
  });
  assert.equal(response.status, 200);
  assert.deepEqual(received, { queueKey: undefined, taskType: undefined, status: 'failed', limit: 10, offset: 0 });
  assert.deepEqual(await response.json(), { items: [{ id: '5', task_type: 'notifications.deliver', queue_key: 'server', priority: 5, status: 'failed', attempt_count: 2, max_attempts: 3, available_at: '2026-08-29T00:00:00.000Z', created_at: '2026-08-28T00:00:00.000Z', updated_at: '2026-08-29T00:00:00.000Z' }], page: { limit: 10, offset: 0, total: 1, has_more: false } });
});

test('reports bounded queue health without accepting query input', async () => {
  const response = await routeTaskManagementOperation('getAdminQueueHealth', new Request('http://platform.localhost:3000/api/v1/admin/platform/tasks/health'), tenant, {}, {
    authentication: { session: async () => session },
    tasks: { health: async () => ({ generatedAt: '2026-08-29T00:00:00.000Z', queues: [{ queueKey: 'server', pending: 2, running: 1, failed: 3, completedLastHour: 8, oldestPendingAt: '2026-08-28T23:59:00.000Z' }] }) } as never,
    workerControl: { inspect: () => workerControl } as never,
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    generated_at: '2026-08-29T00:00:00.000Z',
    queues: [{ queue_key: 'server', pending: 2, running: 1, failed: 3, completed_last_hour: 8, oldest_pending_at: '2026-08-28T23:59:00.000Z' }],
    settings: { queue_key: 'server', batch_size: 16, poll_ms: 1_000, heartbeat_ms: 2_000, heartbeat_stale_ms: 10_000 },
    worker: { state: 'running', healthy: true, process_id: 1234, heartbeat_at: '2026-08-29T00:00:00.000Z', heartbeat_age_ms: 250 },
  });

  const rejected = await routeTaskManagementOperation('getAdminQueueHealth', new Request('http://platform.localhost:3000/api/v1/admin/platform/tasks/health?verbose=true'), tenant, {}, {
    authentication: { session: async () => session },
    tasks: { health: async () => { throw new Error('must not run'); } } as never,
  });
  assert.equal(rejected.status, 400);
});

test('reports protected platform health with low-cardinality request metrics', async () => {
  const metrics = apiRequestMetrics();
  metrics.reset();
  metrics.record('getApiInfo', 200, 3);
  const response = await routeTaskManagementOperation('getAdminPlatformHealth', new Request('http://platform.localhost:3000/api/v1/admin/platform/health'), tenant, {}, {
    authentication: { session: async () => session },
    tasks: { health: async () => ({ generatedAt: '2026-08-29T00:00:00.000Z', queues: [] }) } as never,
    workerControl: { inspect: () => workerControl } as never,
  });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).request_metrics, [{
    operation_id: 'getApiInfo', requests: 1, failures: 0, total_duration_ms: 3, max_duration_ms: 3,
    statuses: { '2xx': 1, '3xx': 0, '4xx': 0, '5xx': 0 },
  }]);
});

test('accepts a graceful worker shutdown and maps an unavailable worker to conflict', async () => {
  const accepted = await routeTaskManagementOperation('shutdownAdminTaskWorker', new Request('http://platform.localhost:3000/api/v1/admin/platform/tasks/worker/shutdown', { method: 'POST' }), tenant, {}, {
    authentication: { session: async () => session },
    workerControl: { requestShutdown: () => workerControl } as never,
  });
  assert.equal(accepted.status, 202);
  assert.equal((await accepted.json()).worker.process_id, 1234);

  const unavailable = await routeTaskManagementOperation('shutdownAdminTaskWorker', new Request('http://platform.localhost:3000/api/v1/admin/platform/tasks/worker/shutdown', { method: 'POST' }), tenant, {}, {
    authentication: { session: async () => session },
    workerControl: { requestShutdown: () => { throw new NotificationWorkerUnavailableError(); } } as never,
  });
  assert.equal(unavailable.status, 409);
  assert.equal((await unavailable.json()).error.code, 'task_worker_unavailable');
});

test('fails closed for authenticated non-Platform administrators', async () => {
  const nonPlatform = { ...session, user: { ...session.user!, platform_admin: false } };
  const response = await routeTaskManagementOperation('getAdminTask', new Request('http://platform.localhost:3000/api/v1/admin/platform/tasks/5'), tenant, { taskId: '5' }, {
    authentication: { session: async () => nonPlatform },
    tasks: { get: async () => { throw new QueueTaskForbiddenError(); } } as never,
  });
  assert.equal(response.status, 403);
});

test('maps retry state races to a conflict response', async () => {
  const response = await routeTaskManagementOperation('retryAdminTask', new Request('http://platform.localhost:3000/api/v1/admin/platform/tasks/5/retry', { method: 'POST' }), tenant, { taskId: '5' }, {
    authentication: { session: async () => session },
    tasks: { retry: async () => { throw new QueueTaskMutationRejectedError('Only failed tasks can be retried.'); } } as never,
  });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).error.code, 'task_state_conflict');
});
