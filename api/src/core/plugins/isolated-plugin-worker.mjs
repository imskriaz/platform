import { pathToFileURL } from 'node:url';

const PROTOCOL_VERSION = 2;
const MAX_CONTRIBUTIONS = 32;
const MAX_ACTIVE_INVOCATIONS = 16;
const MAX_MESSAGE_BYTES = 1024 * 1024;
const MAX_SQL_BYTES = 16 * 1024;
const MAX_SQL_PARAMETERS = 64;
const MAX_CREDENTIAL_BYTES = 44 * 1024;
const MAX_CIPHERTEXT_BYTES = 64 * 1024;
const FORBIDDEN_SQL = /\b(?:copy|set\s+role|create|alter|drop|grant|revoke|vacuum|truncate|call)\b/iu;
const ANONYMOUS_DO_SQL = /^(?:(?:\s+)|(?:--[^\r\n]*(?:\r?\n|$))|(?:\/\*[\s\S]*?\*\/))*do\b/iu;
const PLUGIN_KEY = /^[a-z][a-z0-9-]{0,63}$/u;
const CONTRIBUTION_KEY = /^[a-z][a-z0-9-]{0,63}(?:\.[a-z][a-z0-9-]{0,63})+$/u;
const VERSION = /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?$/u;
const TRANSPORT = /^[a-z][a-z0-9_]{0,31}(?:\.[a-z][a-z0-9_]{0,31})?$/u;
const CONTRACT_ID = /^[a-z][a-z0-9-]{0,63}\.[a-z][a-z0-9.-]{0,63}$/u;

const [entryPath, expectedKey, expectedVersion] = process.argv.slice(2);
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
  const allowed = new Set(['registerNotificationDrivers', 'registerManagedChannelConnections', 'registerContracts']);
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
  if (notificationDrivers.length + managedConnections.length + contractDescriptors.length === 0) fail('registration.empty');
  send({
    type: 'ready',
    protocolVersion: PROTOCOL_VERSION,
    key: expectedKey,
    version: expectedVersion,
      notificationDrivers,
      managedConnections,
      contractDescriptors,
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
      void invoke(message, notificationDriverInstances, managedConnectionInstances, contractInstances, invocations, invocationContext, runTransaction);
    }
  });
} catch (error) {
  fail(error && typeof error === 'object' && 'diagnosticCode' in error
    ? error.diagnosticCode
    : 'registration.load_failed');
}

async function invoke(message, notificationDrivers, managedConnections, contracts, invocations, invocationContext, runTransaction) {
  const id = typeof message.id === 'string' && /^[A-Za-z0-9-]{1,64}$/u.test(message.id) ? message.id : '';
  if (!id || invocations.has(id) || invocations.size >= MAX_ACTIVE_INVOCATIONS
    || !Array.isArray(message.args) || jsonBytes(message.args) > MAX_MESSAGE_BYTES
    || !Number.isSafeInteger(message.deadlineAt) || message.deadlineAt <= Date.now()
    || message.deadlineAt > Date.now() + 120_000) {
    return send({ type: 'result', id, ok: false, error: { code: 'invocation.invalid' } });
  }
  const controller = new AbortController();
  invocations.set(id, controller);
  const timeout = setTimeout(() => controller.abort(new Error('Plugin invocation deadline exceeded.')), Math.max(1, message.deadlineAt - Date.now()));
  try {
    let operation;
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
      operation = () => provider[message.method](...message.args);
    } else if (message.target === 'pluginContract' && message.method === 'invoke') {
      const contract = contracts.get(message.key);
      if (!contract || message.args.length !== 2) throw coded('invocation.unavailable');
      operation = () => contract.handle(message.args[0], Object.freeze({
        ...(message.args[1] && typeof message.args[1] === 'object' ? message.args[1] : {}),
        signal: controller.signal,
      }));
    } else {
      throw coded('invocation.unavailable');
    }
    const value = await invocationContext.run({ id }, async () => Promise.race([
      Promise.resolve().then(() => operation()),
      new Promise((_, reject) => controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true })),
    ]));
    if (jsonBytes(value) > MAX_MESSAGE_BYTES) throw coded('invocation.result_too_large');
    send({ type: 'result', id, ok: true, value });
  } catch (error) {
    send({ type: 'result', id, ok: false, error: safeError(error) });
  } finally {
    clearTimeout(timeout);
    invocations.delete(id);
  }
}

async function transactionRpc(invocationId, operation) {
  const id = `${invocationId}-tx-${Math.random().toString(36).slice(2, 12)}`;
  if (!/^[A-Za-z0-9-]{1,64}-tx-[a-z0-9]{1,16}$/u.test(id)) throw coded('transaction.invalid');
  await request({ type: 'transaction-begin', id, invocationId });
  const client = Object.freeze({
    query: async (sql, values = []) => {
      if (typeof sql !== 'string' || sql.length === 0 || Buffer.byteLength(sql, 'utf8') > MAX_SQL_BYTES
        || FORBIDDEN_SQL.test(sql) || ANONYMOUS_DO_SQL.test(sql) || sql.includes(';') || !Array.isArray(values)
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
  if (requests.size >= MAX_ACTIVE_INVOCATIONS * 4) return Promise.reject(coded('host.overloaded'));
  const requestId = `${process.pid}-${++requestCounter}`;
  return new Promise((resolvePromise, reject) => {
    requests.set(requestId, { resolve: resolvePromise, reject });
    send({ ...message, requestId });
  });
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

function coded(code) {
  const error = new Error('Plugin invocation failed.');
  error.code = code;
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
