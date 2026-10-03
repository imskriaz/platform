export type PluginSupervisorResourceConfiguration = Readonly<{
  maxReleases: number; maxWorkers: number; maxStarting: number; heapPerWorkerMiB: number; heapBudgetMiB: number;
  maxInvocations: number; maxInvocationsPerRelease: number; maxHostOperations: number;
  maxHostCallsPerInvocation: number;
  maxPendingRequestsPerWorker: number;
  maxTransactionsPerWorker: number; maxTransactionCommands: number;
  startupTimeoutMs: number; heartbeatTimeoutMs: number; heartbeatIntervalMs: number;
  shutdownTimeoutMs: number; cancellationGraceMs: number; restartBackoffMs: number; restartBackoffMaxMs: number;
}>;

export const PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS: PluginSupervisorResourceConfiguration = Object.freeze({
  maxReleases: 256, maxWorkers: 16, maxStarting: 4, heapPerWorkerMiB: 128, heapBudgetMiB: 2048,
  maxInvocations: 64, maxInvocationsPerRelease: 16, maxHostOperations: 64,
  maxHostCallsPerInvocation: 32,
  maxPendingRequestsPerWorker: 64,
  maxTransactionsPerWorker: 8, maxTransactionCommands: 64,
  startupTimeoutMs: 5000, heartbeatTimeoutMs: 2000, heartbeatIntervalMs: 1000,
  shutdownTimeoutMs: 2000, cancellationGraceMs: 250, restartBackoffMs: 500, restartBackoffMaxMs: 30_000,
});

const ENVIRONMENT_KEYS: Readonly<Record<keyof PluginSupervisorResourceConfiguration, string>> = Object.freeze({
  maxReleases: 'PLUGIN_MAX_RELEASES', maxWorkers: 'PLUGIN_MAX_WORKERS', maxStarting: 'PLUGIN_MAX_STARTING_WORKERS',
  heapPerWorkerMiB: 'PLUGIN_WORKER_HEAP_MIB', heapBudgetMiB: 'PLUGIN_WORKER_HEAP_BUDGET_MIB',
  maxInvocations: 'PLUGIN_MAX_INVOCATIONS', maxInvocationsPerRelease: 'PLUGIN_MAX_RELEASE_INVOCATIONS',
  maxHostOperations: 'PLUGIN_MAX_HOST_OPERATIONS', maxTransactionsPerWorker: 'PLUGIN_MAX_WORKER_TRANSACTIONS',
  maxHostCallsPerInvocation: 'PLUGIN_MAX_INVOCATION_HOST_CALLS',
  maxPendingRequestsPerWorker: 'PLUGIN_MAX_WORKER_REQUESTS',
  maxTransactionCommands: 'PLUGIN_MAX_TRANSACTION_COMMANDS', startupTimeoutMs: 'PLUGIN_STARTUP_TIMEOUT_MS',
  heartbeatTimeoutMs: 'PLUGIN_HEARTBEAT_TIMEOUT_MS', heartbeatIntervalMs: 'PLUGIN_HEARTBEAT_INTERVAL_MS',
  shutdownTimeoutMs: 'PLUGIN_SHUTDOWN_TIMEOUT_MS', cancellationGraceMs: 'PLUGIN_CANCELLATION_GRACE_MS',
  restartBackoffMs: 'PLUGIN_RESTART_BACKOFF_MS', restartBackoffMaxMs: 'PLUGIN_RESTART_BACKOFF_MAX_MS',
});

export function pluginSupervisorResourceConfiguration(environment: NodeJS.ProcessEnv = process.env): PluginSupervisorResourceConfiguration {
  const values = { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS };
  for (const key of Object.keys(ENVIRONMENT_KEYS) as (keyof PluginSupervisorResourceConfiguration)[]) {
    const raw = environment[ENVIRONMENT_KEYS[key]];
    if (raw === undefined) continue;
    if (!/^\d+$(?![\s\S])/u.test(raw)) throw new Error('Plugin supervisor resource limit must be an integer.');
    values[key] = Number(raw);
  }
  return validatePluginSupervisorResourceConfiguration(values);
}

export function validatePluginSupervisorResourceConfiguration(configuration: PluginSupervisorResourceConfiguration): PluginSupervisorResourceConfiguration {
  const ceilings: Record<keyof PluginSupervisorResourceConfiguration, number> = {
    maxReleases: 1024, maxWorkers: 64, maxStarting: 16, heapPerWorkerMiB: 512, heapBudgetMiB: 8192,
    maxInvocations: 256, maxInvocationsPerRelease: 32, maxHostOperations: 256,
    maxHostCallsPerInvocation: 256,
    maxPendingRequestsPerWorker: 256,
    maxTransactionsPerWorker: 16, maxTransactionCommands: 256,
    startupTimeoutMs: 60_000, heartbeatTimeoutMs: 60_000, heartbeatIntervalMs: 60_000,
    shutdownTimeoutMs: 60_000, cancellationGraceMs: 5000, restartBackoffMs: 60_000, restartBackoffMaxMs: 60_000,
  };
  if (Object.keys(configuration).some(key => !Object.hasOwn(ceilings, key))) throw new Error('Plugin supervisor resource limit is unknown.');
  for (const key of Object.keys(ceilings) as (keyof PluginSupervisorResourceConfiguration)[]) {
    const value = configuration[key];
    const minimum = key === 'heapPerWorkerMiB' ? 32 : key.endsWith('Ms') ? 10 : 1;
    if (!Number.isSafeInteger(value) || value < minimum || value > ceilings[key]) throw new Error(`Plugin supervisor resource limit is invalid: ${key}`);
  }
  if (configuration.heapBudgetMiB < configuration.heapPerWorkerMiB || configuration.maxStarting > configuration.maxWorkers
    || configuration.maxInvocationsPerRelease > configuration.maxInvocations || configuration.restartBackoffMaxMs < configuration.restartBackoffMs) {
    throw new Error('Plugin supervisor resource limits are inconsistent.');
  }
  return Object.freeze({ ...configuration });
}
