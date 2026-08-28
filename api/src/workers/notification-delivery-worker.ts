import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import {
  coreNotificationDrivers,
  NotificationDeliveryRepository,
  NotificationDeliveryService,
} from '../core/channels/index.ts';
import { compiledPluginRegistry } from '../core/plugins/registry.ts';
import { databasePool } from '../database/pool.ts';
import {
  removeOwnedNotificationWorkerHeartbeat,
  writeNotificationWorkerHeartbeat,
} from '../core/platform/notification-worker-health.ts';
import {
  notificationWorkerConfiguration,
  runNotificationDeliveryWorker,
} from './notification-delivery.ts';
import { runAutomaticExtensionUpdates } from '../core/extension-installation/runtime.ts';

const MEMBERSHIP_MAINTENANCE_INTERVAL_MS = 30_000;
const MEMBERSHIP_EXPIRY_BATCH_SIZE = 100;
const EXTENSION_UPDATE_INTERVAL_MS = 15 * 60_000;

export async function runNotificationDeliveryWorkerProcess(
  environment: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  const shutdownWatcher = setInterval(() => {
    if (shutdownRequested(environment)) stop();
  }, 250);
  shutdownWatcher.unref();
  let heartbeat: NodeJS.Timeout | undefined;
  let heartbeatFailure: unknown;
  let pool: ReturnType<typeof databasePool> | undefined;
  let extensionUpdateTimer: NodeJS.Timeout | undefined;

  try {
    const catalog = compiledPluginRegistry();
    const drivers = coreNotificationDrivers(
      catalog.notificationDriverRegistrations(),
      environment,
    );
    const delivery = new NotificationDeliveryService(
      new NotificationDeliveryRepository(),
      drivers,
      environment,
    );
    const configuration = notificationWorkerConfiguration(environment);
    pool = databasePool();
    await pool.query('SELECT 1');
    if (controller.signal.aborted) return;
    const reportHealthy = () => writeNotificationWorkerHeartbeat(environment);
    reportHealthy();
    heartbeat = setInterval(() => {
      try {
        reportHealthy();
      } catch (error) {
        heartbeatFailure = error;
        stop();
      }
    }, configuration.heartbeatMs);
    heartbeat.unref();
    const updateUserId = environment.PLATFORM_UPDATE_USER_ID;
    if (updateUserId) {
      let updateCheckRunning = false;
      const check = async () => {
        if (updateCheckRunning || controller.signal.aborted) return;
        updateCheckRunning = true;
        try {
          await runAutomaticExtensionUpdates(updateUserId, environment);
        } catch (error) {
          console.error('Automatic extension update check failed.', error);
        } finally {
          updateCheckRunning = false;
        }
      };
      void check();
      extensionUpdateTimer = setInterval(check, EXTENSION_UPDATE_INTERVAL_MS);
      extensionUpdateTimer.unref();
    }
    console.log(
      `Notification delivery worker is ready (batch ${configuration.batchSize}, poll ${configuration.pollMs}ms).`,
    );
    let nextMembershipMaintenanceAt = 0;
    const processor = {
      async processOutboxBatch(limit: number) {
        const now = Date.now();
        if (now >= nextMembershipMaintenanceAt) {
          nextMembershipMaintenanceAt = now + MEMBERSHIP_MAINTENANCE_INTERVAL_MS;
          const maintenance = await pool!.query<{ expired_count: number }>(
            'SELECT expire_due_user_memberships($1::INTEGER) AS expired_count',
            [MEMBERSHIP_EXPIRY_BATCH_SIZE],
          );
          if (Number(maintenance.rows[0]?.expired_count ?? 0) === MEMBERSHIP_EXPIRY_BATCH_SIZE) {
            nextMembershipMaintenanceAt = 0;
          }
        }
        return delivery.processOutboxBatch(limit);
      },
    };
    await runNotificationDeliveryWorker(processor, {
      signal: controller.signal,
      configuration,
      onHealthy: reportHealthy,
    });
    if (heartbeatFailure) throw heartbeatFailure;
  } finally {
    clearInterval(shutdownWatcher);
    if (heartbeat) clearInterval(heartbeat);
    if (extensionUpdateTimer) clearInterval(extensionUpdateTimer);
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
    removeOwnedNotificationWorkerHeartbeat(environment);
    removeOwnedShutdownRequest(environment);
    if (pool) await pool.end();
    console.log('Notification delivery worker stopped.');
  }
}

function shutdownRequested(environment: NodeJS.ProcessEnv): boolean {
  const shutdownPath = environment.NOTIFICATION_WORKER_SHUTDOWN_PATH;
  const identity = environment.NOTIFICATION_WORKER_IDENTITY;
  if (!shutdownPath || !identity || !existsSync(shutdownPath)) return false;
  try {
    return readFileSync(shutdownPath, 'utf8').trim() === identity;
  } catch {
    return false;
  }
}

function removeOwnedShutdownRequest(environment: NodeJS.ProcessEnv): void {
  const shutdownPath = environment.NOTIFICATION_WORKER_SHUTDOWN_PATH;
  const identity = environment.NOTIFICATION_WORKER_IDENTITY;
  if (!shutdownPath || !identity || !existsSync(shutdownPath)) return;
  try {
    if (readFileSync(shutdownPath, 'utf8').trim() === identity) unlinkSync(shutdownPath);
  } catch {
    // The launcher owns malformed or stale shutdown request cleanup.
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  runNotificationDeliveryWorkerProcess().catch((error: unknown) => {
    const detail = error instanceof Error ? error.message : String(error);
    console.error(`notification-worker: ${detail}`);
    process.exitCode = 1;
  });
}
