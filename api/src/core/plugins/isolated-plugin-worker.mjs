import { pathToFileURL } from 'node:url';
import { isAllowedPluginSql, PLUGIN_SQL_RELATIONS } from './plugin-sql-policy.mjs';
import { validPluginCommandIdentity } from '../../../../core/extensions/src/plugin-command-identity.mjs';
import { runManagedStart } from './managed-start-lifetime.mjs';

process.once('disconnect', () => process.exit(1));

const PROTOCOL_VERSION = 2;
const MAX_CONTRIBUTIONS = 32;
const MAX_MESSAGE_BYTES = 1024 * 1024;
const MAX_SQL_PARAMETERS = 64;
const MAX_CREDENTIAL_BYTES = 44 * 1024;
const MAX_CIPHERTEXT_BYTES = 64 * 1024;
const PLUGIN_KEY = /^[a-z][a-z0-9-]{0,63}$/u;
const CONTRIBUTION_KEY = /^[a-z][a-z0-9-]{0,63}(?:\.[a-z][a-z0-9-]{0,63})+$/u;
const VERSION = /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?$/u;
const TRANSPORT = /^[a-z][a-z0-9_]{0,31}(?:\.[a-z][a-z0-9_]{0,31})?$/u;
const CONTRACT_ID = /^[a-z][a-z0-9-]{0,63}\.[a-z][a-z0-9.-]{0,63}$/u;

const [entryPath, expectedKey, expectedVersion, resourceArgument] = process.argv.slice(2);
let workerResources;
try {
  workerResources = JSON.parse(resourceArgument);
  if (!workerResources || typeof workerResources !== 'object' || Array.isArray(workerResources)
    || Object.keys(workerResources).length !== 3
    || !Number.isSafeInteger(workerResources.maxInvocations) || workerResources.maxInvocations < 1
    || !Number.isSafeInteger(workerResources.maxPendingRequests) || workerResources.maxPendingRequests < 1
    || !Number.isSafeInteger(workerResources.maxHostServices) || workerResources.maxHostServices < 1
    || workerResources.maxHostServices > MAX_CONTRIBUTIONS) fail('worker.input_invalid');
  workerResources = Object.freeze(workerResources);
} catch { fail('worker.input_invalid'); }
if (!entryPath || !PLUGIN_KEY.test(expectedKey ?? '') || !VERSION.test(expectedVersion ?? '')) {
  fail('worker.input_invalid');
}

