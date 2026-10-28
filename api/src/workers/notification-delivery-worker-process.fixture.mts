import { registerHooks } from 'node:module';
import assert from 'node:assert/strict';
import { writeSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import type { NotificationSourceResolver } from '@platform/notification-contracts';
import { writeNotificationWorkerHeartbeat, removeOwnedNotificationWorkerHeartbeat } from '../core/platform/notification-worker-health.ts';
import { TaskHandlerUnresponsiveError } from '../core/tasks/worker.ts';

const scenario = process.argv[2];
const workerURL = new URL('./notification-delivery-worker.ts', import.meta.url).href;
const realSetTimeout = globalThis.setTimeout;
const realSetInterval = globalThis.setInterval;
// Exercise the production deadline callback without making every fault wait ten seconds.
globalThis.setTimeout = ((callback: (...arguments_: unknown[]) => void, milliseconds?: number, ...arguments_: unknown[]) => {
  if (milliseconds === 10_000) emit('deadline.started');
  return realSetTimeout(callback, milliseconds === 10_000 ? 500 : milliseconds, ...arguments_);
}) as typeof setTimeout;
globalThis.setInterval = ((callback: (...arguments_: unknown[]) => void, milliseconds?: number, ...arguments_: unknown[]) =>
  realSetInterval(callback, milliseconds === 250 ? 5 : milliseconds, ...arguments_)) as typeof setInterval;

function emit(event: string, details: Record<string, unknown> = {}) {
  if (process.connected) process.send?.({ event, ...details }, () => {});
}
const pending = new Map<string, () => void>();
let drain = false;
let poolCreated = false;
let pluginCreated = false;
let storageCreated = false;
let batches = 0;
const heldStage = scenario?.startsWith('hold:') ? scenario.slice(5) : undefined;
const failedStage = scenario?.startsWith('fail:') ? scenario.slice(5) : undefined;
async function stage(name: string) {
  emit(name);
  if (heldStage === name) await new Promise<void>((resolve) => pending.set(name, resolve));
  if (failedStage === name || scenario === 'primary-and-cleanup' && name === 'plugins.open') throw new Error(`fixture:${name}`);
}
async function dispose(name: string) {
  emit(name);
  if (scenario === `hang:${name}`) await new Promise<void>(() => {});
  if (scenario === 'cleanup-failures' || scenario === 'primary-and-cleanup' && name === 'storage.close') throw new Error(`fixture:${name}`);
}

class Registry {
  register() {}
  seal() {}
}
class Service {
  registerSourceResolver(owner: string, resolver: NotificationSourceResolver) {
    assert.equal(owner, 'forms');
    assert.equal(typeof resolver.assertActive, 'function');
    assert.equal(typeof resolver.resolveAttachments, 'function');
    emit('forms.resolver.registered');
  }
  allowed() { return Promise.resolve(true); }
  task() { return {}; }
  definitions() { return []; }
  schedule() { return {}; }
}
class Scheduler {
  async scheduleDue() { await stage('scheduled'); return 0; }
}
class Worker {
  queueKey: string;
  constructor(options: { queueKey: string }) { this.queueKey = options.queueKey; }
  async runBatch(signal: AbortSignal) {
    if (this.queueKey !== 'server') {
      await new Promise<void>((resolve) => {
        if (signal.aborted) resolve();
        else signal.addEventListener('abort', () => resolve(), { once: true });
      });
      emit('connection.stopped');
      return { claimed: 0 };
    }
    batches += 1;
    emit('batch.started', { batches, aborted: signal.aborted });
    if (scenario === 'fatal-provider') throw new TaskHandlerUnresponsiveError();
    const abort = () => emit('batch.aborted');
    signal.addEventListener('abort', abort, { once: true });
    try {
      if (scenario === 'drain') {
        await wait(650);
        emit('batch.completed', { aborted: signal.aborted });
      } else if (scenario === 'hang:batch') {
        await new Promise<void>(() => {});
      } else {
        await new Promise<void>((resolve) => {
          if (signal.aborted) resolve();
          else signal.addEventListener('abort', () => resolve(), { once: true });
        });
      }
    } finally { signal.removeEventListener('abort', abort); }
    return { claimed: 1 };
  }
}
class Connections {
  configuration = { concurrency: 1, pollMs: 250 };
  definition() { return {}; }
}
const catalog = { notificationDriverRegistrations: () => [], roleContributions: () => [] };
const mocks = {
  coreNotificationDrivers: () => [], NotificationDeliveryRepository: Service, NotificationDeliveryService: Service,
  reconciledPluginRegistry: async () => { pluginCreated = true; await stage('plugins.open'); return catalog; },
  stopMarketplacePluginProcesses: async () => { if (pluginCreated) await dispose('plugins.close'); },
  extensionStorage: () => { storageCreated = true; return { recover: () => stage('storage.open') }; },
  closeExtensionStorage: async () => { if (storageCreated) await dispose('storage.close'); },
  databasePool: () => {
    poolCreated = true; emit('database.open');
    return { query: () => stage('database.ping') };
  },
  closeDatabasePool: async () => { if (poolCreated) await dispose('database.close'); },
  withTransaction: async () => {},
  readRuntimeCommand: async () => {
    if (heldStage === 'shutdown.read') await stage('shutdown.read');
    if (scenario === 'shutdown-read-failure') throw new Error('fixture:shutdown.read');
    return drain;
  },
  writeNotificationWorkerHeartbeat: (environment: NodeJS.ProcessEnv) => {
    if (scenario === 'heartbeat-failure') throw new Error('fixture:heartbeat.write');
    if (scenario === 'runtime-heartbeat-failure' && batches > 0) {
      throw new Error('private heartbeat secret', { cause: { code: '08006' } });
    }
    writeNotificationWorkerHeartbeat(environment); emit('heartbeat.written');
  },
  removeOwnedNotificationWorkerHeartbeat: (environment: NodeJS.ProcessEnv) => {
    if (scenario === 'heartbeat-cleanup-failure') throw new Error('fixture:heartbeat.remove');
    removeOwnedNotificationWorkerHeartbeat(environment); emit('heartbeat.removed');
  },
  runAutomaticExtensionUpdates: async () => {},
  reconciledLanguageRegistry: async () => { await stage('languages.open'); return { manifests: () => [] }; },
  reconciledThemeRegistry: async () => {},
  TaskRegistry: Registry, TaskRepository: Service, TaskScheduler: Scheduler, TaskWorker: Worker,
  assetStorageRecoveryTask: () => ({ definition: {}, schedule: {}, recovery: { close: () => dispose('assets.close') } }),
  formAttachmentRecoveryTask: () => ({ definition: {}, schedule: {}, recovery: { close: () => dispose('attachments.close') } }),
  PluginApplicationRemovalService: Service, PluginApplicationTaskService: Service,
  PluginBoundedHostServices: Service, pluginHostMessageResolver: () => {},
  terminateIsolatedPluginChildren: () => {
    emit('children.retired');
    writeSync(1, `${JSON.stringify({ event: 'fixture.children.retired' })}\n`);
  },
  RoleCapabilityRegistry: Service, RoleAuthorizationService: Service, PostgreSQLRolePolicyStore: Service,
  ManagedConnectionTaskService: Connections, CONNECTION_TASK_QUEUE: 'connections',
  formDraftCleanupSchedule: {}, formDraftCleanupTask: {}, formCreationCleanupSchedule: {}, formCreationCleanupTask: {},
  formSubmissionRetentionSchedule: {}, formSubmissionRetentionTask: {},
};
Object.assign(globalThis, { notificationWorkerFixture: mocks });
const exportsByImport: Record<string, string[]> = {
  '../core/channels/index.ts': ['coreNotificationDrivers', 'NotificationDeliveryRepository', 'NotificationDeliveryService'],
  '../core/plugins/registry.ts': ['reconciledPluginRegistry', 'stopMarketplacePluginProcesses'],
  '../core/extension-installation/storage.ts': ['extensionStorage', 'closeExtensionStorage'],
  '../database/pool.ts': ['databasePool', 'closeDatabasePool', 'withTransaction'],
  '../core/platform/runtime-command.ts': ['readRuntimeCommand'],
  '../core/platform/notification-worker-health.ts': ['removeOwnedNotificationWorkerHeartbeat', 'writeNotificationWorkerHeartbeat'],
  '../core/extension-installation/runtime.ts': ['runAutomaticExtensionUpdates'],
  '../core/languages/registry.ts': ['reconciledLanguageRegistry'],
  '../core/themes/registry.ts': ['reconciledThemeRegistry'],
  '../core/tasks/index.ts': ['TaskRegistry', 'TaskRepository', 'TaskScheduler', 'TaskWorker'],
  '../core/admin-assets-network/asset-recovery.ts': ['assetStorageRecoveryTask'],
  '../core/plugins/application-removal.ts': ['PluginApplicationRemovalService'],
  '../core/plugins/application-tasks.ts': ['PluginApplicationTaskService'],
  '../core/plugins/application-host-services.ts': ['PluginBoundedHostServices'],
  '../core/plugins/application-host-messages.ts': ['pluginHostMessageResolver'],
  '../core/plugins/supervisor.ts': ['terminateIsolatedPluginChildren'],
  '../core/roles/index.ts': ['RoleCapabilityRegistry', 'RoleAuthorizationService', 'PostgreSQLRolePolicyStore'],
  '../core/channels/connection-tasks.ts': ['ManagedConnectionTaskService'],
  '../core/channels/connection-task-configuration.ts': ['CONNECTION_TASK_QUEUE'],
  '@platform/forms/server/draft-maintenance': ['formDraftCleanupSchedule', 'formDraftCleanupTask'],
  '@platform/forms/server/creation-maintenance': ['formCreationCleanupSchedule', 'formCreationCleanupTask'],
  '@platform/forms/server/retention-maintenance': ['formSubmissionRetentionSchedule', 'formSubmissionRetentionTask'],
  '@platform/forms/server/attachment-maintenance': ['formAttachmentRecoveryTask'],
};
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL === workerURL && exportsByImport[specifier]) {
      return { url: `worker-fixture:${specifier}`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (!url.startsWith('worker-fixture:')) return nextLoad(url, context);
    const specifier = url.slice('worker-fixture:'.length);
    let source = exportsByImport[specifier].map((name) => `export const ${name} = globalThis.notificationWorkerFixture.${name};`).join('\n');
    if (specifier === '../core/tasks/index.ts') {
      source += `\nexport { runTaskLoop, TaskHandlerUnresponsiveError } from ${JSON.stringify(new URL('../core/tasks/worker.ts', import.meta.url).href)};`;
      source += `\nexport { taskResourceConfiguration } from ${JSON.stringify(new URL('../core/tasks/configuration.ts', import.meta.url).href)};`;
    }
    return { format: 'module', source, shortCircuit: true };
  },
});

