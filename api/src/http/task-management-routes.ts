import type { AuthenticationServiceContract } from '../core/auth/service.ts';
import { authenticatedPrincipal, AuthenticationRequiredError } from '../core/auth/principal.ts';
import {
  QueueManagementService,
  QueueTaskForbiddenError,
  QueueTaskMutationRejectedError,
  QueueTaskNotFoundError,
  type QueueTaskDetail,
  type QueueTaskListResult,
  type QueueTaskStatus,
  type QueueTaskSummary,
} from '../core/task-management/service.ts';
import {
  NotificationWorkerUnavailableError,
  QueueWorkerControlService,
  type QueueWorkerControlSnapshot,
} from '../core/task-management/worker-control.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import { apiError, jsonResponse } from './response.ts';
import { assertNoQuery, InvalidQueryError, readIntegerQuery, readKnownQuery } from './query.ts';
import { apiRequestMetrics } from '../core/observability/metrics.ts';
import { resourceSnapshot } from '../core/observability/resources.ts';

export type TaskManagementOperation = 'listAdminTasks' | 'getAdminQueueHealth' | 'getAdminPlatformHealth' | 'shutdownAdminTaskWorker' | 'getAdminTask' | 'retryAdminTask' | 'replayAdminTask';

type TaskManagementServices = {
  authentication: Pick<AuthenticationServiceContract, 'session'>;
  tasks?: Pick<QueueManagementService, 'list' | 'health' | 'get' | 'retry' | 'replay'>;
  workerControl?: Pick<QueueWorkerControlService, 'inspect' | 'requestShutdown'>;
};

export async function routeTaskManagementOperation(
  operationId: TaskManagementOperation,
  request: Request,
  tenant: TenantContext,
  pathParameters: Readonly<Record<string, string>>,
  services: TaskManagementServices,
): Promise<Response> {
  try {
    const principal = await authenticatedPrincipal(request, tenant, services.authentication);
    const actor = { userId: principal.id, platformAdmin: principal.platform_admin };
    const tasks = services.tasks ?? new QueueManagementService();
    const workerControl = services.workerControl ?? new QueueWorkerControlService();
    switch (operationId) {
      case 'listAdminTasks': {
        const query = readKnownQuery(request, ['queue_key', 'task_type', 'status', 'limit', 'offset']);
        const status = queueStatus(query.get('status'));
        return jsonResponse(taskPage(await tasks.list(actor, {
          queueKey: query.get('queue_key') ?? undefined,
          taskType: query.get('task_type') ?? undefined,
          status,
          limit: readIntegerQuery(query, 'limit', 50, 1, 100),
          offset: readIntegerQuery(query, 'offset', 0, 0, 1_000_000),
        })));
      }
      case 'getAdminQueueHealth': {
        assertNoQuery(request);
        const health = await tasks.health(actor);
        return jsonResponse({ generated_at: health.generatedAt, queues: health.queues.map((queue) => ({ queue_key: queue.queueKey, pending: queue.pending, running: queue.running, failed: queue.failed, completed_last_hour: queue.completedLastHour, oldest_pending_at: queue.oldestPendingAt })), ...workerControlResponse(workerControl.inspect(actor)) });
      }
      case 'getAdminPlatformHealth': {
        assertNoQuery(request);
        const health = await tasks.health(actor);
        return jsonResponse({
          generated_at: health.generatedAt,
          resources: resourceSnapshot(),
          queues: health.queues.map((queue) => ({ queue_key: queue.queueKey, pending: queue.pending, running: queue.running, failed: queue.failed, completed_last_hour: queue.completedLastHour, oldest_pending_at: queue.oldestPendingAt })),
          ...workerControlResponse(workerControl.inspect(actor)),
          request_metrics: apiRequestMetrics().snapshot().map((metric) => ({
            operation_id: metric.operationId,
            requests: metric.requests,
            failures: metric.failures,
            total_duration_ms: metric.totalDurationMs,
            max_duration_ms: metric.maxDurationMs,
            statuses: metric.statuses,
          })),
        });
      }
      case 'shutdownAdminTaskWorker':
        assertNoQuery(request);
        return jsonResponse(workerControlResponse(workerControl.requestShutdown(actor)), 202);
      case 'getAdminTask':
        assertNoQuery(request);
        return jsonResponse(taskDetail(await tasks.get(actor, pathParameters.taskId ?? '')));
      case 'retryAdminTask':
        assertNoQuery(request);
        return jsonResponse(taskSummary(await tasks.retry(actor, pathParameters.taskId ?? '')));
      case 'replayAdminTask':
        assertNoQuery(request);
        return jsonResponse(taskSummary(await tasks.replay(actor, pathParameters.taskId ?? '')), 201);
    }
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return apiError(401, 'authentication_required', 'Sign in to continue.');
    if (error instanceof QueueTaskForbiddenError) return apiError(403, 'platform_admin_required', 'Platform administration access is required.');
    if (error instanceof QueueTaskNotFoundError) return apiError(404, 'task_not_found', 'The task was not found.');
    if (error instanceof NotificationWorkerUnavailableError) return apiError(409, 'task_worker_unavailable', 'No healthy background worker can accept a shutdown request.');
    if (error instanceof InvalidQueryError) return apiError(400, 'invalid_request', 'Check the task filters and try again.');
    if (error instanceof QueueTaskMutationRejectedError) {
      const status = operationId === 'listAdminTasks' ? 400 : 409;
      return apiError(status, status === 400 ? 'invalid_request' : 'task_state_conflict', error.message || 'The task state changed.');
    }
    throw error;
  }
}

function workerControlResponse(value: QueueWorkerControlSnapshot) {
  return {
    settings: {
      queue_key: value.settings.queueKey,
      batch_size: value.settings.batchSize,
      poll_ms: value.settings.pollMs,
      heartbeat_ms: value.settings.heartbeatMs,
      heartbeat_stale_ms: value.settings.heartbeatStaleMs,
    },
    worker: {
      state: value.worker.state,
      healthy: value.worker.healthy,
      process_id: value.worker.processId,
      heartbeat_at: value.worker.heartbeatAt,
      heartbeat_age_ms: value.worker.heartbeatAgeMs,
    },
  };
}

function queueStatus(value: string | null): QueueTaskStatus | undefined {
  if (value === null || value === '') return undefined;
  if (value === 'pending' || value === 'running' || value === 'completed' || value === 'failed') return value;
  throw new InvalidQueryError();
}

function taskPage(value: QueueTaskListResult) {
  return { items: value.items.map(taskSummary), page: { limit: value.page.limit, offset: value.page.offset, total: value.page.total, has_more: value.page.hasMore } };
}

function taskDetail(value: QueueTaskDetail) {
  return {
    ...taskSummary(value), payload: value.payload, deduplication_key: value.deduplicationKey,
    attempts: value.attempts.map((attempt) => ({ id: attempt.id, task_id: attempt.taskId, attempt_number: attempt.attemptNumber, outcome: attempt.outcome, error_code: attempt.errorCode, duration_ms: attempt.durationMs, created_at: attempt.createdAt })),
  };
}

function taskSummary(value: QueueTaskSummary) {
  return {
    id: value.id, task_type: value.taskType, queue_key: value.queueKey, network_id: value.networkId,
    site_id: value.siteId, priority: value.priority, status: value.status, attempt_count: value.attemptCount,
    max_attempts: value.maxAttempts, available_at: value.availableAt, lease_expires_at: value.leaseExpiresAt,
    last_error_code: value.lastErrorCode, created_at: value.createdAt, updated_at: value.updatedAt, completed_at: value.completedAt,
  };
}