try {
  const namespace = await import(pathToFileURL(entryPath).href);
  if (Object.keys(namespace).length !== 1 || !Object.hasOwn(namespace, 'registration')) {
    fail('registration.export_invalid');
  }
  const registration = namespace.registration;
  if (!registration || typeof registration !== 'object' || Array.isArray(registration)) {
    fail('registration.invalid');
  }
  const allowed = new Set(['registerNotificationDrivers', 'registerManagedChannelConnections', 'registerContracts', 'registerApplication', 'registerRuntime']);
  const names = Object.keys(registration);
  if (names.length === 0 || names.some((name) => !allowed.has(name) || typeof registration[name] !== 'function')) {
    fail('registration.surface_invalid');
  }
  const notificationDrivers = [];
  const managedConnections = [];
  const contractDescriptors = [];
  const contractInstances = new Map();
  const notificationDriverInstances = new Map();
  const managedConnectionInstances = new Map();
  const applicationOperations = new Map();
  const applicationHooks = new Map();
  let application;
  let runtime;
  const taskHandlers = new Map();
  const hostHookHandlers = new Map();
  const invocationContext = new (await import('node:async_hooks')).AsyncLocalStorage();
  const runTransaction = (context, operation) => {
    const invocation = invocationContext.getStore();
    if (!invocation || !context || typeof operation !== 'function') throw coded('transaction.unavailable');
    return transactionRpc(invocation.id, operation);
  };
  const credentialVault = Object.freeze({
    seal: (binding, plaintext) => {
      const invocation = invocationContext.getStore();
      if (!invocation) throw coded('credential.unavailable');
      return credentialRpc('credential-seal', invocation.id, binding, plaintext);
    },
    open: (binding, ciphertext) => {
      const invocation = invocationContext.getStore();
      if (!invocation) throw coded('credential.unavailable');
      return credentialRpc('credential-open', invocation.id, binding, ciphertext);
    },
  });
  if (typeof registration.registerNotificationDrivers === 'function') {
    registration.registerNotificationDrivers(Object.freeze({
      runTransaction,
      credentialVault,
      register(driver) {
        if (notificationDrivers.length >= MAX_CONTRIBUTIONS) fail('registration.limit_exceeded');
        const descriptor = notificationDescriptor(driver);
        if (notificationDriverInstances.has(descriptor.key)) fail('registration.duplicate');
        notificationDriverInstances.set(descriptor.key, driver);
        notificationDrivers.push(descriptor);
      },
    }));
  }
  if (typeof registration.registerManagedChannelConnections === 'function') {
    registration.registerManagedChannelConnections(Object.freeze({
      runTransaction,
      credentialVault,
      register(provider) {
        if (managedConnections.length >= MAX_CONTRIBUTIONS) fail('registration.limit_exceeded');
        const descriptor = connectionDescriptor(provider);
        if (managedConnectionInstances.has(descriptor.providerKey)) fail('registration.duplicate');
        managedConnectionInstances.set(descriptor.providerKey, provider);
        managedConnections.push(descriptor);
      },
    }));
  }
  if (typeof registration.registerContracts === 'function') {
    registration.registerContracts(Object.freeze({
      register(contract) {
        if (contractDescriptors.length >= MAX_CONTRIBUTIONS) fail('registration.limit_exceeded');
        const descriptor = contractDescriptor(contract, expectedKey);
        if (contractDescriptors.some((entry) => entry.id === descriptor.id)) fail('registration.duplicate');
        if (typeof contract.handle !== 'function') fail('registration.contract_invalid');
        contractDescriptors.push(descriptor);
        contractInstances.set(descriptor.id, contract);
      },
    }));
  }
  if (typeof registration.registerApplication === 'function') {
    registration.registerApplication(Object.freeze({
      register(descriptor, handlers) {
        if (application || !descriptor || descriptor.sdkVersion !== 1 || !Array.isArray(descriptor.operations)
          || descriptor.operations.length < 1 || descriptor.operations.length > 16 || !Array.isArray(descriptor.hooks)
          || descriptor.hooks.length > 32 || !handlers || typeof handlers !== 'object') fail('registration.application_invalid');
        application = descriptor;
        for (const operation of descriptor.operations) {
          if (typeof operation.key !== 'string' || !operation.key.startsWith(`${expectedKey}.`)
            || applicationOperations.has(operation.key) || typeof handlers.operations?.[operation.key] !== 'function') fail('registration.application_invalid');
          applicationOperations.set(operation.key, handlers.operations[operation.key]);
        }
        for (const hook of descriptor.hooks) {
          if (typeof hook.key !== 'string' || !hook.key.startsWith(`${expectedKey}.`) || applicationHooks.has(hook.key)
            || !['action', 'filter'].includes(hook.kind) || typeof handlers.hooks?.[hook.key] !== 'function') fail('registration.application_invalid');
          applicationHooks.set(hook.key, { ...hook, handle: handlers.hooks[hook.key] });
        }
        if (Object.keys(handlers.operations).length !== applicationOperations.size
          || Object.keys(handlers.hooks ?? {}).length !== applicationHooks.size) fail('registration.application_invalid');
      },
    }));
  }
  if (typeof registration.registerRuntime === 'function') {
    registration.registerRuntime(Object.freeze({ register(descriptor, handlers) {
      if (runtime || !descriptor || descriptor.sdkVersion !== 1 || !Array.isArray(descriptor.tasks) || descriptor.tasks.length > 16
        || !Array.isArray(descriptor.services) || descriptor.services.length > workerResources.maxHostServices || !handlers || typeof handlers !== 'object') fail('registration.runtime_invalid');
      runtime = descriptor;
      for (const task of descriptor.tasks) {
        if (typeof task.key !== 'string' || !task.key.startsWith(`${expectedKey}.`) || taskHandlers.has(task.key)
          || typeof handlers.tasks?.[task.key] !== 'function') fail('registration.runtime_invalid');
        taskHandlers.set(task.key, handlers.tasks[task.key]);
      }
      if (!Array.isArray(descriptor.hooks) || descriptor.hooks.length > 8) fail('registration.runtime_invalid');
      for (const hook of descriptor.hooks) {
        if (typeof hook.key !== 'string' || !hook.key.startsWith(`${expectedKey}.`) || hostHookHandlers.has(hook.key)
          || typeof handlers.hooks?.[hook.key] !== 'function') fail('registration.runtime_invalid');
        hostHookHandlers.set(hook.key, { kind: hook.kind, handle: handlers.hooks[hook.key] });
      }
      if (Object.keys(handlers.tasks ?? {}).length !== taskHandlers.size || Object.keys(handlers.hooks ?? {}).length !== hostHookHandlers.size) fail('registration.runtime_invalid');
    } }));
  }
  if (!application && !runtime && notificationDrivers.length + managedConnections.length + contractDescriptors.length === 0) fail('registration.empty');
  send({
    type: 'ready',
    protocolVersion: PROTOCOL_VERSION,
    key: expectedKey,
    version: expectedVersion,
      notificationDrivers,
      managedConnections,
      contractDescriptors,
      ...(application ? { application } : {}),
      ...(runtime ? { runtime } : {}),
  });
  const invocations = new Map();
  process.on('message', (message) => {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'ping' && typeof message.nonce === 'string' && message.nonce.length <= 64) {
      send({ type: 'pong', nonce: message.nonce });
    } else if (message.type === 'shutdown') {
      for (const controller of invocations.values()) controller.abort(new Error('Plugin worker is stopping.'));
      process.exit(0);
    } else if (message.type === 'cancel' && typeof message.id === 'string') {
      invocations.get(message.id)?.abort(new Error('Plugin invocation was cancelled.'));
    } else if (message.type === 'invoke') {
      void invoke(message, notificationDriverInstances, managedConnectionInstances, contractInstances, invocations, invocationContext, runTransaction, applicationOperations, applicationHooks, taskHandlers, runtime, hostHookHandlers);
    }
  });
} catch (error) {
  fail(error && typeof error === 'object' && 'diagnosticCode' in error
    ? error.diagnosticCode
    : 'registration.load_failed');
}

