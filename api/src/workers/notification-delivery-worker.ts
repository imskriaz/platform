import { unlinkSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import {
  coreNotificationDrivers,
  NotificationDeliveryRepository,
  NotificationDeliveryService,
} from '../core/channels/index.ts';
import { reconciledPluginRegistry, stopMarketplacePluginProcesses } from '../core/plugins/registry.ts';
import { extensionStorage, closeExtensionStorage } from '../core/extension-installation/storage.ts';
import { databasePool, closeDatabasePool } from '../database/pool.ts';
import { createDiagnosticLogger, createNodeDiagnosticSink, diagnosticConfiguration } from '../core/observability/logging.ts';
import { readRuntimeCommand } from '../core/platform/runtime-command.ts';
import {
  removeOwnedNotificationWorkerHeartbeat,
  writeNotificationWorkerHeartbeat,
} from '../core/platform/notification-worker-health.ts';
import {
  notificationWorkerConfiguration,
} from './notification-delivery.ts';
import { runAutomaticExtensionUpdates } from '../core/extension-installation/runtime.ts';
import { reconciledLanguageRegistry } from '../core/languages/registry.ts';
import { reconciledThemeRegistry } from '../core/themes/registry.ts';
import { runTaskLoop, TaskRegistry, TaskRepository, TaskScheduler, TaskWorker, TaskHandlerUnresponsiveError, taskResourceConfiguration } from '../core/tasks/index.ts';
import { withTransaction } from '../database/pool.ts';
import { assetStorageRecoveryTask } from '../core/admin-assets-network/asset-recovery.ts';
import { PluginApplicationRemovalService } from '../core/plugins/application-removal.ts';
import { PluginApplicationTaskService } from '../core/plugins/application-tasks.ts';
import {PluginBoundedHostServices} from '../core/plugins/application-host-services.ts';
import {pluginHostMessageResolver} from '../core/plugins/application-host-messages.ts';
import { registerRuntimeFailureHandler, reportRuntimeFailure } from '../core/platform/runtime-failure.ts';
import { terminateIsolatedPluginChildren } from '../core/plugins/supervisor.ts';
import { workerStartupFailureCode } from '../core/platform/worker-startup-failure.ts';
import { RoleCapabilityRegistry, RoleAuthorizationService, PostgreSQLRolePolicyStore } from '../core/roles/index.ts';
import { ManagedConnectionTaskService } from '../core/channels/connection-tasks.ts';
import { CONNECTION_TASK_QUEUE } from '../core/channels/connection-task-configuration.ts';
import { formDraftCleanupSchedule, formDraftCleanupTask } from '@platform/forms/server/draft-maintenance';
import { formCreationCleanupSchedule, formCreationCleanupTask } from '@platform/forms/server/creation-maintenance';
import { formSubmissionRetentionSchedule, formSubmissionRetentionTask } from '@platform/forms/server/retention-maintenance';
import { formAttachmentRecoveryTask } from '@platform/forms/server/attachment-maintenance';
import { createFormsDeliveryResolver } from '@platform/forms/server/attachments';

const MEMBERSHIP_MAINTENANCE_INTERVAL_MS = 30_000;
const MEMBERSHIP_EXPIRY_BATCH_SIZE = 100;
const EXTENSION_RECONCILIATION_INTERVAL_MS = 60_000;
const TASK_QUEUE_KEY = 'server';

export async function runNotificationDeliveryWorkerProcess(
  environment: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const diagnosticOptions = diagnosticConfiguration(environment);
  const configuration = notificationWorkerConfiguration(environment);
  const resources = taskResourceConfiguration(environment);
  const output = createNodeDiagnosticSink(process.stdout, diagnosticOptions);
  const diagnostics = createDiagnosticLogger(output.write, diagnosticOptions);
  let unregisterFailure = () => {};
  let ownsRuntime = false;
  const controller = new AbortController();
  const drainController = new AbortController();
  let shutdownTimeout: NodeJS.Timeout | undefined;
  let running = false;
  let heartbeatFailure: unknown;
  const beginShutdown = () => {
    if (shutdownTimeout) return;
    shutdownTimeout = setTimeout(() => {
      diagnostics.record('error', 'runtime_stop_timeout');
      fatalExit();
    }, 10_000);
  };
  const stop = (reason?: unknown) => { beginShutdown(); controller.abort(reason); };
  const stoppedDuringStartup = () => {
    if (heartbeatFailure !== undefined) throw heartbeatFailure;
    return controller.signal.aborted || drainController.signal.aborted;
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  let drainRequested = false;
  let shutdownReading: Promise<void> | undefined;
  const shutdownWatcher = setInterval(() => {
    if (drainRequested || shutdownReading) return;
    shutdownReading = shutdownRequested(environment).then((requested) => {
      if (requested) {
        drainRequested = true;
        // Installed work retains its task/batch bounds; a cold start has no batch to drain.
        if (!running) beginShutdown();
        drainController.abort();
      }
    }).catch((error: unknown) => {
      heartbeatFailure ??= error;
      stop(error);
    }).finally(() => { shutdownReading = undefined; });
  }, 250);
  shutdownWatcher.unref();
  let heartbeat: NodeJS.Timeout | undefined;
  let pool: ReturnType<typeof databasePool> | undefined;
  let assetTask: ReturnType<typeof assetStorageRecoveryTask> | undefined;
  let attachmentTask: ReturnType<typeof formAttachmentRecoveryTask> | undefined;
  let cleanupFailed = false;
  const cleanupErrors: unknown[] = [];
  let processFailure: unknown;
  let operationId = 'recoverExtensionStorage';
  const startupStarted = performance.now();

  try {
    unregisterFailure = registerRuntimeFailureHandler((failureCode) => {
      diagnostics.record('error', 'provider_unresponsive', { failureCode });
      fatalExit();
    });
    ownsRuntime = true;
    if (stoppedDuringStartup()) return;
    await extensionStorage().recover();
    if (stoppedDuringStartup()) return;
    operationId = 'registerWorkerPlugins';
    let catalog = await reconciledPluginRegistry();
    if (stoppedDuringStartup()) return;
    operationId = 'registerWorkerLanguages';
    let languageCatalog = await reconciledLanguageRegistry();
    if (stoppedDuringStartup()) return;
    let drivers = coreNotificationDrivers(
      catalog.notificationDriverRegistrations(),
      environment,
    );
    const delivery = new NotificationDeliveryService(
      new NotificationDeliveryRepository(undefined, environment),
      () => drivers,
      environment,
    );
    delivery.registerSourceResolver('forms', createFormsDeliveryResolver(environment));
    operationId = 'pingWorkerDatabase';
    pool = databasePool();
    await pool.query('SELECT 1');
    if (stoppedDuringStartup()) return;
    operationId = 'writeWorkerHeartbeat';
    const reportHealthy = () => writeNotificationWorkerHeartbeat(environment);
    reportHealthy();
    heartbeat = setInterval(() => {
      try {
        reportHealthy();
      } catch (error) {
        heartbeatFailure = error;
        stop(error);
      }
    }, configuration.heartbeatMs);
    heartbeat.unref();
    operationId = 'prepareWorkerTasks';
    const updateUserId = environment.PLATFORM_UPDATE_USER_ID;
    const registry = new TaskRegistry();
    assetTask = assetStorageRecoveryTask(environment);
    registry.register(assetTask.definition);
    attachmentTask = formAttachmentRecoveryTask(environment);
    registry.register(attachmentTask.definition);
    registry.register(formDraftCleanupTask);
    registry.register(formCreationCleanupTask);
    registry.register(formSubmissionRetentionTask);
    registry.register(new PluginApplicationRemovalService().task());
    let authorization = new RoleAuthorizationService(new RoleCapabilityRegistry(catalog.roleContributions()), new PostgreSQLRolePolicyStore());
    const pluginTasks = new PluginApplicationTaskService(() => catalog, environment, undefined, () => languageCatalog.manifests(), {
      allowed: (...arguments_) => authorization.allowed(...arguments_),
    },new PluginBoundedHostServices(undefined,undefined,delivery,pluginHostMessageResolver(()=>languageCatalog)));
    for (const definition of pluginTasks.definitions()) registry.register(definition);
    registry.register({
      taskType: 'notifications.deliver',
      handle: async (_task, signal) => { await delivery.processOutboxBatch(configuration.batchSize, signal); },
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
      taskType: 'extensions.reconcile',
      handle: async () => {
        const reconciled = await reconciledPluginRegistry();
        catalog = reconciled;
        authorization = new RoleAuthorizationService(new RoleCapabilityRegistry(reconciled.roleContributions()), new PostgreSQLRolePolicyStore());
        drivers = coreNotificationDrivers(
          reconciled.notificationDriverRegistrations(),
          environment,
        );
        await reconciledThemeRegistry();
        languageCatalog = await reconciledLanguageRegistry();
      },
    });
    if (updateUserId) {
      registry.register({
        taskType: 'extensions.update_scan',
        handle: async () => { await runAutomaticExtensionUpdates(updateUserId, environment); },
      });
    }
    registry.seal();
    const schedules = [
      formDraftCleanupSchedule,
      formCreationCleanupSchedule,
      formSubmissionRetentionSchedule,
      assetTask.schedule,
      attachmentTask.schedule,
      pluginTasks.schedule(),
      { key: 'notifications.delivery', taskType: 'notifications.deliver', queueKey: TASK_QUEUE_KEY, intervalMs: configuration.pollMs, maxAttempts: 5 },
      { key: 'memberships.expiry', taskType: 'memberships.expire', queueKey: TASK_QUEUE_KEY, intervalMs: MEMBERSHIP_MAINTENANCE_INTERVAL_MS, maxAttempts: 5 },
      { key: 'extensions.reconcile', taskType: 'extensions.reconcile', queueKey: TASK_QUEUE_KEY, intervalMs: EXTENSION_RECONCILIATION_INTERVAL_MS, maxAttempts: 5 },
      ...(updateUserId ? [{ key: 'extensions.update_scan', taskType: 'extensions.update_scan', queueKey: TASK_QUEUE_KEY, intervalMs: 15 * 60_000, maxAttempts: 2 }] : []),
    ] as const;
    const repository = new TaskRepository(resources);
    const scheduler = new TaskScheduler(schedules, repository);
    const taskWorker = new TaskWorker({ queueKey: TASK_QUEUE_KEY, batchSize: configuration.batchSize, registry, repository, resources });
    const connections = new ManagedConnectionTaskService(() => catalog, environment);
    const connectionRegistry = new TaskRegistry();
    connectionRegistry.register(connections.definition());
    connectionRegistry.seal();
    const loopSignal = AbortSignal.any([controller.signal, drainController.signal]);
    const connectionLoops = Array.from({ length: connections.configuration.concurrency }, () => {
      const worker = new TaskWorker({ queueKey: CONNECTION_TASK_QUEUE, batchSize: 1,
        registry: connectionRegistry, repository, resources });
      return () => runTaskLoop({ scheduler: { scheduleDue: async () => 0 }, worker,
        signal: loopSignal, workerSignal: loopSignal, batchSize: 1,
        idleWaitMs: connections.configuration.pollMs, maxErrorBackoffMs: 30_000,
        onError: () => diagnostics.record('warn', 'worker_retry') });
    });
    const serverLoop = () => runTaskLoop({
      scheduler,
      worker: taskWorker,
      signal: loopSignal,
      workerSignal: controller.signal,
      batchSize: configuration.batchSize,
      idleWaitMs: configuration.pollMs,
      maxErrorBackoffMs: 30_000,
      onError: () => diagnostics.record('warn', 'worker_retry'),
    });
    running = true;
    operationId = 'executeWorkerTasks';
    diagnostics.record('info', 'worker_ready');
    // A fatal lane aborts siblings before shared registry/database cleanup.
    const loops = [serverLoop, ...connectionLoops].map((run) => run().catch((error: unknown) => {
      stop(error);
      if (error instanceof TaskHandlerUnresponsiveError) reportRuntimeFailure('task_handler_unresponsive');
      throw error;
    }));
    const settled = await Promise.allSettled(loops);
    const failed = settled.find((result) => result.status === 'rejected');
    if (failed?.status === 'rejected') throw failed.reason;
    if (heartbeatFailure) throw heartbeatFailure;
  } catch (error) {
    processFailure = error;
    stop(error);
    diagnostics.record('error', 'worker_failed', { operationId, startupFailureCode: workerStartupFailureCode(error), ...(!running ? {
      durationMs: performance.now() - startupStarted,
    } : {}) });
    // Stop live uncooperative work before any asynchronous cleanup or lease
    // reclaim. The registered process supervisor terminates immediately.
    if (error instanceof TaskHandlerUnresponsiveError) reportRuntimeFailure('task_handler_unresponsive');
    throw error;
  } finally {
    beginShutdown();
    clearInterval(shutdownWatcher);
    if (heartbeat) clearInterval(heartbeat);
    try {
      try { if (ownsRuntime) removeOwnedNotificationWorkerHeartbeat(environment); }
      catch (error) { cleanupFailed = true; cleanupErrors.push(error); }
      await shutdownReading;
      if (ownsRuntime) await removeOwnedShutdownRequest(environment);
      try { await attachmentTask?.recovery.close(); } catch (error) { cleanupFailed = true; cleanupErrors.push(error); }
      try { await assetTask?.recovery.close(); } catch (error) { cleanupFailed = true; cleanupErrors.push(error); }
      try { if (ownsRuntime) await stopMarketplacePluginProcesses(); } catch (error) { cleanupFailed = true; cleanupErrors.push(error); }
      try { if (ownsRuntime) await closeExtensionStorage(); } catch (error) { cleanupFailed = true; cleanupErrors.push(error); }
      try { if (ownsRuntime) await closeDatabasePool(); } catch (error) { cleanupFailed = true; cleanupErrors.push(error); }
      diagnostics.record(cleanupFailed ? 'error' : 'info', cleanupFailed ? 'runtime_stop_failed' : 'worker_stopped');
    } finally {
      clearTimeout(shutdownTimeout); unregisterFailure(); output.close();
      process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop);
    }
    if (cleanupFailed) throw new AggregateError([...(processFailure === undefined ? [] : [processFailure]), ...cleanupErrors], 'Background worker cleanup failed.');
  }
}

function shutdownRequested(environment: NodeJS.ProcessEnv): Promise<boolean> {
  return readRuntimeCommand(environment.NOTIFICATION_WORKER_SHUTDOWN_PATH, environment.NOTIFICATION_WORKER_IDENTITY);
}

async function removeOwnedShutdownRequest(environment: NodeJS.ProcessEnv): Promise<void> {
  const shutdownPath = environment.NOTIFICATION_WORKER_SHUTDOWN_PATH;
  const identity = environment.NOTIFICATION_WORKER_IDENTITY;
  if (!shutdownPath || !identity) return;
  try {
    if (await readRuntimeCommand(shutdownPath, identity)) unlinkSync(shutdownPath);
  } catch {
    // The launcher owns malformed or stale shutdown request cleanup.
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  runNotificationDeliveryWorkerProcess().catch((error: unknown) => {
    console.error(error instanceof TaskHandlerUnresponsiveError
      ? 'notification-worker: handler did not acknowledge cancellation; restarting is required.'
      : 'notification-worker: worker stopped after a failure.');
    // Terminate uncooperative work before a replacement may reclaim its lease.
    fatalExit();
  });
}

function fatalExit(): never {
  terminateIsolatedPluginChildren();
  process.exit(1);
}
