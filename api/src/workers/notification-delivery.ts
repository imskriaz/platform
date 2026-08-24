import type { OutboxBatchResult } from '../core/channels/types.ts';

export const NOTIFICATION_WORKER_DEFAULT_BATCH_SIZE = 16;
export const NOTIFICATION_WORKER_MAX_BATCH_SIZE = 64;
export const NOTIFICATION_WORKER_DEFAULT_POLL_MS = 1_000;
export const NOTIFICATION_WORKER_MIN_POLL_MS = 250;
export const NOTIFICATION_WORKER_MAX_POLL_MS = 60_000;
export const NOTIFICATION_WORKER_DEFAULT_HEARTBEAT_MS = 2_000;
export const NOTIFICATION_WORKER_MIN_HEARTBEAT_MS = 500;
export const NOTIFICATION_WORKER_MAX_HEARTBEAT_MS = 10_000;
export const NOTIFICATION_WORKER_DEFAULT_HEARTBEAT_STALE_MS = 10_000;
export const NOTIFICATION_WORKER_MAX_HEARTBEAT_STALE_MS = 60_000;

const INITIAL_ERROR_BACKOFF_MS = 1_000;
const MAX_ERROR_BACKOFF_MS = 30_000;

export type NotificationOutboxBatchResult = OutboxBatchResult;

export type NotificationOutboxProcessor = {
  processOutboxBatch(limit: number): Promise<NotificationOutboxBatchResult>;
};

export type NotificationWorkerConfiguration = {
  batchSize: number;
  pollMs: number;
  heartbeatMs: number;
  heartbeatStaleMs: number;
};

type NotificationWorkerLogger = Pick<Console, 'error'>;

type WorkerOptions = {
  signal: AbortSignal;
  configuration: NotificationWorkerConfiguration;
  logger?: NotificationWorkerLogger;
  wait?: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  onHealthy?: () => void;
};

export function notificationWorkerConfiguration(
  environment: NodeJS.ProcessEnv = process.env,
): NotificationWorkerConfiguration {
  const heartbeatMs = boundedInteger(
    environment.NOTIFICATION_WORKER_HEARTBEAT_MS,
    NOTIFICATION_WORKER_DEFAULT_HEARTBEAT_MS,
    NOTIFICATION_WORKER_MIN_HEARTBEAT_MS,
    NOTIFICATION_WORKER_MAX_HEARTBEAT_MS,
    'NOTIFICATION_WORKER_HEARTBEAT_MS',
  );
  const configuration = {
    batchSize: boundedInteger(
      environment.NOTIFICATION_WORKER_BATCH_SIZE,
      NOTIFICATION_WORKER_DEFAULT_BATCH_SIZE,
      1,
      NOTIFICATION_WORKER_MAX_BATCH_SIZE,
      'NOTIFICATION_WORKER_BATCH_SIZE',
    ),
    pollMs: boundedInteger(
      environment.NOTIFICATION_WORKER_POLL_MS,
      NOTIFICATION_WORKER_DEFAULT_POLL_MS,
      NOTIFICATION_WORKER_MIN_POLL_MS,
      NOTIFICATION_WORKER_MAX_POLL_MS,
      'NOTIFICATION_WORKER_POLL_MS',
    ),
    heartbeatMs,
    heartbeatStaleMs: boundedInteger(
      environment.NOTIFICATION_WORKER_HEARTBEAT_STALE_MS,
      NOTIFICATION_WORKER_DEFAULT_HEARTBEAT_STALE_MS,
      3 * NOTIFICATION_WORKER_MIN_HEARTBEAT_MS,
      NOTIFICATION_WORKER_MAX_HEARTBEAT_STALE_MS,
      'NOTIFICATION_WORKER_HEARTBEAT_STALE_MS',
    ),
  };
  if (configuration.heartbeatStaleMs < configuration.heartbeatMs * 3) {
    throw new Error('NOTIFICATION_WORKER_HEARTBEAT_STALE_MS must be at least three heartbeat intervals.');
  }
  return configuration;
}

export async function runNotificationDeliveryWorker(
  processor: NotificationOutboxProcessor,
  options: WorkerOptions,
): Promise<void> {
  const logger = options.logger ?? console;
  const wait = options.wait ?? abortableWait;
  let consecutiveFailures = 0;

  while (!options.signal.aborted) {
    try {
      const result = await processor.processOutboxBatch(options.configuration.batchSize);
      assertBatchResult(result, options.configuration.batchSize);
      options.onHealthy?.();
      consecutiveFailures = 0;

      // A full batch is evidence that more work may be ready. Continue without
      // the idle poll delay while still yielding the event loop.
      const delay = result.processed === options.configuration.batchSize
        ? 0
        : options.configuration.pollMs;
      await wait(delay, options.signal);
    } catch (error) {
      if (options.signal.aborted || isAbortError(error)) return;
      consecutiveFailures += 1;
      logger.error('Notification delivery worker batch failed.', error);
      const delay = Math.min(
        INITIAL_ERROR_BACKOFF_MS * (2 ** Math.min(consecutiveFailures - 1, 5)),
        MAX_ERROR_BACKOFF_MS,
      );
      await wait(delay, options.signal).catch((waitError: unknown) => {
        if (!isAbortError(waitError)) throw waitError;
      });
    }
  }
}

async function abortableWait(milliseconds: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  await new Promise<void>((resolve) => {
    const timeout = setTimeout(finish, milliseconds);
    function finish() {
      clearTimeout(timeout);
      signal.removeEventListener('abort', finish);
      resolve();
    }
    signal.addEventListener('abort', finish, { once: true });
  });
}

function assertBatchResult(result: NotificationOutboxBatchResult, limit: number): void {
  for (const [name, value] of Object.entries(result)) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`Notification outbox batch returned an invalid ${name}.`);
    }
  }
  if (result.processed > limit) {
    throw new Error('Notification outbox batch exceeded its requested limit.');
  }
  if (result.sent + result.terminalFailures + result.retryableFailures !== result.processed) {
    throw new Error('Notification outbox batch result counts are inconsistent.');
  }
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

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}