async function invoke(message, notificationDrivers, managedConnections, contracts, invocations, invocationContext, runTransaction, applicationOperations, applicationHooks, taskHandlers, runtime, hostHookHandlers) {
  const id = typeof message.id === 'string' && /^[A-Za-z0-9-]{1,64}$/u.test(message.id) ? message.id : '';
  if (!id || invocations.has(id)
    || !Array.isArray(message.args) || jsonBytes(message.args) > MAX_MESSAGE_BYTES
    || !Number.isSafeInteger(message.deadlineAt) || message.deadlineAt <= Date.now()
    || message.deadlineAt > Date.now() + 120_000) {
    return send({ type: 'result', id, ok: false, error: { code: 'invocation.invalid' } });
  }
  if (invocations.size >= workerResources.maxInvocations) return send({ type: 'result', id, ok: false, error: { code: 'worker.overloaded', retryable: true } });
  const controller = new AbortController();
  invocations.set(id, controller);
  const pendingHostCalls = new Set();
  let hostFailure;
  const timeout = setTimeout(() => controller.abort(new Error('Plugin invocation deadline exceeded.')), Math.max(1, message.deadlineAt - Date.now()));
  try {
    let operation;
    const host = Object.freeze({ call(service, input) {
      if (!runtime?.services.includes(service) || controller.signal.aborted) {
        hostFailure ??= coded('host.unavailable');
        throw hostFailure;
      }
      const requestPromise = request({ type: 'host-call', invocationId: id, service, input });
      let tracked;
      tracked = requestPromise.then(
        () => { pendingHostCalls.delete(tracked); },
        (error) => { hostFailure ??= error; pendingHostCalls.delete(tracked); },
      );
      pendingHostCalls.add(tracked);
      return requestPromise;
    } });
    if (message.target === 'notificationDriver' && message.method === 'send') {
      const driver = notificationDrivers.get(message.key);
      if (!driver || message.args.length !== 2) throw coded('invocation.unavailable');
      operation = () => driver.send(message.args[0], message.args[1], Object.freeze({
        signal: controller.signal,
        deadlineAt: message.deadlineAt,
      }));
    } else if (message.target === 'managedConnection' && ['status', 'start', 'disconnect'].includes(message.method)) {
      const provider = managedConnections.get(message.key);
      if (!provider || typeof provider[message.method] !== 'function') throw coded('invocation.unavailable');
      if (message.args.length !== (message.method === 'status' ? 1 : 2)) throw coded('invocation.unavailable');
      operation = message.method === 'start'
        ? () => runManagedStart((context) => provider.start(message.args[0], message.args[1], context),
          controller.signal, message.deadlineAt, message.progress === true
            ? (value) => request({ type: 'managed-progress', invocationId: id, value }) : undefined)
        : () => provider[message.method](...message.args);
    } else if (message.target === 'pluginContract' && message.method === 'invoke') {
      const contract = contracts.get(message.key);
      if (!contract || message.args.length !== 2) throw coded('invocation.unavailable');
      operation = () => contract.handle(message.args[0], Object.freeze({
        ...(message.args[1] && typeof message.args[1] === 'object' ? message.args[1] : {}),
        signal: controller.signal,
      }));
    } else if (message.target === 'pluginOperation' && message.method === 'invoke') {
      const handler = applicationOperations.get(message.key);
      const context = message.args[1];
      if (!handler || message.args.length !== 2 || !context || context.version !== expectedVersion
        || !validPluginCommandIdentity(context.idempotencyKey)) throw coded('invocation.unavailable');
      let activeHooks = 0;
      const hook = async (kind, key, value) => {
        const definition = applicationHooks.get(key);
        if (!definition || definition.kind !== kind || activeHooks >= 8 || controller.signal.aborted) throw coded('invocation.hook_invalid');
        activeHooks += 1;
        try {
          const result = await definition.handle(value, Object.freeze({ signal: controller.signal }));
          if (kind === 'filter' && jsonBytes(result) > MAX_MESSAGE_BYTES) throw coded('invocation.result_too_large');
          return kind === 'filter' ? result : undefined;
        } finally { activeHooks -= 1; }
      };
      operation = () => handler(message.args[0], Object.freeze({
        settings: Object.freeze({ ...context.settings }), idempotencyKey: context.idempotencyKey,
        signal: controller.signal, ...(runtime ? { host } : {}),
        applyFilters: (key, value) => hook('filter', key, value),
        doAction: (key, value) => hook('action', key, value),
      }));
    } else if (message.target === 'pluginTask' && message.method === 'invoke') {
      const handler = taskHandlers.get(message.key); const context = message.args[1];
      if (!handler || message.args.length !== 2 || context?.version !== expectedVersion
        || typeof context.idempotencyKey !== 'string' || context.idempotencyKey.length < 1
        || context.idempotencyKey.length > 192) throw coded('invocation.unavailable');
      operation = () => handler(message.args[0], Object.freeze({ signal: controller.signal, idempotencyKey: context.idempotencyKey, host }));
    } else if (message.target === 'pluginHook' && message.method === 'invoke') {
      const definition = hostHookHandlers.get(message.key);
      if (!definition || message.args.length !== 2 || message.args[1]?.version !== expectedVersion) throw coded('invocation.unavailable');
      operation = async () => {
        const result = await definition.handle(message.args[0], Object.freeze({ signal: controller.signal }));
        return definition.kind === 'action' ? null : result;
      };
    } else {
      throw coded('invocation.unavailable');
    }
    // Never acknowledge cancellation while the operation is still running.
    // Cooperative handlers settle; the supervisor terminates an uncooperative
    // process after its bounded cancellation grace period.
    const value = await invocationContext.run({ id }, async () => operation());
    // A Plugin may intentionally start SDK work without awaiting it. Drain all
    // requests created by the operation before publishing its result so the
    // supervisor can account for overload, failure, and cancellation truthfully.
    while (pendingHostCalls.size) await Promise.all([...pendingHostCalls]);
    controller.signal.throwIfAborted();
    if (hostFailure) throw hostFailure;
    if (jsonBytes(value) > MAX_MESSAGE_BYTES) throw coded('invocation.result_too_large');
    send({ type: 'result', id, ok: true, value });
  } catch (error) {
    send({ type: 'result', id, ok: false, error: safeError(error) });
  } finally {
    clearTimeout(timeout);
    invocations.delete(id);
    controller.abort(coded('host.unavailable'));
    for (const [requestId, pending] of requests) {
      if (pending.invocationId !== id) continue;
      requests.delete(requestId);
      pending.reject(coded('host.unavailable'));
    }
  }
}