// A blocked promise alone is not a live process; retain a fixture-owned handle until cleanup.
const keepAlive = realSetInterval(() => {}, 1_000);
const signalsBefore = { interrupt: process.listenerCount('SIGINT'), terminate: process.listenerCount('SIGTERM') };
process.on('message', (message: unknown) => {
  if (!message || typeof message !== 'object') return;
  if ('signal' in message && (message.signal === 'SIGINT' || message.signal === 'SIGTERM')) process.emit(message.signal);
  if ('release' in message && typeof message.release === 'string') pending.get(message.release)?.();
  if ('drain' in message) { drain = true; emit('drain.requested'); }
});
try {
  const { runNotificationDeliveryWorkerProcess } = await import('./notification-delivery-worker.ts');
  emit('imported');
  await runNotificationDeliveryWorkerProcess(process.env);
  emit('settled', { signalsRemoved: process.listenerCount('SIGINT') === signalsBefore.interrupt
    && process.listenerCount('SIGTERM') === signalsBefore.terminate });
} catch (error) {
  const failures = error instanceof AggregateError ? error.errors : [error];
  emit('rejected', { failures: failures.map((failure: unknown) => failure instanceof Error ? failure.message : String(failure)),
    signalsRemoved: process.listenerCount('SIGINT') === signalsBefore.interrupt && process.listenerCount('SIGTERM') === signalsBefore.terminate });
  process.exitCode = 1;
} finally {
  clearInterval(keepAlive); hooks.deregister();
  globalThis.setTimeout = realSetTimeout; globalThis.setInterval = realSetInterval;
  process.disconnect();
}
