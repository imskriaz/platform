import { fork, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { validExtensionKey, validExtensionVersion } from '@platform/extensions';
import type {
  NotificationTransactionContext,
  NotificationTransactionRunner,
  PluginContractDescriptor,
  PluginCredentialBinding,
  PluginCredentialVault,
} from '@platform/notification-contracts';
import { withTransaction } from '../../database/pool.ts';
import {
  HostPluginCredentialVault,
  MAXIMUM_PLUGIN_CIPHERTEXT_BYTES,
  MAXIMUM_PLUGIN_CREDENTIAL_BYTES,
} from '../extensions/plugin-credential-vault.ts';

const WORKER_PATH = fileURLToPath(new URL('./isolated-plugin-worker.mjs', import.meta.url));
const DEFAULT_STARTUP_TIMEOUT_MS = 5_000;
const DEFAULT_HEARTBEAT_TIMEOUT_MS = 2_000;
const DEFAULT_SHUTDOWN_TIMEOUT_MS = 2_000;
const MAX_STDERR_BYTES = 8_192;
const MAX_ACTIVE_INVOCATIONS = 16;
const MAX_INVOCATION_BYTES = 1024 * 1024;
const MAX_SQL_BYTES = 16 * 1024;
const MAX_SQL_PARAMETERS = 64;
const MAX_SQL_ROWS = 10_000;
const FORBIDDEN_SQL = /\b(?:copy|set\s+role|create|alter|drop|grant|revoke|vacuum|truncate|call)\b/iu;
const ANONYMOUS_DO_SQL = /^(?:(?:\s+)|(?:--[^\r\n]*(?:\r?\n|$))|(?:\/\*[\s\S]*?\*\/))*do\b/iu;
const CONTRACT_ID = /^[a-z][a-z0-9-]{0,63}\.[a-z][a-z0-9.-]{0,63}$/u;
const ALLOWED_PLUGIN_RELATIONS = Object.freeze([
  // WhatsApp and other notification drivers persist only through these
  // published channel capabilities; notification payload tables stay private.
  'channels', 'channel_meta', 'network_ancestor_chain',
]);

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
}>;