async function transactionRpc(invocationId, operation) {
  const id = `${invocationId}-tx-${Math.random().toString(36).slice(2, 12)}`;
  if (!/^[A-Za-z0-9-]{1,64}-tx-[a-z0-9]{1,16}$/u.test(id)) throw coded('transaction.invalid');
  await request({ type: 'transaction-begin', id, invocationId });
  const client = Object.freeze({
    query: async (sql, values = []) => {
      if (!isAllowedPluginSql(sql, PLUGIN_SQL_RELATIONS) || !Array.isArray(values)
        || values.length > MAX_SQL_PARAMETERS || jsonBytes(values) > MAX_MESSAGE_BYTES) {
        throw coded('transaction.query_invalid');
      }
      const result = await request({ type: 'transaction-query', id, sql, values });
      if (!result || typeof result !== 'object' || !Array.isArray(result.rows) || jsonBytes(result.rows) > MAX_MESSAGE_BYTES) {
        throw coded('transaction.result_invalid');
      }
      return result;
    },
  });
  try {
    const value = await operation(client);
    await request({ type: 'transaction-commit', id });
    return value;
  } catch (error) {
    await request({ type: 'transaction-rollback', id }).catch(() => undefined);
    throw error;
  }
}

async function credentialRpc(type, invocationId, binding, value) {
  const maximum = type === 'credential-seal' ? MAX_CREDENTIAL_BYTES : MAX_CIPHERTEXT_BYTES;
  if (!validCredentialBinding(binding) || typeof value !== 'string'
    || Buffer.byteLength(value, 'utf8') < 1 || Buffer.byteLength(value, 'utf8') > maximum) {
    throw coded('credential.invalid');
  }
  const result = await request({ type, invocationId, binding, value });
  if (typeof result !== 'string' || Buffer.byteLength(result, 'utf8') < 1
    || Buffer.byteLength(result, 'utf8') > MAX_CIPHERTEXT_BYTES) {
    throw coded('credential.result_invalid');
  }
  return result;
}

