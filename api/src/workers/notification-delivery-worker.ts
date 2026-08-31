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
} from './notification-delivery.ts';
import { runAutomaticExtensionUpdates } from '../core/extension-installation/runtime.ts';
import { reconciledLanguageRegistry } from '../core/languages/registry.ts';
import { TaskRegistry, TaskScheduler, TaskWorker } from '../core/tasks/index.ts';
import { withTransaction } from '../database/pool.ts';

const MEMBERSHIP_MAINTENANCE_INTERVAL_MS = 30_000;
const MEMBERSHIP_EXPIRY_BATCH_SIZE = 100;
const EXTENSION_RECONCILIATION_INTERVAL_MS = 60_000;
const TASK_QUEUE_KEY = 'server';

export async function runNotificationDeliveryWorkerProcess(
  environment: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const controller = new AbortController();
  const drainController = new AbortController();
  let drainRequested = false;
  const stop = () => controller.abort();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  const shutdownWatcher = setInterval(() => {
    if (shutdownRequested(environment)) {
      drainRequested = true;
      drainController.abort();
    }
  }, 250);
  shutdownWatcher.unref();
  let heartbeat: NodeJS.Timeout | undefined;
  let heartbeatFailure: unknown;
  let pool: ReturnType<typeof databasePool> | undefined;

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
    const registry = new TaskRegistry();
    registry.register({
      taskType: 'notifications.deliver',
      handle: async () => { await delivery.processOutboxBatch(configuration.batchSize); },
    });
    registry.register({
      taskType: 'memberships.expire',
      handle: async () => {
        await withTransaction({ taskWorker: true }, async (client) => {
          await client.query('SELECT expire_due_user_memberships($1::INTEGER) AS expired_count', [MEMBERSHIP_EXPIRY_BATCH_SIZE]);
        });
      },
    });
    registry.register({
      taskType: 'extensions.reconcile_languages',
      handle: async () => { await reconciledLanguageRegistry(); },
    });
    if (updateUserId) {
      registry.register({
        taskType: 'extensions.update_scan',
        handle: async () => { await runAutomaticExtensionUpdates(updateUserId, environment); },
      });
    }
    registry.seal();
    const schedules = [
      { key: 'notifications.delivery', taskType: 'notifications.deliver', queueKey: TASK_QUEUE_KEY, intervalMs: configuration.pollMs, maxAttempts: 5 },
      { key: 'memberships.expiry', taskType: 'memberships.expire', queueKey: TASK_QUEUE_KEY, intervalMs: MEMBERSHIP_MAINTENANCE_INTERVAL_MS, maxAttempts: 5 },
      { key: 'extensions.reconcile_languages', taskType: 'extensions.reconcile_languages', queueKey: TASK_QUEUE_KEY, intervalMs: EXTENSION_RECONCILIATION_INTERVAL_MS, maxAttempts: 5 },
      ...(updateUserId ? [{ key: 'extensions.update_scan', taskType: 'extensions.update_scan', queueKey: TASK_QUEUE_KEY, intervalMs: 15 * 60_000, maxAttempts: 2 }] : []),
    ] as const;
    const scheduler = new TaskScheduler(schedules);
    const taskWorker = new TaskWorker({ queueKey: TASK_QUEUE_KEY, batchSize: configuration.batchSize, registry });
    console.log(
      `Notification delivery worker is ready (batch ${configuration.batchSize}, poll ${configuration.pollMs}ms).`,
    );
    let consecutiveFailures = 0;
    while (!controller.signal.aborted && !drainRequested) {
      try {
        await scheduler.scheduleDue(Date.now());
        const result = await taskWorker.runBatch(controller.signal);
        reportHealthy();
        consecutiveFailures = 0;
        await abortableWait(
          result.claimed === configuration.batchSize ? 0 : configuration.pollMs,
          AbortSignal.any([controller.signal, drainController.signal]),
        );
      } catch (error) {
        if (controller.signal.aborted) break;
        consecutiveFailures += 1;
        console.error('Background task worker batch failed.', error);
        const delay = Math.min(30_000, 1_000 * (2 ** Math.min(5, consecutiveFailures - 1)));
        await abortableWait(delay, AbortSignal.any([controller.signal, drainController.signal]));
      }
    }
    if (heartbeatFailure) throw heartbeatFailure;
  } finally {
    clearInterval(shutdownWatcher);
    if (heartbeat) clearInterval(heartbeat);
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
    removeOwnedNotificationWorkerHeartbeat(environment);
    removeOwnedShutdownRequest(environment);
    if (pool) await pool.end();
    console.log('Notification delivery worker stopped.');
  }
}

async function abortableWait(milliseconds: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted || milliseconds <= 0) return;
  await new Promise<void>((resolve) => {
    const finish = () => { clearTimeout(timeout); signal.removeEventListener('abort', finish); resolve(); };
    const timeout = setTimeout(finish, milliseconds);
    signal.addEventListener('abort', finish, { once: true });
  });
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