export type IsolatedPluginProcess = Readonly<{
  registration: IsolatedPluginRegistration;
  ping(): Promise<void>;
  invoke(input: Readonly<{
    target: 'notificationDriver' | 'managedConnection' | 'pluginContract';
    key: string;
    method: 'send' | 'status' | 'start' | 'disconnect' | 'invoke';
    args: readonly unknown[];
    deadlineAt: number;
    signal?: AbortSignal;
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

  constructor(options: Readonly<{
    startupTimeoutMs?: number;
    heartbeatTimeoutMs?: number;
    shutdownTimeoutMs?: number;
    runTransaction?: NotificationTransactionRunner;
    credentialVaultFactory?: (pluginKey: string) => PluginCredentialVault;
  }> = {}) {
    this.#startupTimeoutMs = timeout(options.startupTimeoutMs, DEFAULT_STARTUP_TIMEOUT_MS, 'startupTimeoutMs');
    this.#heartbeatTimeoutMs = timeout(options.heartbeatTimeoutMs, DEFAULT_HEARTBEAT_TIMEOUT_MS, 'heartbeatTimeoutMs');
    this.#shutdownTimeoutMs = timeout(options.shutdownTimeoutMs, DEFAULT_SHUTDOWN_TIMEOUT_MS, 'shutdownTimeoutMs');
    this.#runTransaction = options.runTransaction ?? ((context, operation) => withTransaction(context, (client) => operation(client)));
    this.#credentialVaultFactory = options.credentialVaultFactory ?? ((pluginKey) => new HostPluginCredentialVault(pluginKey));
  }

  async retain(processes: readonly IsolatedPluginProcess[]): Promise<void> {
    const retained = new Set(processes);
    for (const process of [...this.#processes.values()]) {
      if (!retained.has(process)) await process.stop().catch(() => undefined);
    }
  }

  async start(input: Readonly<{ key: string; version: string; releasePath: string; serverEntry: 'server.mjs' }>): Promise<IsolatedPluginProcess> {
    if (!validExtensionKey(input.key) || !validExtensionVersion(input.version)) {
      throw new IsolatedPluginError('worker.input_invalid');
    }
    const releasePath = await realpath(resolve(input.releasePath));
    const entryPath = await realpath(resolve(releasePath, input.serverEntry));
    if (dirname(entryPath) !== releasePath) throw new IsolatedPluginError('worker.entry_invalid');
    const processKey = `${input.key}\u0000${input.version}\u0000${entryPath}`;
    const existing = this.#processes.get(processKey);
    if (existing) {
      try {
        await existing.ping();
        return existing;
      } catch {
        await existing.stop().catch(() => undefined);
        this.#processes.delete(processKey);
      }
    }
    const credentialVault = this.#credentialVaultFactory(input.key);
    const child = fork(WORKER_PATH, [entryPath, input.key, input.version], {
      env: isolatedEnvironment(input.key, input.version),
      execArgv: [
        '--permission',
        '--max-old-space-size=128',
        `--allow-fs-read=${WORKER_PATH}`,
        `--allow-fs-read=${entryPath}`,
      ],
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    });
    let stderr = '';
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (chunk: string) => {
      if (stderr.length < MAX_STDERR_BYTES) stderr = `${stderr}${chunk}`.slice(0, MAX_STDERR_BYTES);
    });
    let registration: IsolatedPluginRegistration;
    const transactions = new Map<string, TransactionSession>();
    const invocationContexts = new Map<string, InvocationContext>();
    let activeCredentialRequests = 0;
    try {
      registration = await waitForReady(child, input.key, input.version, this.#startupTimeoutMs);
    } catch (error) {
      child.kill();
      throw error instanceof IsolatedPluginError
        ? error
        : new IsolatedPluginError('worker.start_failed', { cause: error, stderrPresent: stderr.length > 0 });
    }
    let stopped = false;
    let activeInvocations = 0;
    const runTransaction = this.#runTransaction;
    child.on('message', onHostRequest);
    child.once('exit', () => {
      for (const session of transactions.values()) {
        session.receive({ type: 'transaction-rollback', requestId: '' });
      }
      transactions.clear();
      invocationContexts.clear();
    });
    const process: IsolatedPluginProcess = Object.freeze({
      registration,
      ping: async () => {
        if (stopped || child.exitCode !== null || child.killed) throw new IsolatedPluginError('worker.unavailable');
        try {
          await ping(child, this.#heartbeatTimeoutMs);
        } catch (error) {
          child.kill();
          throw error;
        }
      },
      invoke: async (input) => {
        if (stopped || child.exitCode !== null || child.killed) throw new IsolatedPluginError('worker.unavailable');
        if (activeInvocations >= MAX_ACTIVE_INVOCATIONS) throw new IsolatedPluginError('worker.overloaded');
        activeInvocations += 1;
        try {
          return await invoke(child, input, invocationContexts);
        } finally {
          activeInvocations -= 1;
        }
      },
      stop: async () => {
        if (stopped) return;
        stopped = true;
        await stop(child, this.#shutdownTimeoutMs);
        this.#processes.delete(processKey);
      },
    });
    this.#processes.set(processKey, process);
    return process;

    function onHostRequest(message: unknown): void {
      if (!message || typeof message !== 'object' || typeof (message as { type?: unknown }).type !== 'string') return;
      const value = message as Record<string, unknown>;
      const type = value.type;
      if (type === 'transaction-begin') {
        if (!validRequestId(value.id) || typeof value.invocationId !== 'string'
          || !validRequestId(value.requestId)) return;
        const context = invocationContexts.get(value.invocationId);
        if (!context) return sendTransactionError(child, value.requestId, 'transaction.invocation_invalid');
        const id = value.id;
        if (transactions.has(id) || transactions.size >= 8) return sendTransactionError(child, value.requestId, 'transaction.limit');
        const session = createTransactionSession(child, id, value.requestId, context, runTransaction, () => transactions.delete(id));
        transactions.set(id, session);
        session.start().catch(() => undefined);
      } else if (type === 'credential-seal' || type === 'credential-open') {
        if (!validRequestId(value.requestId) || typeof value.invocationId !== 'string'
          || !invocationContexts.has(value.invocationId)) {
          return sendTransactionError(child, value.requestId, 'credential.invocation_invalid');
        }
        if (activeCredentialRequests >= MAX_ACTIVE_INVOCATIONS * 2) {
          return sendTransactionError(child, value.requestId, 'credential.limit');
        }
        const maximum = type === 'credential-seal'
          ? MAXIMUM_PLUGIN_CREDENTIAL_BYTES
          : MAXIMUM_PLUGIN_CIPHERTEXT_BYTES;
        if (typeof value.value !== 'string' || Buffer.byteLength(value.value, 'utf8') < 1
          || Buffer.byteLength(value.value, 'utf8') > maximum) {
          return sendTransactionError(child, value.requestId, 'credential.value_invalid');
        }
        const operation = type === 'credential-seal' ? credentialVault.seal.bind(credentialVault) : credentialVault.open.bind(credentialVault);
        activeCredentialRequests += 1;
        void operation(value.binding as PluginCredentialBinding, value.value).then(
          (result) => sendTransactionResult(child, value.requestId, true, result),
          () => sendTransactionError(child, value.requestId, 'credential.failed'),
        ).finally(() => { activeCredentialRequests -= 1; });
      } else {
        const session = typeof value.id === 'string' ? transactions.get(value.id) : undefined;
        if (session) session.receive(value);
      }
    }
  }
}

type TransactionCommand = Readonly<Record<string, unknown>>;
type InvocationContext = Readonly<{
  context: NotificationTransactionContext;
  allowedRelations: readonly string[];
}>;
type TransactionSession = Readonly<{
  start(): Promise<void>;
  receive(message: TransactionCommand): void;
}>;

function createTransactionSession(
  child: ChildProcess,
  id: string,
  beginRequestId: unknown,
  invocation: InvocationContext,
  runTransaction: NotificationTransactionRunner,
  onDone: () => void,
): TransactionSession {
  const queue: TransactionCommand[] = [];
  let wake: (() => void) | undefined;
  let finished = false;
  const next = async (): Promise<TransactionCommand> => {
    if (queue.length > 0) return queue.shift()!;
    await new Promise<void>((resolvePromise) => { wake = resolvePromise; });
    wake = undefined;
    return queue.shift()!;
  };
  return {
    receive(message) {
      if (finished || typeof message.type !== 'string') return;
      queue.push(message);
      wake?.();
    },
    async start() {
      const safeContext = transactionContext(invocation.context);
      if (!safeContext) {
        sendTransactionError(child, undefined, 'transaction.context_invalid');
        finished = true;
        onDone();
        return;
      }
      try {
        await runTransaction(safeContext, async (client) => {
          sendTransactionResult(child, beginRequestId, true, undefined);
          while (true) {
            const command = await next();
            if (command.type === 'transaction-query') {
              if (typeof command.requestId !== 'string' || typeof command.sql !== 'string'
                || !Array.isArray(command.values) || command.sql.length === 0
                || Buffer.byteLength(command.sql, 'utf8') > MAX_SQL_BYTES
                || FORBIDDEN_SQL.test(command.sql) || ANONYMOUS_DO_SQL.test(command.sql) || command.sql.includes(';')
                || command.values.length > MAX_SQL_PARAMETERS || jsonBytes(command.values) > MAX_INVOCATION_BYTES
                || !relationsAllowed(command.sql, invocation.allowedRelations)) {
                sendTransactionError(child, command.requestId, 'transaction.query_invalid');
                continue;
              }
              try {
                const result = await client.query(command.sql, command.values);
                if (!Array.isArray(result.rows) || result.rows.length > MAX_SQL_ROWS || jsonBytes(result.rows) > MAX_INVOCATION_BYTES) {
                  sendTransactionError(child, command.requestId, 'transaction.result_too_large');
                } else {
                  sendTransactionResult(child, command.requestId, true, result);
                }
              } catch {
                sendTransactionError(child, command.requestId, 'transaction.query_failed');
              }
              continue;
            }
            if (command.type === 'transaction-commit' || command.type === 'transaction-rollback') {
              sendTransactionResult(child, command.requestId, true, undefined);
              return;
            }
          }
        });
      } catch {
        for (const command of queue) sendTransactionError(child, command.requestId, 'transaction.failed');
      } finally {
        finished = true;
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

/** Check SQL relation references before passing a worker query to the host.
 *
 * PostgreSQL RLS remains authoritative, but this capability boundary prevents
 * a Marketplace worker from probing another extension's private tables even
 * when a permissive policy is accidentally introduced. CTE names and table
 * functions are not relations and are excluded from the check.
 */
function relationsAllowed(sql: string, allowed: readonly string[]): boolean {
  const text = sql
    .replace(/--[^\r\n]*/gu, ' ')
    .replace(/\/\*[\s\S]*?\*\//gu, ' ')
    .replace(/'(?:''|[^'])*'/gu, "''")
    // PostgreSQL upsert syntax contains UPDATE without naming a second
    // relation. Do not mistake `DO UPDATE SET` for `UPDATE <table>`.
    .replace(/\bdo\s+update\s+set\b/giu, 'do conflict_update set');
  const ctes = new Set<string>();
  for (const match of text.matchAll(/\b(?:with|,)\s*([a-z_][a-z0-9_]*)\s+as\s*\(/giu)) {
    ctes.add(match[1]!.toLowerCase());
  }
  const permitted = new Set(allowed.map((relation) => relation.toLowerCase()));
  for (const match of text.matchAll(/\b(?:from|join|update|into|using|table)\s+(?:(?:only)\s+)?((?:[a-z_][a-z0-9_]*|"[^"]+")(?:\s*\.\s*(?:[a-z_][a-z0-9_]*|"[^"]+"))?)/giu)) {
    const raw = match[1].replaceAll('"', '').replace(/\s+/gu, '');
    const relation = raw.includes('.') ? raw.slice(raw.lastIndexOf('.') + 1) : raw;
    const after = text.slice((match.index ?? 0) + match[0].length);
    if (/^\s*\(/u.test(after) || ctes.has(relation.toLowerCase())) continue;
    if (!permitted.has(relation.toLowerCase())) return false;
  }
  return true;
}

function sendTransactionResult(child: ChildProcess, requestId: unknown, ok: boolean, value: unknown): void {
  if (typeof requestId !== 'string' && requestId !== undefined) return;
  child.send({ requestId: requestId ?? '', ok, value }, () => undefined);
}

function sendTransactionError(child: ChildProcess, requestId: unknown, code: string): void {
  if (typeof requestId !== 'string' && requestId !== undefined) return;
  child.send({ requestId: requestId ?? '', ok: false, error: { code } }, () => undefined);
}

function validRequestId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9-]{1,96}$/u.test(value);
}

function invoke(
  child: ChildProcess,
  input: Parameters<IsolatedPluginProcess['invoke']>[0],
  invocationContexts: Map<string, InvocationContext>,
): Promise<unknown> {
  if (!['notificationDriver', 'managedConnection', 'pluginContract'].includes(input.target)
    || !['send', 'status', 'start', 'disconnect', 'invoke'].includes(input.method)
    || !/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)+$/u.test(input.key)
    || !Array.isArray(input.args) || jsonBytes(input.args) > MAX_INVOCATION_BYTES
    || !Number.isSafeInteger(input.deadlineAt) || input.deadlineAt <= Date.now()
    || input.deadlineAt > Date.now() + 120_000 || input.signal?.aborted) {
    return Promise.reject(new IsolatedPluginError('invocation.invalid'));
  }
  const id = randomUUID();
  invocationContexts.set(id, Object.freeze({
    context: invocationTransactionContext(input),
    allowedRelations: ALLOWED_PLUGIN_RELATIONS,
  }));
  return new Promise((resolvePromise, reject) => {
    let cancelTimer: ReturnType<typeof setTimeout> | undefined;
    let finished = false;
    const deadline = setTimeout(() => cancel(new IsolatedPluginError('invocation.timeout')), Math.max(1, input.deadlineAt - Date.now()));
    const onExit = () => finish(new IsolatedPluginError('worker.exited'));
    const onAbort = () => cancel(new IsolatedPluginError('invocation.cancelled'));
    const onMessage = (message: unknown) => {
      if (!message || typeof message !== 'object' || (message as { type?: unknown }).type !== 'result'
        || (message as { id?: unknown }).id !== id) return;
      const result = message as { ok?: unknown; value?: unknown; error?: unknown };
      if (result.ok === true && jsonBytes(result.value) <= MAX_INVOCATION_BYTES) finish(undefined, result.value);
      else finish(remoteError(result.error));
    };
    const cancel = (error: Error) => {
      if (finished) return;
      child.send({ type: 'cancel', id }, () => undefined);
      cancelTimer = setTimeout(() => { child.kill(); finish(error); }, 250);
    };
    const finish = (error?: Error, value?: unknown) => {
      if (finished) return;
      finished = true;
      clearTimeout(deadline);
      if (cancelTimer !== undefined) clearTimeout(cancelTimer);
      child.off('exit', onExit);
      child.off('message', onMessage);
      input.signal?.removeEventListener('abort', onAbort);
      invocationContexts.delete(id);
      if (error) reject(error); else resolvePromise(value);
    };
    child.once('exit', onExit);
    child.on('message', onMessage);
    input.signal?.addEventListener('abort', onAbort, { once: true });
    child.send({
      type: 'invoke', id, target: input.target, key: input.key, method: input.method,
      args: input.args, deadlineAt: input.deadlineAt,
    }, (error) => {
      if (error) finish(new IsolatedPluginError('worker.send_failed', { cause: error }));
    });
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
  constructor(diagnosticCode: string, options: ErrorOptions & { stderrPresent?: boolean } = {}) {
    super('The isolated Plugin process is unavailable.', options);
    this.name = 'IsolatedPluginError';
    this.diagnosticCode = /^[a-z][a-z0-9_.-]{0,99}$/u.test(diagnosticCode) ? diagnosticCode : 'worker.failed';
    this.stderrPresent = options.stderrPresent ?? false;
  }
}

function waitForReady(child: ChildProcess, key: string, version: string, timeoutMs: number): Promise<IsolatedPluginRegistration> {
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => finish(new IsolatedPluginError('worker.start_timeout')), timeoutMs);
    const onError = (error: Error) => finish(new IsolatedPluginError('worker.start_failed', { cause: error }));
    const onExit = () => finish(new IsolatedPluginError('worker.exited'));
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
      if (error) reject(error);
      else resolvePromise(value!);
    };
    child.once('error', onError);
    child.once('exit', onExit);
    child.on('message', onMessage);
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

async function stop(child: ChildProcess, timeoutMs: number): Promise<void> {
  if (child.exitCode !== null || child.killed) return;
  await new Promise<void>((resolvePromise) => {
    const finish = () => { clearTimeout(timer); child.off('exit', finish); resolvePromise(); };
    const timer = setTimeout(() => { child.kill(); finish(); }, timeoutMs);
    child.once('exit', finish);
    child.send({ type: 'shutdown' }, () => undefined);
  });
}

function parseRegistration(message: unknown, key: string, version: string): IsolatedPluginRegistration | undefined {
  if (!message || typeof message !== 'object' || (message as { type?: unknown }).type !== 'ready') return undefined;
  const value = message as Record<string, unknown>;
  if (value.protocolVersion !== 2 || value.key !== key || value.version !== version
    || !Array.isArray(value.notificationDrivers) || !Array.isArray(value.managedConnections)
    || !Array.isArray(value.contractDescriptors)
    || value.notificationDrivers.length + value.managedConnections.length + value.contractDescriptors.length < 1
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
  return Object.freeze({
    protocolVersion: 2,
    key,
    version,
    notificationDrivers: Object.freeze(value.notificationDrivers.map((entry) => Object.freeze({ ...(entry as object) }))) as IsolatedPluginRegistration['notificationDrivers'],
    managedConnections: Object.freeze(value.managedConnections.map((entry) => Object.freeze({ ...(entry as object) }))) as IsolatedPluginRegistration['managedConnections'],
    contractDescriptors: Object.freeze(value.contractDescriptors.map((entry) => Object.freeze({ ...(entry as object) }))) as IsolatedPluginRegistration['contractDescriptors'],
  });
}

function isFailure(message: unknown): message is { type: 'failed'; diagnosticCode: string } {
  return Boolean(message && typeof message === 'object' && (message as { type?: unknown }).type === 'failed'
    && typeof (message as { diagnosticCode?: unknown }).diagnosticCode === 'string');
}

function remoteError(value: unknown): IsolatedPluginError {
  if (!value || typeof value !== 'object') return new IsolatedPluginError('invocation.failed');
  const code = (value as { code?: unknown }).code;
  const error = new IsolatedPluginError(typeof code === 'string' ? code : 'invocation.failed');
  if ((value as { retryable?: unknown }).retryable === true) Object.defineProperty(error, 'retryable', { value: true });
  return error;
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

function timeout(value: number | undefined, fallback: number, label: string): number {
  const result = value ?? fallback;
  if (!Number.isSafeInteger(result) || result < 10 || result > 60_000) {
    throw new RangeError(`${label} must be a safe integer between 10 and 60000`);
  }
  return result;
}