function validCredentialBinding(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value)
    && typeof value.resourceId === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(value.resourceId)
    && (value.networkId === undefined || (typeof value.networkId === 'string' && /^[1-9][0-9]{0,18}$/u.test(value.networkId)))
    && typeof value.resourceType === 'string' && /^[a-z][a-z0-9_-]{0,63}$/u.test(value.resourceType)
    && typeof value.key === 'string' && /^[a-z][a-z0-9._-]{0,159}$/u.test(value.key));
}

const requests = new Map();
let requestCounter = 0;
function request(message) {
  if (requests.size >= workerResources.maxPendingRequests) {
    const rejected = Promise.reject(coded('host.overloaded', true));
    void rejected.catch(() => undefined);
    return rejected;
  }
  const requestId = `${process.pid}-${++requestCounter}`;
  const pending = new Promise((resolvePromise, reject) => {
    requests.set(requestId, { resolve: resolvePromise, reject, invocationId: message.invocationId });
    send({ ...message, requestId });
  });
  // A Plugin may deliberately omit await. Observe rejection internally without
  // changing the returned promise or hiding failure from an awaiting handler.
  void pending.catch(() => undefined);
  return pending;
}

process.on('message', (message) => {
  if (!message || typeof message !== 'object' || typeof message.requestId !== 'string') return;
  const pending = requests.get(message.requestId);
  if (!pending) return;
  requests.delete(message.requestId);
  if (message.ok === false) pending.reject(Object.assign(new Error('Host request failed.'), message.error ?? {}));
  else pending.resolve(message.value);
});

