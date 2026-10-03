import { fork, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { PLUGIN_HOST_SERVICES, parsePluginApplication, parsePluginRuntime, validExtensionKey, validExtensionVersion, type PluginApplication, type PluginRuntime } from '@platform/extensions';
import type {
  ManagedChannelConnectionStatus,
  NotificationTransactionContext,
  NotificationTransactionRunner,
  PluginContractDescriptor,
  PluginCredentialBinding,
  PluginCredentialVault,
} from '@platform/notification-contracts';
import { withTransaction } from '../../database/pool.ts';
import { normalizeManagedConnectionStatus } from '../channels/connection-status.ts';
import { reportRuntimeFailure } from '../platform/runtime-failure.ts';
import {
  HostPluginCredentialVault,
  MAXIMUM_PLUGIN_CIPHERTEXT_BYTES,
  MAXIMUM_PLUGIN_CREDENTIAL_BYTES,
} from '../extensions/plugin-credential-vault.ts';
import { pluginSupervisorResourceConfiguration, validatePluginSupervisorResourceConfiguration,
  type PluginSupervisorResourceConfiguration } from './supervisor-configuration.ts';
import { isAllowedPluginSql, preparePluginSql, PLUGIN_SQL_RELATIONS } from './plugin-sql-policy.mjs';

const WORKER_PATH = fileURLToPath(new URL('./isolated-plugin-worker.mjs', import.meta.url));
const SQL_POLICY_PATH = fileURLToPath(new URL('./plugin-sql-policy.mjs', import.meta.url));
const COMMAND_IDENTITY_PATH = fileURLToPath(new URL('../../../../core/extensions/src/plugin-command-identity.mjs', import.meta.url));
const MANAGED_START_PATH = fileURLToPath(new URL('./managed-start-lifetime.mjs', import.meta.url));
const MAX_STDERR_BYTES = 8_192;
const MAX_INVOCATION_BYTES = 1024 * 1024;
const MAX_SQL_PARAMETERS = 64;
const MAX_SQL_ROWS = 10_000;
const CONTRACT_ID = /^[a-z][a-z0-9-]{0,63}\.[a-z][a-z0-9.-]{0,63}$/u;

type ResourceBudget = {
  configuration: PluginSupervisorResourceConfiguration;
  releases: number; workers: number; starting: number; heapMiB: number; healthy: number;
  invocations: number; hostOperations: number;
  children: Set<ChildProcess>; shuttingDown: boolean;
};

function resourceBudget(): ResourceBudget {
  const state = globalThis as typeof globalThis & { platformPluginResourceBudget?: ResourceBudget };
  return state.platformPluginResourceBudget ??= { configuration: pluginSupervisorResourceConfiguration(),
    releases: 0, workers: 0, starting: 0, heapMiB: 0, healthy: 0, invocations: 0, hostOperations: 0,
    children: new Set(), shuttingDown: false };
}

/** Fail-stop calls this before exiting the parent. Normal shutdown uses close()
 * and observes every exit; OS deployment supervision must also reap the tree.
 * A sent kill signal does not release any live worker reservation.
 */
export function terminateIsolatedPluginChildren(): void {
  const budget = resourceBudget();
  budget.shuttingDown = true;
  for (const child of budget.children) {
    if (!exited(child)) { try { child.kill('SIGKILL'); } catch { /* The process supervisor must reap the child tree. */ } }
  }
}

/** Process-local admission counters; the heap reservation is not an RSS or OS sandbox claim. */
export type IsolatedPluginResourceSnapshot = Readonly<{
  release_facades: number; workers: number; starting: number; healthy: number; reserved_heap_mib: number;
  invocations: number; host_operations: number;
}>;
export function isolatedPluginResourceSnapshot(): IsolatedPluginResourceSnapshot {
  const budget = resourceBudget();
  return { release_facades: budget.releases, workers: budget.workers, starting: budget.starting, healthy: budget.healthy,
    reserved_heap_mib: budget.heapMiB, invocations: budget.invocations, host_operations: budget.hostOperations };
}

function acquireWorker(resources: PluginSupervisorResourceConfiguration): () => void {
  const budget = resourceBudget();
  if (budget.workers >= Math.min(resources.maxWorkers, budget.configuration.maxWorkers)
    || budget.heapMiB + resources.heapPerWorkerMiB > Math.min(resources.heapBudgetMiB, budget.configuration.heapBudgetMiB)) {
    throw new IsolatedPluginError('worker.overloaded');
  }
  budget.workers += 1; budget.heapMiB += resources.heapPerWorkerMiB;
  let released = false;
  return () => { if (!released) { released = true; budget.workers -= 1; budget.heapMiB -= resources.heapPerWorkerMiB; } };
}

function acquireHostOperation(resources: PluginSupervisorResourceConfiguration): (() => void) | undefined {
  const budget = resourceBudget();
  if (budget.hostOperations >= Math.min(resources.maxHostOperations, budget.configuration.maxHostOperations)) return undefined;
  budget.hostOperations += 1;
  let released = false;
  return () => { if (!released) { released = true; budget.hostOperations -= 1; } };
}

export type IsolatedPluginRegistration = Readonly<{
  protocolVersion: 2;
  key: string;
  version: string;
  notificationDrivers: readonly Readonly<{
    key: string;
    supportedTypes: readonly string[];
    configurationMode: 'manual' | 'managed';
  }>[];
  managedConnections: readonly Readonly<{
    providerKey: string;
    driverKey: string;
    name: string;
    supportedTypes: readonly string[];
    artifactKinds: readonly ('qr' | 'pairing_code')[];
    community: boolean;
    adminNotice?: string;
  }>[];
  contractDescriptors: readonly PluginContractDescriptor[];
  application?: PluginApplication;
  runtime?: PluginRuntime;
}>;

export type IsolatedPluginProcess = Readonly<{
  registration: IsolatedPluginRegistration;
  ping(): Promise<void>;
  invoke(input: Readonly<{
    target: 'notificationDriver' | 'managedConnection' | 'pluginContract' | 'pluginOperation' | 'pluginTask' | 'pluginHook';
    key: string;
    method: 'send' | 'status' | 'start' | 'disconnect' | 'invoke';
    args: readonly unknown[];
    deadlineAt: number;
    signal?: AbortSignal;
    hostCall?: (service: string, input: unknown, signal: AbortSignal) => Promise<unknown>;
    onProgress?: (value: ManagedChannelConnectionStatus) => Promise<void>;
    transactionRunner?: NotificationTransactionRunner;
  }>): Promise<unknown>;
  stop(): Promise<void>;
}>;

export class IsolatedPluginSupervisor {
  readonly #startupTimeoutMs: number;
  readonly #heartbeatTimeoutMs: number;
  readonly #shutdownTimeoutMs: number;
  readonly #runTransaction: NotificationTransactionRunner;
  readonly #credentialVaultFactory: (pluginKey: string) => PluginCredentialVault;
  readonly #processes = new Map<string, IsolatedPluginProcess>();
  readonly #starts = new Map<string, Promise<IsolatedPluginProcess>>();
  readonly #canonicalStarts = new Map<string, Promise<IsolatedPluginProcess>>();
  readonly #restarts = new Map<string, { attempts: number; after: number; healthySince?: number }>();
  readonly #resources: PluginSupervisorResourceConfiguration;
  readonly #onUnresponsive: () => void;
  #cleanupFailure: unknown;
  #closed = false;

  constructor(options: Readonly<{
    startupTimeoutMs?: number;
    heartbeatTimeoutMs?: number;
    shutdownTimeoutMs?: number;
    runTransaction?: NotificationTransactionRunner;
    credentialVaultFactory?: (pluginKey: string) => PluginCredentialVault;
    resources?: PluginSupervisorResourceConfiguration;
    onUnresponsive?: () => void;
  }> = {}) {
    this.#resources = validatePluginSupervisorResourceConfiguration({ ...options.resources ?? resourceBudget().configuration,
      ...(options.startupTimeoutMs === undefined ? {} : { startupTimeoutMs: options.startupTimeoutMs }),
      ...(options.heartbeatTimeoutMs === undefined ? {} : { heartbeatTimeoutMs: options.heartbeatTimeoutMs }),
      ...(options.shutdownTimeoutMs === undefined ? {} : { shutdownTimeoutMs: options.shutdownTimeoutMs }),
    });
    this.#startupTimeoutMs = this.#resources.startupTimeoutMs;
    this.#heartbeatTimeoutMs = this.#resources.heartbeatTimeoutMs;
    this.#shutdownTimeoutMs = this.#resources.shutdownTimeoutMs;
    this.#onUnresponsive = options.onUnresponsive ?? (() => reportRuntimeFailure('plugin_worker_unresponsive'));
    this.#runTransaction = options.runTransaction ?? ((context, operation) => withTransaction(context, (client) => operation(client)));
    this.#credentialVaultFactory = options.credentialVaultFactory ?? ((pluginKey) => new HostPluginCredentialVault(pluginKey));
  }

  async retain(processes: readonly IsolatedPluginProcess[]): Promise<void> {
    const retained = new Set(processes);
    await Promise.allSettled([...this.#starts.values()]);
    await Promise.all([...this.#processes.values()].filter((process) => !retained.has(process)).map((process) => process.stop()));
    if (this.#cleanupFailure) throw this.#cleanupFailure;
  }

  async close(): Promise<void> {
    this.#closed = true;
    await Promise.allSettled([...this.#starts.values()]);
    await Promise.all([...this.#processes.values()].map((process) => process.stop()));
    if (this.#cleanupFailure) throw this.#cleanupFailure;
  }

  async start(input: Readonly<{ key: string; version: string; releasePath: string; serverEntry: 'server.mjs' }>): Promise<IsolatedPluginProcess> {
    if (this.#closed || this.#cleanupFailure || resourceBudget().shuttingDown) throw new IsolatedPluginError('worker.unavailable');
    if (!validExtensionKey(input.key) || !validExtensionVersion(input.version) || input.serverEntry !== 'server.mjs') {
      throw new IsolatedPluginError('worker.input_invalid');
    }
    const identity = `${input.key}\u0000${input.version}\u0000${resolve(input.releasePath, input.serverEntry)}`;
    const pending = this.#starts.get(identity);
    if (pending) return pending;
    if (this.#starts.size >= this.#resources.maxStarting) throw new IsolatedPluginError('worker.overloaded');
    const work = this.#start(input).finally(() => this.#starts.delete(identity));
    this.#starts.set(identity, work);
    return work;
  }

  async #start(input: Readonly<{ key: string; version: string; releasePath: string; serverEntry: 'server.mjs' }>): Promise<IsolatedPluginProcess> {
    const releasePath = await realpath(resolve(input.releasePath));
    const entryPath = await realpath(resolve(releasePath, input.serverEntry));
    if (dirname(entryPath) !== releasePath) throw new IsolatedPluginError('worker.entry_invalid');
    const processKey = `${input.key}\u0000${input.version}\u0000${entryPath}`;
    const pending = this.#canonicalStarts.get(processKey);
    if (pending) return pending;
    const work = this.#startCanonical(input, entryPath, processKey).finally(() => this.#canonicalStarts.delete(processKey));
    this.#canonicalStarts.set(processKey, work);
    return work;
  }

  async #startCanonical(input: Readonly<{ key: string; version: string }>, entryPath: string, processKey: string): Promise<IsolatedPluginProcess> {
    const existing = this.#processes.get(processKey);
    if (existing) {
      try {
        await existing.ping();
        return existing;
      } catch {
        await existing.stop();
        this.#processes.delete(processKey);
      }
    }
    this.#checkBackoff(processKey);
    const budget = resourceBudget();
    if (budget.releases >= Math.min(this.#resources.maxReleases, budget.configuration.maxReleases)) throw new IsolatedPluginError('worker.overloaded');
    budget.releases += 1;
    let registration: IsolatedPluginRegistration;
    try {
      const metadata = await this.#spawnPhysical(input, entryPath, processKey);
      registration = metadata.registration;
      await metadata.stop();
    } catch (error) { budget.releases -= 1; throw error; }
    const lifetime = new AbortController();
    const active = new Set<Promise<unknown>>();
    let stopping: Promise<void> | undefined;
    let cleanupFailure: unknown;
    const facade: IsolatedPluginProcess = Object.freeze({
      registration,
      ping: async () => {
        if (lifetime.signal.aborted || this.#closed || this.#cleanupFailure || resourceBudget().shuttingDown) throw new IsolatedPluginError('worker.unavailable');
        this.#checkBackoff(processKey);
      },
      invoke: (invocation) => {
        if (lifetime.signal.aborted || this.#closed || this.#cleanupFailure || resourceBudget().shuttingDown) return Promise.reject(new IsolatedPluginError('worker.unavailable'));
        try { validateInvocation(invocation); this.#checkBackoff(processKey); }
        catch (error) { return Promise.reject(error); }
        const budget = resourceBudget();
        if (active.size >= this.#resources.maxInvocationsPerRelease
          || budget.invocations >= Math.min(budget.configuration.maxInvocations, this.#resources.maxInvocations)) return Promise.reject(new IsolatedPluginError('worker.overloaded'));
        budget.invocations += 1;
        const work = (async () => {
          const expiry = new AbortController();
          const timer = setTimeout(() => expiry.abort(new IsolatedPluginError('invocation.timeout')), Math.max(1, invocation.deadlineAt - Date.now()));
          const signal = AbortSignal.any([lifetime.signal, expiry.signal, ...(invocation.signal ? [invocation.signal] : [])]);
          let child: IsolatedPluginProcess | undefined;
          let unreaped = false;
          let result: unknown;
          let failure: unknown;
          let failed = false;
          try {
            child = await this.#spawnPhysical(input, entryPath, processKey, signal);
            if (!isDeepStrictEqual(child.registration, registration)) {
              this.#failed(processKey);
              throw new IsolatedPluginError('worker.registration_changed');
            }
            if (Date.now() >= invocation.deadlineAt) throw new IsolatedPluginError('invocation.timeout');
            result = await child.invoke({ ...invocation, signal });
            signal.throwIfAborted();
            const failure = this.#restarts.get(processKey);
            if (failure) {
              failure.healthySince ??= Date.now();
              if (Date.now() - failure.healthySince >= this.#resources.restartBackoffMaxMs) this.#restarts.delete(processKey);
            }
          } catch (error) {
            if (error instanceof IsolatedPluginError && error.diagnosticCode === 'worker.stop_timeout') {
              unreaped = true; cleanupFailure ??= error; this.#cleanupFailure ??= error;
            }
            failed = true;
            failure = error;
          }
          // Invocation and host reservations remain held until physical cleanup.
          // stop() also drains host work that outlives a child cancellation.
          try { await child?.stop(); }
          catch (error) { cleanupFailure ??= error; this.#cleanupFailure ??= error; throw error; }
          finally { clearTimeout(timer); }
          if (!unreaped) budget.invocations -= 1;
          if (signal.aborted) throw signal.reason instanceof IsolatedPluginError ? signal.reason : new IsolatedPluginError('invocation.cancelled');
          if (Date.now() >= invocation.deadlineAt) throw new IsolatedPluginError('invocation.timeout');
          if (failed) throw failure;
          return result;
        })();
        active.add(work);
        void work.then(() => active.delete(work), () => active.delete(work));
        return work;
      },
      stop: () => {
        if (stopping) return stopping;
        lifetime.abort(new IsolatedPluginError('worker.unavailable'));
        stopping = Promise.allSettled([...active]).then(() => {
          if (cleanupFailure) throw cleanupFailure;
          if (this.#processes.get(processKey) === facade) this.#processes.delete(processKey);
          budget.releases -= 1;
        });
        return stopping;
      },
    });
    this.#processes.set(processKey, facade);
    return facade;
  }

  #checkBackoff(processKey: string): void {
    const failure = this.#restarts.get(processKey);
    if (failure && failure.after > Date.now()) throw new IsolatedPluginError('worker.restart_backoff');
  }

  async #spawnPhysical(input: Readonly<{ key: string; version: string }>, entryPath: string, processKey: string,
    signal?: AbortSignal): Promise<IsolatedPluginProcess> {
    signal?.throwIfAborted();
    const budget = resourceBudget();
    if (budget.starting >= Math.min(budget.configuration.maxStarting, this.#resources.maxStarting)) throw new IsolatedPluginError('worker.overloaded');
    const releaseWorker = acquireWorker(this.#resources);
    budget.starting += 1;
    let credentialVault: PluginCredentialVault;
    let child: ChildProcess;
    try { credentialVault = this.#credentialVaultFactory(input.key); child = fork(WORKER_PATH, [entryPath, input.key, input.version,
      JSON.stringify({ maxInvocations: 1, maxPendingRequests: this.#resources.maxPendingRequestsPerWorker,
        maxHostServices: PLUGIN_HOST_SERVICES.length })], {
      env: isolatedEnvironment(input.key, input.version),
      execArgv: [
        '--permission',
        `--max-old-space-size=${this.#resources.heapPerWorkerMiB}`,
        `--allow-fs-read=${WORKER_PATH}`,
        `--allow-fs-read=${SQL_POLICY_PATH}`,
        `--allow-fs-read=${COMMAND_IDENTITY_PATH}`,
        `--allow-fs-read=${MANAGED_START_PATH}`,
        `--allow-fs-read=${entryPath}`,
      ],
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    }); } catch (error) { budget.starting -= 1; releaseWorker(); this.#failed(processKey); throw new IsolatedPluginError('worker.start_failed', { cause: error }); }
    child.setMaxListeners(16);
    if (child.pid !== undefined) resourceBudget().children.add(child);
    child.once('exit', () => resourceBudget().children.delete(child));
    child.once('exit', releaseWorker);
    let ready = false;
    child.on('error', () => {
      if (child.pid === undefined) releaseWorker(); // Spawn failure never created a worker.
      else if (ready && !exited(child)) this.#onUnresponsive();
    });
    let stderr = '';
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk: string) => {
      if (stderr.length < MAX_STDERR_BYTES) stderr = `${stderr}${chunk}`.slice(0, MAX_STDERR_BYTES);
    });
    let registration: IsolatedPluginRegistration;
    const transactions = new Map<string, TransactionSession>();
    const invocationContexts = new Map<string, InvocationContext>();
    const hostWork = new Set<Promise<unknown>>();
    const trackHostWork = (work: Promise<unknown>) => {
      hostWork.add(work);
      void work.then(() => hostWork.delete(work), () => hostWork.delete(work));
    };
    let activeCredentialRequests = 0;
    let activeHostRequests = 0;
    const resources = this.#resources;
    try {
      registration = await waitForReady(child, input.key, input.version, this.#startupTimeoutMs, signal);
    } catch (error) {
      if (!signal?.aborted) this.#failed(processKey);
      try { await terminate(child, this.#shutdownTimeoutMs, this.#onUnresponsive); }
      catch (failure) { this.#cleanupFailure ??= failure; throw failure; }
      throw signal?.aborted ? signal.reason instanceof IsolatedPluginError ? signal.reason : new IsolatedPluginError('invocation.cancelled')
        : error instanceof IsolatedPluginError ? error
        : new IsolatedPluginError('worker.start_failed', { cause: error, stderrPresent: stderr.length > 0 });
    } finally { budget.starting -= 1; }
    let stopped = false;
    let healthy = false;
    const setHealthy = (value: boolean) => {
      if (healthy === value) return;
      healthy = value;
      resourceBudget().healthy += value ? 1 : -1;
    };
    let probing: Promise<void> | undefined;
    let stopping: Promise<void> | undefined;
    ready = true;
    let invoked = false;
    const runTransaction = this.#runTransaction;
    child.on('message', onHostRequest);
    child.once('exit', () => {
      clearInterval(heartbeat);
      setHealthy(false);
      if (!stopped && !signal?.aborted) this.#failed(processKey);
      for (const session of transactions.values()) {
        session.receive({ type: 'transaction-rollback', requestId: '' });
      }
      transactions.clear();
      for (const invocation of invocationContexts.values()) invocation.hostController.abort(new Error('The Plugin worker exited.'));
      invocationContexts.clear();
    });
    const process: IsolatedPluginProcess = Object.freeze({
      registration,
      ping: async () => {
        if (stopped || resourceBudget().shuttingDown || child.exitCode !== null || child.killed) throw new IsolatedPluginError('worker.unavailable');
        if (probing) return probing;
        probing = ping(child, this.#heartbeatTimeoutMs).then(() => {
          if (stopped || exited(child)) throw new IsolatedPluginError('worker.unavailable');
          setHealthy(true);
        }).catch(async (error: unknown) => {
          setHealthy(false);
          await terminate(child, this.#shutdownTimeoutMs, this.#onUnresponsive).catch(() => undefined);
          throw error;
        }).finally(() => { probing = undefined; });
        return probing;
      },
      invoke: async (input) => {
        if (stopped || resourceBudget().shuttingDown || child.exitCode !== null || child.killed) throw new IsolatedPluginError('worker.unavailable');
        if (invoked) throw new IsolatedPluginError('worker.unavailable');
        invoked = true;
        return invoke(child, input, invocationContexts, this.#resources.cancellationGraceMs, this.#shutdownTimeoutMs, this.#onUnresponsive);
      },
      stop: async () => {
        if (stopping) return stopping;
        stopped = true;
        setHealthy(false);
        clearInterval(heartbeat);
        stopping = stop(child, this.#shutdownTimeoutMs, this.#onUnresponsive).then(async () => {
          await Promise.allSettled([...hostWork]);
        }).catch((error: unknown) => { this.#cleanupFailure ??= error; stopping = undefined; throw error; });
        return stopping;
      },
    });
    const heartbeat = setInterval(() => {
      if (!stopped && !probing) void process.ping().catch(() => undefined);
    }, this.#resources.heartbeatIntervalMs);
    heartbeat.unref();
    setHealthy(true);
    return process;

    function onHostRequest(message: unknown): void {
      if (!message || typeof message !== 'object' || typeof (message as { type?: unknown }).type !== 'string') return;
      const value = message as Record<string, unknown>;
      const type = value.type;
      const liveInvocation = (identity: unknown) => {
        const invocation = typeof identity === 'string' ? invocationContexts.get(identity) : undefined;
        return invocation && !invocation.terminalReceived && !invocation.sealed && !invocation.hostController.signal.aborted ? invocation : undefined;
      };
      const deny = (invocation: InvocationContext | undefined, requestId: unknown, code: string) => {
        if (invocation) invocation.hostFailure ??= new IsolatedPluginError(code);
        sendTransactionError(child, requestId, code);
      };
      if (type === 'host-call') {
        const invocation = typeof value.invocationId === 'string' ? invocationContexts.get(value.invocationId) : undefined;
        // The first terminal worker result closes new admission. Existing host
        // work still settles so an already-awaiting Plugin promise can resolve.
        if (!invocation || invocation.terminalReceived || invocation.sealed || invocation.hostController.signal.aborted) return;
        const respond = (ok: boolean, result: unknown) => {
          if (!child.connected || invocation.sealed || invocation.hostController.signal.aborted
            || invocationContexts.get(String(value.invocationId)) !== invocation) return;
          try {
            if (ok) sendTransactionResult(child, value.requestId, true, result);
            else sendTransactionError(child, value.requestId, String(result));
          } catch { /* Worker exit owns invocation failure and cleanup. */ }
        };
        const fail = (code: string) => {
          invocation.hostFailure ??= new IsolatedPluginError(code);
          respond(false, code);
        };
        if (validRequestId(value.requestId) && invocation.hostRequestIds.has(value.requestId)) {
          invocation.hostFailure ??= new IsolatedPluginError('host.unavailable');
          return;
        }
        if (!validRequestId(value.requestId) || !invocation?.hostCall || typeof value.service !== 'string'
          || !registration.runtime?.services.includes(value.service as PluginRuntime['services'][number])
          || jsonBytes(value.input) > 64 * 1024 || activeHostRequests >= resources.maxPendingRequestsPerWorker || invocation.hostCalls >= resources.maxHostCallsPerInvocation
          || invocation.hostController.signal.aborted) {
          return fail('host.unavailable');
        }
        const release = acquireHostOperation(resources);
        if (!release) return fail('host.overloaded');
        invocation.hostRequestIds.add(value.requestId);
        invocation.hostCalls += 1; invocation.pendingHostCalls += 1; activeHostRequests += 1;
        trackHostWork(Promise.resolve().then(() => invocation.hostCall!(value.service as string, value.input, invocation.hostController.signal)).then((result) => {
          if (jsonBytes(result) <= 64 * 1024) respond(true, result);
          else fail('host.result_invalid');
        }, () => fail('host.failed')).finally(() => {
          invocation.pendingHostCalls -= 1; activeHostRequests -= 1; release();
          invocation.onHostSettled?.();
        }).catch(() => { /* Settlement must never create an unhandled promise. */ }));
      } else if (type === 'managed-progress') {
        const invocation = typeof value.invocationId === 'string' ? invocationContexts.get(value.invocationId) : undefined;
        if (!invocation || invocation.terminalReceived || invocation.sealed || invocation.hostController.signal.aborted) return;
        const fail = (code: string) => {
          invocation.hostFailure ??= new IsolatedPluginError(code);
          sendTransactionError(child, value.requestId, code);
        };
        if (!validRequestId(value.requestId) || invocation.hostRequestIds.has(value.requestId)
          || !invocation.onProgress || invocation.progressPublished || jsonBytes(value.value) > 64 * 1024
          || activeHostRequests >= resources.maxPendingRequestsPerWorker
          || invocation.hostCalls >= resources.maxHostCallsPerInvocation) return fail('invocation.progress_invalid');
        let status: ManagedChannelConnectionStatus;
        try { status = normalizeManagedConnectionStatus(value.value); }
        catch { return fail('invocation.progress_invalid'); }
        const release = acquireHostOperation(resources);
        if (!release) return fail('host.overloaded');
        invocation.progressPublished = true;
        invocation.hostRequestIds.add(value.requestId);
        invocation.hostCalls += 1; invocation.pendingHostCalls += 1; activeHostRequests += 1;
        trackHostWork(Promise.resolve().then(() => {
          invocation.hostController.signal.throwIfAborted();
          return invocation.onProgress!(status);
        }).then(() => {
          if (!invocation.hostController.signal.aborted && child.connected)
            sendTransactionResult(child, value.requestId, true, undefined);
        }, () => fail('invocation.progress_failed')).finally(() => {
          invocation.pendingHostCalls -= 1; activeHostRequests -= 1; release(); invocation.onHostSettled?.();
        }));
      } else if (type === 'transaction-begin') {
        const context = liveInvocation(value.invocationId);
        if (!validRequestId(value.id) || typeof value.invocationId !== 'string'
          || !validRequestId(value.requestId)) return deny(context, value.requestId, 'transaction.invocation_invalid');
        if (!context?.context) return deny(context, value.requestId, 'transaction.invocation_invalid');
        if (context.hostRequestIds.has(value.requestId)) return deny(context, value.requestId, 'transaction.invocation_invalid');
        const id = value.id;
        if (transactions.has(id) || transactions.size >= resources.maxTransactionsPerWorker
          || context.hostCalls >= resources.maxHostCallsPerInvocation) return deny(context, value.requestId, 'transaction.limit');
        const release = acquireHostOperation(resources);
        if (!release) return deny(context, value.requestId, 'transaction.limit');
        context.hostRequestIds.add(value.requestId); context.hostCalls += 1; context.pendingHostCalls += 1;
        const session = createTransactionSession(child, value.requestId, context, context.transactionRunner ?? runTransaction, resources.maxTransactionCommands,
          () => { transactions.delete(id); release(); context.pendingHostCalls -= 1; context.onHostSettled?.(); });
        transactions.set(id, session);
        trackHostWork(session.start());
      } else if (type === 'credential-seal' || type === 'credential-open') {
        const invocation = liveInvocation(value.invocationId);
        if (!validRequestId(value.requestId) || typeof value.invocationId !== 'string'
          || !invocation?.context || invocation.sealed || invocation.hostController.signal.aborted) {
          return deny(invocation, value.requestId, 'credential.invocation_invalid');
        }
        if (invocation.hostRequestIds.has(value.requestId)) return deny(invocation, value.requestId, 'credential.invocation_invalid');
        if (activeCredentialRequests >= resources.maxPendingRequestsPerWorker || invocation.hostCalls >= resources.maxHostCallsPerInvocation) {
          return deny(invocation, value.requestId, 'credential.limit');
        }
        const maximum = type === 'credential-seal'
          ? MAXIMUM_PLUGIN_CREDENTIAL_BYTES
          : MAXIMUM_PLUGIN_CIPHERTEXT_BYTES;
        if (typeof value.value !== 'string' || Buffer.byteLength(value.value, 'utf8') < 1
          || Buffer.byteLength(value.value, 'utf8') > maximum) {
          return deny(invocation, value.requestId, 'credential.value_invalid');
        }
        const operation = type === 'credential-seal' ? credentialVault.seal.bind(credentialVault) : credentialVault.open.bind(credentialVault);
        const release = acquireHostOperation(resources);
        if (!release) return deny(invocation, value.requestId, 'credential.limit');
        activeCredentialRequests += 1;
        invocation.hostRequestIds.add(value.requestId); invocation.hostCalls += 1; invocation.pendingHostCalls += 1;
        trackHostWork(Promise.resolve().then(() => {
          invocation.hostController.signal.throwIfAborted();
          const effect = async () => {
            invocation.hostController.signal.throwIfAborted();
            return operation(value.binding as PluginCredentialBinding, value.value as string);
          };
          return invocation.transactionRunner ? invocation.transactionRunner(invocation.context!, effect) : effect();
        }).then(
          (result) => {
            if (child.connected && !invocation.sealed && !invocation.hostController.signal.aborted
              && invocationContexts.get(String(value.invocationId)) === invocation)
              sendTransactionResult(child, value.requestId, true, result);
          },
          () => { invocation.hostFailure ??= new IsolatedPluginError('credential.failed'); sendTransactionError(child, value.requestId, 'credential.failed'); },
        ).finally(() => { activeCredentialRequests -= 1; release(); invocation.pendingHostCalls -= 1; invocation.onHostSettled?.(); }));
      } else {
        const session = typeof value.id === 'string' ? transactions.get(value.id) : undefined;
        if (session) session.receive(value);
        else if (typeof type === 'string' && type.startsWith('transaction-')) {
          // Each physical child owns exactly one invocation. An invented session
          // cannot evade its failure fence by omitting the invocation identity.
          const active = [...invocationContexts.values()].find((invocation) => !invocation.sealed && !invocation.hostController.signal.aborted);
          deny(active, value.requestId, 'transaction.unavailable');
        }
      }
    }
  }

  #failed(key: string): void {
    const previous = this.#restarts.get(key);
    const attempts = Math.min(16, (previous?.attempts ?? 0) + 1);
    this.#restarts.delete(key);
    this.#restarts.set(key, { attempts, after: Date.now() + Math.min(this.#resources.restartBackoffMaxMs, this.#resources.restartBackoffMs * 2 ** Math.min(attempts - 1, 16)) });
    while (this.#restarts.size > this.#resources.maxWorkers * 4) this.#restarts.delete(this.#restarts.keys().next().value!);
  }
}

type TransactionCommand = Readonly<Record<string, unknown>>;
type InvocationContext = {
  context?: NotificationTransactionContext;
  allowedRelations: readonly string[];
  hostCall?: (service: string, input: unknown, signal: AbortSignal) => Promise<unknown>;
  onProgress?: Parameters<IsolatedPluginProcess['invoke']>[0]['onProgress'];
  transactionRunner?: NotificationTransactionRunner;
  progressPublished?: boolean;
  hostCalls: number;
  pendingHostCalls: number;
  hostRequestIds: Set<string>;
  hostFailure?: Error;
  terminalReceived: boolean;
  sealed: boolean;
  onHostSettled?: () => void;
  hostController: AbortController;
};
type TransactionSession = Readonly<{
  start(): Promise<void>;
  receive(message: TransactionCommand): void;
}>;

function createTransactionSession(
  child: ChildProcess,
  beginRequestId: unknown,
  invocation: InvocationContext,
  runTransaction: NotificationTransactionRunner,
  maxCommands: number,
  onDone: () => void,
): TransactionSession {
  const queue: TransactionCommand[] = [];
  let wake: (() => void) | undefined;
  let finished = false;
  let failure: string | undefined;
  let terminal: TransactionCommand | undefined;
  let queuedBytes = 0;
  let commandCount = 0;
  const commandIds = new Set<string>();
  let terminalQueued = false;
  const fail = (code: string) => {
    failure ??= code;
    // Capacity denial is a bounded, retryable host response. A Plugin may
    // catch it and return a safe result; it must not be mistaken for a
    // committed transaction, but it also must not poison the whole invocation.
    if (code !== 'transaction.queue_full') invocation.hostFailure ??= new IsolatedPluginError(code);
    wake?.();
  };
  const onAbort = () => fail('transaction.cancelled');
  invocation.hostController.signal.addEventListener('abort', onAbort, { once: true });
  if (invocation.hostController.signal.aborted) onAbort();
  const next = async (): Promise<TransactionCommand> => {
    if (queue.length === 0 && !failure) {
      await new Promise<void>((resolvePromise) => { wake = resolvePromise; });
      wake = undefined;
    }
    if (failure) throw new IsolatedPluginError(failure);
    const command = queue.shift()!;
    queuedBytes -= jsonBytes(command);
    return command;
  };
  return {
    receive(message) {
      if (finished || !['transaction-query', 'transaction-commit', 'transaction-rollback'].includes(String(message.type))) return;
      if (failure) { sendTransactionError(child, message.requestId, failure); return; }
      if (!validRequestId(message.requestId) || commandIds.has(message.requestId)) {
        fail('transaction.command_invalid'); sendTransactionError(child, message.requestId, 'transaction.command_invalid');
        return;
      }
      if (terminalQueued) { fail('transaction.command_invalid'); sendTransactionError(child, message.requestId, 'transaction.command_invalid'); return; }
      if (queue.length >= maxCommands || commandCount >= maxCommands) {
        fail('transaction.queue_full'); sendTransactionError(child, message.requestId, 'transaction.queue_full');
        fail('transaction.queue_full');
        return;
      }
      const bytes = jsonBytes(message);
      if (bytes + queuedBytes > MAX_INVOCATION_BYTES) {
        fail('transaction.query_invalid'); sendTransactionError(child, message.requestId, 'transaction.query_invalid');
        return;
      }
      commandIds.add(message.requestId); commandCount += 1;
      if (message.type === 'transaction-commit' || message.type === 'transaction-rollback') terminalQueued = true;
      queue.push(message);
      queuedBytes += bytes;
      wake?.();
    },
    async start() {
      const safeContext = transactionContext(invocation.context);
      if (!safeContext) {
        fail('transaction.context_invalid');
        sendTransactionError(child, beginRequestId, 'transaction.context_invalid');
        finished = true;
        invocation.hostController.signal.removeEventListener('abort', onAbort);
        onDone();
        return;
      }
      try {
        await runTransaction(safeContext, async (client) => {
          if (failure) throw new IsolatedPluginError(failure);
          sendTransactionResult(child, beginRequestId, true, undefined);
          while (true) {
            const command = await next();
            if (command.type === 'transaction-query') {
              if (typeof command.requestId !== 'string' || typeof command.sql !== 'string'
                || !Array.isArray(command.values) || command.sql.length === 0
                || command.values.length > MAX_SQL_PARAMETERS || jsonBytes(command.values) > MAX_INVOCATION_BYTES
                || !isAllowedPluginSql(command.sql, invocation.allowedRelations)) {
                fail('transaction.query_invalid'); sendTransactionError(child, command.requestId, 'transaction.query_invalid');
                throw new IsolatedPluginError('transaction.query_invalid');
              }
              try {
                const result = await client.query(preparePluginSql(command.sql, invocation.allowedRelations), command.values);
                if (failure) throw new IsolatedPluginError(failure);
                if (!Array.isArray(result.rows) || result.rows.length > MAX_SQL_ROWS || jsonBytes(result.rows) > MAX_INVOCATION_BYTES) {
                  fail('transaction.result_too_large'); sendTransactionError(child, command.requestId, 'transaction.result_too_large');
                  throw new IsolatedPluginError('transaction.result_too_large');
                } else {
                  sendTransactionResult(child, command.requestId, true, result);
                }
              } catch {
                sendTransactionError(child, command.requestId, 'transaction.query_failed');
                // A failed PostgreSQL statement may poison the transaction. Never acknowledge a later commit.
                throw new IsolatedPluginError(failure ?? 'transaction.query_failed');
              }
              continue;
            }
            if (command.type === 'transaction-commit' || command.type === 'transaction-rollback') {
              terminal = command;
              if (command.type === 'transaction-rollback') throw new IsolatedPluginError('transaction.rolled_back');
              return;
            }
          }
        });
        if (terminal) sendTransactionResult(child, terminal.requestId, true, undefined);
      } catch (error) {
        if (terminal?.type === 'transaction-rollback' && error instanceof IsolatedPluginError && error.diagnosticCode === 'transaction.rolled_back') {
          sendTransactionResult(child, terminal.requestId, true, undefined);
        } else {
          if (failure !== 'transaction.queue_full') {
            invocation.hostFailure ??= new IsolatedPluginError(failure ?? 'transaction.failed');
          }
          sendTransactionError(child, terminal?.requestId ?? beginRequestId, failure ?? 'transaction.failed');
        }
        for (const command of queue) sendTransactionError(child, command.requestId, 'transaction.failed');
      } finally {
        finished = true;
        queue.length = 0;
        invocation.hostController.signal.removeEventListener('abort', onAbort);
        onDone();
      }
    },
  };
}

function transactionContext(value: unknown): NotificationTransactionContext | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const source = value as Record<string, unknown>;
  const context: NotificationTransactionContext = {};
  if (source.networkId !== undefined) {
    if (typeof source.networkId !== 'string' || !/^[1-9][0-9]*$/u.test(source.networkId)) return undefined;
    context.networkId = source.networkId;
  }
  for (const name of ['platformAdmin', 'networkAdmin', 'notificationDelivery'] as const) {
    if (source[name] !== undefined) {
      if (typeof source[name] !== 'boolean') return undefined;
      context[name] = source[name];
    }
  }
  return Object.freeze(context);
}

function sendTransactionResult(child: ChildProcess, requestId: unknown, ok: boolean, value: unknown): void {
  if (typeof requestId !== 'string' && requestId !== undefined) return;
  child.send({ requestId: requestId ?? '', ok, value }, () => undefined);
}

function sendTransactionError(child: ChildProcess, requestId: unknown, code: string): void {
  if (typeof requestId !== 'string' && requestId !== undefined) return;
  child.send({ requestId: requestId ?? '', ok: false, error: { code,
    retryable: /^(?:host\.overloaded|transaction\.(?:limit|queue_full|cancelled)|credential\.limit)$/u.test(code) } }, () => undefined);
}

function validRequestId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9-]{1,96}$/u.test(value);
}

function validateInvocation(input: Parameters<IsolatedPluginProcess['invoke']>[0]): void {
  if (!['notificationDriver', 'managedConnection', 'pluginContract', 'pluginOperation', 'pluginTask', 'pluginHook'].includes(input.target)
    || !['send', 'status', 'start', 'disconnect', 'invoke'].includes(input.method)
    || typeof input.key !== 'string' || input.key.length > 129 || input.key.trim() !== input.key
    || !/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)+$/u.test(input.key)
    || !Array.isArray(input.args) || jsonBytes(input.args) > MAX_INVOCATION_BYTES
    || (input.onProgress !== undefined && (typeof input.onProgress !== 'function' || input.target !== 'managedConnection' || input.method !== 'start'))
    || (input.transactionRunner !== undefined && typeof input.transactionRunner !== 'function')
    || !Number.isSafeInteger(input.deadlineAt) || input.deadlineAt <= Date.now()
    || input.deadlineAt > Date.now() + 120_000 || input.signal?.aborted) throw new IsolatedPluginError('invocation.invalid');
}

function invoke(
  child: ChildProcess,
  input: Parameters<IsolatedPluginProcess['invoke']>[0],
  invocationContexts: Map<string, InvocationContext>,
  cancellationGraceMs: number,
  shutdownTimeoutMs = resourceBudget().configuration.shutdownTimeoutMs,
  onUnresponsive: () => void = () => reportRuntimeFailure('plugin_worker_unresponsive'),
): Promise<unknown> {
  try { validateInvocation(input); } catch (error) { return Promise.reject(error); }
  const id = randomUUID();
  const brokerTarget = input.target === 'pluginOperation' || input.target === 'pluginTask';
  const sdkTarget = brokerTarget || input.target === 'pluginHook';
  const invocation: InvocationContext = {
    context: sdkTarget ? undefined : invocationTransactionContext(input),
    allowedRelations: sdkTarget ? [] : PLUGIN_SQL_RELATIONS,
    ...(brokerTarget && input.hostCall ? { hostCall: input.hostCall } : {}), hostCalls: 0, pendingHostCalls: 0,
    ...(input.onProgress ? { onProgress: input.onProgress } : {}),
    ...(input.transactionRunner ? { transactionRunner: input.transactionRunner } : {}),
    hostRequestIds: new Set(), terminalReceived: false, sealed: false, hostController: new AbortController(),
  };
  invocationContexts.set(id, invocation);
  return new Promise((resolvePromise, reject) => {
    let cancelTimer: ReturnType<typeof setTimeout> | undefined;
    let cancelError: Error | undefined;
    let finished = false;
    let terminalReceived = false;
    let terminalValue: unknown;
    const drain = () => {
      if (terminalReceived && !cancelError && invocation.pendingHostCalls === 0) finish(invocation.hostFailure, terminalValue);
    };
    invocation.onHostSettled = drain;
    const deadline = setTimeout(() => cancel(new IsolatedPluginError('invocation.timeout')), Math.max(1, input.deadlineAt - Date.now()));
    const onExit = () => finish(cancelError ?? new IsolatedPluginError('worker.exited'));
    const onAbort = () => cancel(new IsolatedPluginError('invocation.cancelled'));
    const onMessage = (message: unknown) => {
      if (!message || typeof message !== 'object' || (message as { type?: unknown }).type !== 'result'
        || (message as { id?: unknown }).id !== id) return;
      if (terminalReceived) return;
      terminalReceived = true;
      invocation.terminalReceived = true;
      const result = message as { ok?: unknown; value?: unknown; error?: unknown };
      if (cancelError) return finish(cancelError);
      if (result.ok === true && jsonBytes(result.value) <= MAX_INVOCATION_BYTES) {
        terminalValue = result.value;
        drain();
      }
      else finish(cancelError ?? remoteError(result.error));
    };
    const cancel = (error: Error) => {
      if (finished || cancelTimer !== undefined) return;
      cancelError = error;
      invocation.sealed = true;
      invocationContexts.get(id)?.hostController.abort(error);
      try { child.send({ type: 'cancel', id }, () => undefined); } catch { /* Termination below still owns cleanup. */ }
      cancelTimer = setTimeout(() => {
        void terminate(child, shutdownTimeoutMs, onUnresponsive).then(() => finish(error), (failure: Error) => finish(failure));
      }, cancellationGraceMs);
    };
    const finish = (error?: Error, value?: unknown) => {
      if (finished) return;
      finished = true;
      invocation.sealed = true;
      invocation.onHostSettled = undefined;
      clearTimeout(deadline);
      if (cancelTimer !== undefined) clearTimeout(cancelTimer);
      child.off('exit', onExit);
      child.off('message', onMessage);
      input.signal?.removeEventListener('abort', onAbort);
      invocationContexts.get(id)?.hostController.abort(new Error('The Plugin invocation ended.'));
      invocationContexts.delete(id);
      if (error) reject(error); else resolvePromise(value);
    };
    child.once('exit', onExit);
    child.on('message', onMessage);
    input.signal?.addEventListener('abort', onAbort, { once: true });
    try { child.send({
      type: 'invoke', id, target: input.target, key: input.key, method: input.method,
      args: input.args, deadlineAt: input.deadlineAt,
      progress: Boolean(input.onProgress),
    }, (error) => {
      if (error) cancel(new IsolatedPluginError('worker.send_failed', { cause: error }));
    }); } catch (error) { cancel(new IsolatedPluginError('worker.send_failed', { cause: error })); }
  });
}

function invocationTransactionContext(
  input: Parameters<IsolatedPluginProcess['invoke']>[0],
): NotificationTransactionContext {
  if (input.target === 'notificationDriver') {
    const channel = input.args[0];
    if (channel && typeof channel === 'object') {
      const value = channel as Record<string, unknown>;
      const networkId = typeof value.effectiveNetworkId === 'string'
        ? value.effectiveNetworkId
        : typeof value.networkId === 'string' ? value.networkId : undefined;
      return Object.freeze({ ...(networkId === undefined ? {} : { networkId }), notificationDelivery: true });
    }
    return Object.freeze({ notificationDelivery: true });
  }
  if (input.target === 'pluginContract') {
    const value = input.args[1];
    if (!value || typeof value !== 'object' || Array.isArray(value)) return Object.freeze({});
    const context = value as Record<string, unknown>;
    return Object.freeze({
      ...(typeof context.networkId === 'string' ? { networkId: context.networkId } : {}),
    });
  }
  const scope = input.args[0];
  if (!scope || typeof scope !== 'object') return Object.freeze({});
  const value = scope as Record<string, unknown>;
  return Object.freeze({
    ...(typeof value.networkId === 'string' ? { networkId: value.networkId } : {}),
    ...(value.platformAdmin === true ? { platformAdmin: true } : {}),
    ...(value.networkAdmin === true ? { networkAdmin: true } : {}),
  });
}

export class IsolatedPluginError extends Error {
  readonly diagnosticCode: string;
  readonly stderrPresent: boolean;
  readonly retryable: boolean;
  constructor(diagnosticCode: string, options: ErrorOptions & { stderrPresent?: boolean; retryable?: boolean } = {}) {
    super('The isolated Plugin process is unavailable.', options);
    this.name = 'IsolatedPluginError';
    this.diagnosticCode = /^[a-z][a-z0-9_.-]{0,99}$/u.test(diagnosticCode) ? diagnosticCode : 'worker.failed';
    this.stderrPresent = options.stderrPresent ?? false;
    this.retryable = options.retryable ?? /^(?:worker\.(?:overloaded|restart_backoff|start_timeout|start_failed|unavailable|exited|send_failed|heartbeat_timeout|stop_timeout)|invocation\.(?:timeout|cancelled))$/u.test(this.diagnosticCode);
  }
}

function waitForReady(child: ChildProcess, key: string, version: string, timeoutMs: number, signal?: AbortSignal): Promise<IsolatedPluginRegistration> {
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => finish(new IsolatedPluginError('worker.start_timeout')), timeoutMs);
    const onError = (error: Error) => finish(new IsolatedPluginError('worker.start_failed', { cause: error }));
    const onExit = () => finish(new IsolatedPluginError('worker.exited'));
    const onAbort = () => finish(signal?.reason instanceof IsolatedPluginError ? signal.reason : new IsolatedPluginError('invocation.cancelled'));
    const onMessage = (message: unknown) => {
      try {
        if (isFailure(message)) return finish(new IsolatedPluginError(message.diagnosticCode));
        const registration = parseRegistration(message, key, version);
        if (registration) finish(undefined, registration);
      } catch (error) {
        finish(error instanceof IsolatedPluginError ? error : new IsolatedPluginError('worker.protocol_invalid', { cause: error }));
      }
    };
    const finish = (error?: Error, value?: IsolatedPluginRegistration) => {
      clearTimeout(timer);
      child.off('error', onError);
      child.off('exit', onExit);
      child.off('message', onMessage);
      signal?.removeEventListener('abort', onAbort);
      if (error) reject(error);
      else resolvePromise(value!);
    };
    child.once('error', onError);
    child.once('exit', onExit);
    child.on('message', onMessage);
    signal?.addEventListener('abort', onAbort, { once: true });
    if (signal?.aborted) onAbort();
  });
}

function ping(child: ChildProcess, timeoutMs: number): Promise<void> {
  const nonce = randomUUID();
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => finish(new IsolatedPluginError('worker.heartbeat_timeout')), timeoutMs);
    const onExit = () => finish(new IsolatedPluginError('worker.exited'));
    const onMessage = (message: unknown) => {
      if (message && typeof message === 'object' && (message as { type?: unknown }).type === 'pong'
        && (message as { nonce?: unknown }).nonce === nonce) finish();
    };
    const finish = (error?: Error) => {
      clearTimeout(timer);
      child.off('exit', onExit);
      child.off('message', onMessage);
      if (error) reject(error); else resolvePromise();
    };
    child.once('exit', onExit);
    child.on('message', onMessage);
    child.send({ type: 'ping', nonce }, (error) => { if (error) finish(new IsolatedPluginError('worker.send_failed', { cause: error })); });
  });
}

async function stop(child: ChildProcess, timeoutMs: number, onUnresponsive: () => void): Promise<void> {
  if (exited(child)) return;
  if (child.killed || !child.connected) return terminate(child, timeoutMs, onUnresponsive);
  await new Promise<void>((resolvePromise, reject) => {
    let finished = false;
    const finish = (error?: Error) => {
      if (finished) return;
      finished = true; clearTimeout(timer); child.off('exit', onExit);
      if (error) reject(error); else resolvePromise();
    };
    const onExit = () => finish();
    const timer = setTimeout(() => { void terminate(child, timeoutMs, onUnresponsive).then(() => finish(), (error: Error) => finish(error)); }, timeoutMs);
    child.once('exit', onExit);
    child.send({ type: 'shutdown' }, (error) => { if (error) void terminate(child, timeoutMs, onUnresponsive).then(() => finish(), (failure: Error) => finish(failure)); });
  });
}

function exited(child: ChildProcess): boolean { return child.exitCode !== null || child.signalCode !== null; }

async function terminate(child: ChildProcess, timeoutMs: number, onUnresponsive: () => void): Promise<void> {
  if (exited(child) || child.pid === undefined) return;
  await new Promise<void>((resolvePromise, reject) => {
    let finished = false;
    const finish = (error?: Error) => {
      if (finished) return;
      finished = true; clearTimeout(timer); child.off('exit', onExit);
      if (error) reject(error); else resolvePromise();
    };
    const onExit = () => finish();
    const timer = setTimeout(() => {
      finish(new IsolatedPluginError('worker.stop_timeout'));
      onUnresponsive();
    }, timeoutMs);
    child.once('exit', onExit);
    try { child.kill('SIGKILL'); } catch { onUnresponsive(); }
    if (exited(child)) finish();
  });
}
function parseRegistration(message: unknown, key: string, version: string): IsolatedPluginRegistration | undefined {
  if (!message || typeof message !== 'object' || (message as { type?: unknown }).type !== 'ready') return undefined;
  if (jsonBytes(message) > MAX_INVOCATION_BYTES) throw new IsolatedPluginError('worker.protocol_invalid');
  const value = message as Record<string, unknown>;
  if (value.protocolVersion !== 2 || value.key !== key || value.version !== version
    || !Array.isArray(value.notificationDrivers) || !Array.isArray(value.managedConnections)
    || !Array.isArray(value.contractDescriptors)
    || (value.application === undefined && value.runtime === undefined && value.notificationDrivers.length + value.managedConnections.length + value.contractDescriptors.length < 1)
    || value.notificationDrivers.length > 32 || value.managedConnections.length > 32
      || value.contractDescriptors.length > 32) {
    throw new IsolatedPluginError('worker.protocol_invalid');
  }
  if (value.contractDescriptors.some((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return true;
    const descriptor = entry as Record<string, unknown>;
    return typeof descriptor.id !== 'string' || !CONTRACT_ID.test(descriptor.id)
      || !descriptor.id.startsWith(`${key}.`) || !Number.isSafeInteger(descriptor.version)
      || (descriptor.version as number) < 1 || (descriptor.version as number) > 2_147_483_647;
  })) throw new IsolatedPluginError('worker.protocol_invalid');
  return freezeRegistrationValue<IsolatedPluginRegistration>({
    protocolVersion: 2,
    key,
    version,
    notificationDrivers: Object.freeze(value.notificationDrivers.map((entry) => Object.freeze({ ...(entry as object) }))) as IsolatedPluginRegistration['notificationDrivers'],
    managedConnections: Object.freeze(value.managedConnections.map((entry) => Object.freeze({ ...(entry as object) }))) as IsolatedPluginRegistration['managedConnections'],
    contractDescriptors: Object.freeze(value.contractDescriptors.map((entry) => Object.freeze({ ...(entry as object) }))) as IsolatedPluginRegistration['contractDescriptors'],
    ...(value.application === undefined ? {} : { application: parsePluginApplication(value.application, key) }),
    ...(value.runtime === undefined ? {} : { runtime: parsePluginRuntime(value.runtime, key) }),
  });
}

function freezeRegistrationValue<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) freezeRegistrationValue(item);
    Object.freeze(value);
  }
  return value;
}

function isFailure(message: unknown): message is { type: 'failed'; diagnosticCode: string } {
  return Boolean(message && typeof message === 'object' && (message as { type?: unknown }).type === 'failed'
    && typeof (message as { diagnosticCode?: unknown }).diagnosticCode === 'string');
}

function remoteError(value: unknown): IsolatedPluginError {
  if (!value || typeof value !== 'object') return new IsolatedPluginError('invocation.failed');
  const code = (value as { code?: unknown }).code;
  const retryable = (value as { retryable?: unknown }).retryable;
  return new IsolatedPluginError(typeof code === 'string' ? code : 'invocation.failed',
    typeof retryable === 'boolean' ? { retryable } : {});
}

function jsonBytes(value: unknown): number {
  try { return Buffer.byteLength(JSON.stringify(value), 'utf8'); } catch { return Number.POSITIVE_INFINITY; }
}

function isolatedEnvironment(key: string, version: string): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {
    NODE_NO_WARNINGS: '1',
    NODE_ENV: 'production',
    PLATFORM_PLUGIN_KEY: key,
    PLATFORM_PLUGIN_VERSION: version,
  };
  for (const name of ['SYSTEMROOT', 'WINDIR']) {
    if (process.env[name]) environment[name] = process.env[name];
  }
  return environment;
}
