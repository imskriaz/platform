import { databaseConfiguration, DEFAULT_POOL_SIZE } from '../../database/pool.ts';
import { reportRuntimeFailure } from '../platform/runtime-failure.ts';
import { PluginApplicationUnavailableError } from './application-settings.ts';

export type PluginOperationResources = Readonly<{ concurrency: number; timeoutMs: number; cleanupGraceMs: number; poolSize: number }>;
export function pluginOperationResources(environment: NodeJS.ProcessEnv = process.env): PluginOperationResources {
  const integer = (key: string, fallback: number, minimum: number, maximum: number) => {
    const raw = environment[key];
    const value = raw === undefined ? fallback : /^\d+$(?![\s\S])/u.test(raw) ? Number(raw) : NaN;
    if (!Number.isSafeInteger(value) || value < minimum || value > maximum) throw new Error(`Plugin operation resource limit is invalid: ${key}`);
    return value;
  };
  return Object.freeze({ concurrency: integer('PLUGIN_OPERATION_CONCURRENCY', 2, 1, 16),
    timeoutMs: integer('PLUGIN_OPERATION_TIMEOUT_MS', 5000, 100, 60_000),
    cleanupGraceMs: integer('PLUGIN_OPERATION_CLEANUP_GRACE_MS', 1000, 50, 5000),
    poolSize: environment.DATABASE_URL === undefined ? DEFAULT_POOL_SIZE : databaseConfiguration(environment.DATABASE_URL).max! });
}

type OperationBudget = { resources: PluginOperationResources; active: number; unavailable: boolean };
function budget(): OperationBudget {
  const state = globalThis as typeof globalThis & { platformPluginOperationBudget?: OperationBudget };
  return state.platformPluginOperationBudget ??= { resources: pluginOperationResources(), active: 0, unavailable: false };
}
export function pluginOperationResourceSnapshot(): Readonly<{ active_operations: number; accepting: boolean }> {
  const current = budget();
  return { active_operations: current.active, accepting: !current.unavailable };
}
export class PluginOperationOverloadedError extends PluginApplicationUnavailableError {
  readonly retryable = true;
}
export class PluginOperationTimeoutError extends PluginApplicationUnavailableError {
  readonly retryable = true;
}
export type PluginOperationAdmission = Readonly<{ signal: AbortSignal; deadlineAt: number; assertActive(): void; release(): void }>;

/** No waiting queue. A reservation covers pool acquisition through physical
 * transaction/cache settlement, including cancellation and failed rollback. */
export function admitPluginOperation(environment: NodeJS.ProcessEnv = process.env, requestSignal?: AbortSignal,
  onUnresponsive: () => void = () => reportRuntimeFailure('plugin_operation_unresponsive')): PluginOperationAdmission {
  requestSignal?.throwIfAborted();
  const resources = pluginOperationResources(environment);
  const current = budget();
  const maximum = Math.min(resources.concurrency, current.resources.concurrency, resources.poolSize - 1, current.resources.poolSize - 1);
  if (current.unavailable || current.active >= maximum) throw new PluginOperationOverloadedError();
  current.active += 1;
  const expiry = new AbortController();
  const signal = requestSignal ? AbortSignal.any([expiry.signal, requestSignal]) : expiry.signal;
  const timeoutMs = Math.min(resources.timeoutMs, current.resources.timeoutMs);
  const cleanupGraceMs = Math.min(resources.cleanupGraceMs, current.resources.cleanupGraceMs);
  const deadlineAt = Date.now() + timeoutMs;
  const monotonicDeadline = performance.now() + timeoutMs;
  let released = false;
  let cleanupTimer: ReturnType<typeof setTimeout> | undefined;
  const onAbort = () => {
    cleanupTimer ??= setTimeout(() => {
      if (released || current.unavailable) return;
      current.unavailable = true;
      try { onUnresponsive(); } catch { /* Admission stays closed until process replacement. */ }
    }, cleanupGraceMs);
    cleanupTimer.unref();
  };
  const timer = setTimeout(() => expiry.abort(new PluginOperationTimeoutError()), timeoutMs);
  timer.unref();
  signal.addEventListener('abort', onAbort, { once: true });
  return Object.freeze({ signal, deadlineAt,
    assertActive: () => {
      if ((Date.now() >= deadlineAt || performance.now() >= monotonicDeadline) && !expiry.signal.aborted) expiry.abort(new PluginOperationTimeoutError());
      signal.throwIfAborted();
      if (released || current.unavailable) throw new PluginOperationOverloadedError();
    },
    release: () => {
      if (released) return;
      released = true;
      clearTimeout(timer); clearTimeout(cleanupTimer);
      signal.removeEventListener('abort', onAbort);
      current.active -= 1;
    },
  });
}