function safeError(error) {
  const code = error && typeof error === 'object' && typeof error.code === 'string'
    && /^[a-z][a-z0-9_.-]{0,99}$/u.test(error.code) ? error.code : 'invocation.failed';
  return Object.freeze({
    code,
    ...(error && typeof error === 'object' && typeof error.retryable === 'boolean'
      ? { retryable: error.retryable }
      : {}),
  });
}

function coded(code, retryable) {
  const error = new Error('Plugin invocation failed.');
  error.code = code;
  if (typeof retryable === 'boolean') error.retryable = retryable;
  return error;
}

function jsonBytes(value) {
  try { return Buffer.byteLength(JSON.stringify(value), 'utf8'); } catch { return Number.POSITIVE_INFINITY; }
}

function notificationDescriptor(value) {
  if (!value || typeof value !== 'object' || !CONTRIBUTION_KEY.test(value.key ?? '')
    || !['manual', 'managed'].includes(value.configurationMode ?? 'manual')
    || typeof value.ready !== 'function' || typeof value.send !== 'function') {
    fail('registration.notification_invalid');
  }
  return Object.freeze({
    key: value.key,
    supportedTypes: transports(value.supportedTypes),
    configurationMode: value.configurationMode ?? 'manual',
  });
}

function connectionDescriptor(value) {
  if (!value || typeof value !== 'object' || !CONTRIBUTION_KEY.test(value.providerKey ?? '')
    || !CONTRIBUTION_KEY.test(value.driverKey ?? '') || typeof value.name !== 'string'
    || value.name.length < 1 || value.name.length > 100 || typeof value.community !== 'boolean'
    || typeof value.status !== 'function' || typeof value.start !== 'function' || typeof value.disconnect !== 'function') {
    fail('registration.connection_invalid');
  }
  const artifactKinds = uniqueStrings(value.artifactKinds, /^(?:qr|pairing_code)$/u, 4);
  return Object.freeze({
    providerKey: value.providerKey,
    driverKey: value.driverKey,
    name: value.name,
    supportedTypes: transports(value.supportedTypes),
    artifactKinds,
    community: value.community,
    ...(typeof value.adminNotice === 'string' && value.adminNotice.length <= 500
      ? { adminNotice: value.adminNotice }
      : {}),
  });
}

function contractDescriptor(value, owner) {
  if (!value || typeof value !== 'object' || !CONTRACT_ID.test(value.id ?? '')
    || !value.id.startsWith(`${owner}.`) || !Number.isSafeInteger(value.version)
    || value.version < 1 || value.version > 2_147_483_647) {
    fail('registration.contract_invalid');
  }
  return Object.freeze({ id: value.id, version: value.version });
}

function transports(value) {
  return uniqueStrings(value, TRANSPORT, 16);
}

function uniqueStrings(value, pattern, maximum) {
  if (!Array.isArray(value) || value.length === 0 || value.length > maximum
    || value.some((entry) => typeof entry !== 'string' || !pattern.test(entry))
    || new Set(value).size !== value.length) fail('registration.descriptor_invalid');
  return Object.freeze([...value]);
}

function send(message) {
  if (typeof process.send !== 'function') fail('worker.ipc_unavailable');
  process.send(message);
}

function fail(diagnosticCode) {
  const error = new Error('The isolated Plugin registration is invalid.');
  error.diagnosticCode = typeof diagnosticCode === 'string' ? diagnosticCode : 'registration.invalid';
  if (typeof process.send === 'function') process.send({ type: 'failed', diagnosticCode: error.diagnosticCode });
  throw error;
}
