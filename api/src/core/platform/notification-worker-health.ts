import {
  existsSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';

// Version the on-disk contract so incompatible marker changes fail closed.
const MARKER_VERSION = 1;
const MAXIMUM_MARKER_BYTES = 1_024;

type NotificationWorkerMarker = {
  version: typeof MARKER_VERSION;
  pid: number;
  identity: string;
  heartbeatAt: number;
};

export type NotificationWorkerStatus = Readonly<{
  configured: boolean;
  healthy: boolean;
  pid?: number;
  heartbeatAt?: number;
  ageMs?: number;
  staleAfterMs?: number;
}>;

export class NotificationWorkerUnavailableError extends Error {}

export function writeNotificationWorkerHeartbeat(
  environment: NodeJS.ProcessEnv = process.env,
  now = Date.now(),
  pid = process.pid,
): void {
  const readyPath = environment.NOTIFICATION_WORKER_READY_PATH;
  const identity = environment.NOTIFICATION_WORKER_IDENTITY;
  if (!readyPath || !identity) {
    throw new Error('Notification worker health environment is incomplete.');
  }
  const marker: NotificationWorkerMarker = {
    version: MARKER_VERSION,
    pid,
    identity,
    heartbeatAt: now,
  };
  const temporaryPath = `${readyPath}.${pid}.tmp`;
  writeFileSync(temporaryPath, `${JSON.stringify(marker)}\n`, { encoding: 'utf8', mode: 0o600 });
  try {
    replaceFile(temporaryPath, readyPath);
  } finally {
    try {
      if (existsSync(temporaryPath)) unlinkSync(temporaryPath);
    } catch {
      // A later heartbeat can clean up an owned temporary marker.
    }
  }
}

export function notificationWorkerHealthy(
  environment: NodeJS.ProcessEnv = process.env,
  now?: number,
  expectedPid?: number,
): boolean {
  const status = notificationWorkerStatus(environment, now);
  return status.healthy && (expectedPid === undefined || status.pid === expectedPid);
}

export function notificationWorkerStatus(
  environment: NodeJS.ProcessEnv = process.env,
  now?: number,
): NotificationWorkerStatus {
  const readyPath = environment.NOTIFICATION_WORKER_READY_PATH;
  const identity = environment.NOTIFICATION_WORKER_IDENTITY;
  const rawStaleMs = environment.NOTIFICATION_WORKER_HEARTBEAT_STALE_MS;
  if (!readyPath || !identity || !rawStaleMs) return { configured: false, healthy: false };
  const staleMs = Number(rawStaleMs);
  if (!Number.isSafeInteger(staleMs) || staleMs < 1) return { configured: false, healthy: false };
  if (!existsSync(readyPath)) return { configured: true, healthy: false, staleAfterMs: staleMs };

  try {
    if (statSync(readyPath).size > MAXIMUM_MARKER_BYTES) return { configured: true, healthy: false, staleAfterMs: staleMs };
    const marker = JSON.parse(readFileSync(readyPath, 'utf8')) as Partial<NotificationWorkerMarker>;
    // A worker can replace the file during this read. Sample time after the
    // snapshot so its freshly written heartbeat cannot appear to be future-dated.
    const age = (now ?? Date.now()) - Number(marker.heartbeatAt);
    const valid = marker.version === MARKER_VERSION
      && Number.isSafeInteger(marker.pid)
      && Number(marker.pid) > 0
      && marker.identity === identity
      && Number.isSafeInteger(marker.heartbeatAt)
      && age >= 0;
    if (!valid) return { configured: true, healthy: false, staleAfterMs: staleMs };
    return {
      configured: true,
      healthy: age <= staleMs,
      pid: Number(marker.pid),
      heartbeatAt: Number(marker.heartbeatAt),
      ageMs: age,
      staleAfterMs: staleMs,
    };
  } catch {
    return { configured: true, healthy: false, staleAfterMs: staleMs };
  }
}

export function requestNotificationWorkerShutdown(
  environment: NodeJS.ProcessEnv = process.env,
  now?: number,
): NotificationWorkerStatus {
  const shutdownPath = environment.NOTIFICATION_WORKER_SHUTDOWN_PATH;
  const identity = environment.NOTIFICATION_WORKER_IDENTITY;
  const status = notificationWorkerStatus(environment, now);
  if (!shutdownPath || !identity || identity.length > 256 || !status.healthy) {
    throw new NotificationWorkerUnavailableError('No healthy background worker can accept a shutdown request.');
  }
  const temporaryPath = `${shutdownPath}.${process.pid}.tmp`;
  writeFileSync(temporaryPath, `${identity}\n`, { encoding: 'utf8', mode: 0o600 });
  try {
    replaceFile(temporaryPath, shutdownPath);
  } finally {
    try {
      if (existsSync(temporaryPath)) unlinkSync(temporaryPath);
    } catch {
      // A later request can clean up an owned temporary marker.
    }
  }
  return status;
}

function replaceFile(temporaryPath: string, targetPath: string): void {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      renameSync(temporaryPath, targetPath);
      return;
    } catch (error) {
      const retryable = process.platform === 'win32'
        && error instanceof Error
        && 'code' in error
        && ['EACCES', 'EBUSY', 'EPERM'].includes(String(error.code));
      if (!retryable) throw error;
      try {
        if (existsSync(targetPath)) unlinkSync(targetPath);
        renameSync(temporaryPath, targetPath);
        return;
      } catch (replacementError) {
        if (attempt === 2) throw replacementError;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25 * (attempt + 1));
      }
    }
  }
}

export function removeOwnedNotificationWorkerHeartbeat(
  environment: NodeJS.ProcessEnv = process.env,
  pid = process.pid,
): void {
  const readyPath = environment.NOTIFICATION_WORKER_READY_PATH;
  const identity = environment.NOTIFICATION_WORKER_IDENTITY;
  if (!readyPath || !identity || !existsSync(readyPath)) return;
  try {
    if (statSync(readyPath).size > MAXIMUM_MARKER_BYTES) return;
    const marker = JSON.parse(readFileSync(readyPath, 'utf8')) as Partial<NotificationWorkerMarker>;
    if (marker.identity === identity && marker.pid === pid) unlinkSync(readyPath);
  } catch {
    // The launcher owns malformed or stale marker cleanup.
  }
}
