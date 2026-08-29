export const TASK_WORKER_DEFAULT_BATCH_SIZE = 16;
export const TASK_WORKER_MAX_BATCH_SIZE = 64;
export const TASK_WORKER_DEFAULT_POLL_MS = 1_000;
export const TASK_WORKER_MIN_POLL_MS = 250;
export const TASK_WORKER_MAX_POLL_MS = 60_000;
export const TASK_WORKER_DEFAULT_HEARTBEAT_MS = 2_000;
export const TASK_WORKER_MIN_HEARTBEAT_MS = 500;
export const TASK_WORKER_MAX_HEARTBEAT_MS = 10_000;
export const TASK_WORKER_DEFAULT_HEARTBEAT_STALE_MS = 10_000;
export const TASK_WORKER_MAX_HEARTBEAT_STALE_MS = 60_000;

export type TaskWorkerConfiguration = Readonly<{
  queueKey: string;
  batchSize: number;
  pollMs: number;
  heartbeatMs: number;
  heartbeatStaleMs: number;
}>;

export function taskWorkerConfiguration(
  environment: NodeJS.ProcessEnv = process.env,
): TaskWorkerConfiguration {
  const heartbeatMs = boundedInteger(
    environment.NOTIFICATION_WORKER_HEARTBEAT_MS,
    TASK_WORKER_DEFAULT_HEARTBEAT_MS,
    TASK_WORKER_MIN_HEARTBEAT_MS,
    TASK_WORKER_MAX_HEARTBEAT_MS,
    'NOTIFICATION_WORKER_HEARTBEAT_MS',
  );
  const configuration = {
    queueKey: 'server',
    batchSize: boundedInteger(
      environment.NOTIFICATION_WORKER_BATCH_SIZE,
      TASK_WORKER_DEFAULT_BATCH_SIZE,
      1,
      TASK_WORKER_MAX_BATCH_SIZE,
      'NOTIFICATION_WORKER_BATCH_SIZE',
    ),
    pollMs: boundedInteger(
      environment.NOTIFICATION_WORKER_POLL_MS,
      TASK_WORKER_DEFAULT_POLL_MS,
      TASK_WORKER_MIN_POLL_MS,
      TASK_WORKER_MAX_POLL_MS,
      'NOTIFICATION_WORKER_POLL_MS',
    ),
    heartbeatMs,
    heartbeatStaleMs: boundedInteger(
      environment.NOTIFICATION_WORKER_HEARTBEAT_STALE_MS,
      TASK_WORKER_DEFAULT_HEARTBEAT_STALE_MS,
      3 * TASK_WORKER_MIN_HEARTBEAT_MS,
      TASK_WORKER_MAX_HEARTBEAT_STALE_MS,
      'NOTIFICATION_WORKER_HEARTBEAT_STALE_MS',
    ),
  } as const;
  if (configuration.heartbeatStaleMs < configuration.heartbeatMs * 3) {
    throw new Error('NOTIFICATION_WORKER_HEARTBEAT_STALE_MS must be at least three heartbeat intervals.');
  }
  return configuration;
}

function boundedInteger(
  raw: string | undefined,
  fallback: number,
  minimum: number,
  maximum: number,
  name: string,
): number {
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return value;
}
