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

export type TaskResourceConfiguration = Readonly<{
  leaseMs: number;
  renewMs: number;
  deadlineMs: number;
  cancellationGraceMs: number;
  activeCapacity: number;
  storedCapacity: number;
  retentionMs: number;
  cleanupBatchSize: number;
}>;

export const TASK_RESOURCE_DEFAULTS: TaskResourceConfiguration = Object.freeze({
  leaseMs: 120_000,
  renewMs: 30_000,
  deadlineMs: 300_000,
  cancellationGraceMs: 5_000,
  activeCapacity: 10_000,
  storedCapacity: 100_000,
  retentionMs: 24 * 60 * 60_000,
  cleanupBatchSize: 100,
});

/** One bounded authority for queue storage, execution and the terminal dedup window. */
export function taskResourceConfiguration(environment: NodeJS.ProcessEnv = process.env): TaskResourceConfiguration {
  return validateTaskResourceConfiguration({
    leaseMs: boundedInteger(environment.TASK_LEASE_MS, TASK_RESOURCE_DEFAULTS.leaseMs, 1_000, 600_000, 'TASK_LEASE_MS'),
    renewMs: boundedInteger(environment.TASK_RENEW_MS, TASK_RESOURCE_DEFAULTS.renewMs, 250, 60_000, 'TASK_RENEW_MS'),
    deadlineMs: boundedInteger(environment.TASK_DEADLINE_MS, TASK_RESOURCE_DEFAULTS.deadlineMs, 1_000, 600_000, 'TASK_DEADLINE_MS'),
    cancellationGraceMs: boundedInteger(environment.TASK_CANCELLATION_GRACE_MS, TASK_RESOURCE_DEFAULTS.cancellationGraceMs, 250, 30_000, 'TASK_CANCELLATION_GRACE_MS'),
    activeCapacity: boundedInteger(environment.TASK_ACTIVE_CAPACITY, TASK_RESOURCE_DEFAULTS.activeCapacity, 1, 1_000_000, 'TASK_ACTIVE_CAPACITY'),
    storedCapacity: boundedInteger(environment.TASK_STORED_CAPACITY, TASK_RESOURCE_DEFAULTS.storedCapacity, 1, 1_000_000, 'TASK_STORED_CAPACITY'),
    retentionMs: boundedInteger(environment.TASK_RETENTION_MS, TASK_RESOURCE_DEFAULTS.retentionMs, 60_000, 30 * 24 * 60 * 60_000, 'TASK_RETENTION_MS'),
    cleanupBatchSize: boundedInteger(environment.TASK_CLEANUP_BATCH_SIZE, TASK_RESOURCE_DEFAULTS.cleanupBatchSize, 1, 1_000, 'TASK_CLEANUP_BATCH_SIZE'),
  });
}

export function validateTaskResourceConfiguration(configuration: TaskResourceConfiguration): TaskResourceConfiguration {
  for (const key of Object.keys(TASK_RESOURCE_DEFAULTS) as (keyof TaskResourceConfiguration)[]) {
    const value = configuration[key];
    if (!Number.isSafeInteger(value) || value < 1) throw new Error(`Invalid task resource limit: ${key}`);
  }
  if (configuration.leaseMs > 600_000 || configuration.deadlineMs > 600_000 || configuration.renewMs > 60_000
    || configuration.cancellationGraceMs > 30_000 || configuration.activeCapacity > 1_000_000
    || configuration.storedCapacity > 1_000_000 || configuration.cleanupBatchSize > 1_000
    || configuration.retentionMs > 30 * 24 * 60 * 60_000) throw new Error('Task resource limit exceeds its ceiling.');
  if (configuration.leaseMs < configuration.renewMs * 3) throw new Error('TASK_LEASE_MS must be at least three renewal intervals.');
  if (configuration.storedCapacity < configuration.activeCapacity) throw new Error('TASK_STORED_CAPACITY must cover TASK_ACTIVE_CAPACITY.');
  return Object.freeze({ ...configuration });
}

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
