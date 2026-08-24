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
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        renameSync(temporaryPath, readyPath);
        return;
      } catch (error) {
        const retryable = process.platform === 'win32'
          && error instanceof Error
          && 'code' in error
          && ['EACCES', 'EBUSY', 'EPERM'].includes(String(error.code));
        if (!retryable) throw error;
        try {
          if (existsSync(readyPath)) unlinkSync(readyPath);
          renameSync(temporaryPath, readyPath);
          return;
        } catch (replacementError) {
          if (attempt === 2) throw replacementError;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25 * (attempt + 1));
        }
      }
    }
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
  now = Date.now(),
  expectedPid?: number,
): boolean {
  const readyPath = environment.NOTIFICATION_WORKER_READY_PATH;
  const identity = environment.NOTIFICATION_WORKER_IDENTITY;
  const rawStaleMs = environment.NOTIFICATION_WORKER_HEARTBEAT_STALE_MS;
  if (!readyPath || !identity || !rawStaleMs || !existsSync(readyPath)) return false;
  const staleMs = Number(rawStaleMs);
  if (!Number.isSafeInteger(staleMs) || staleMs < 1) return false;

  try {
    if (statSync(readyPath).size > MAXIMUM_MARKER_BYTES) return false;
    const marker = JSON.parse(readFileSync(readyPath, 'utf8')) as Partial<NotificationWorkerMarker>;
    const age = now - Number(marker.heartbeatAt);
    return marker.version === MARKER_VERSION
      && Number.isSafeInteger(marker.pid)
      && Number(marker.pid) > 0
      && (expectedPid === undefined || marker.pid === expectedPid)
      && marker.identity === identity
      && Number.isSafeInteger(marker.heartbeatAt)
      && age >= 0
      && age <= staleMs;
  } catch {
    return false;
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
