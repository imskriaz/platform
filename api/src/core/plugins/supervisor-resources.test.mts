import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS } from './supervisor-configuration.ts';
import { isolatedPluginResourceSnapshot, IsolatedPluginError, IsolatedPluginSupervisor } from './supervisor.ts';

async function fixture(body: string) {
  const directory = await mkdtemp(join(tmpdir(), 'platform-plugin-resource-'));
  await writeFile(join(directory, 'server.mjs'), `export const registration = {
    registerNotificationDrivers(scope) { scope.register({ key:'sample.delivery', supportedTypes:['sample'],
      configurationMode:'manual', ready(){ return true; }, async send(channel,message,context) { ${body} } }); }
  };`);
  return { input: { key: 'sample', version: '1.0.0', releasePath: directory, serverEntry: 'server.mjs' as const },
    cleanup: () => rm(directory, { recursive: true, force: true }) };
}

const call = (signal?: AbortSignal, body?: string) => ({ target: 'notificationDriver' as const, key: 'sample.delivery',
  method: 'send' as const, args: [{ id: '1', type: 'sample', networkId: '42' }, { body }], deadlineAt: Date.now() + PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs,
  ...(signal ? { signal } : {}) });
const code = (expected: string) => (error: unknown) => error instanceof IsolatedPluginError
  && error.diagnosticCode === expected && error.retryable === true;
async function until(predicate: () => boolean, timeout = PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs) {
  const deadline = Date.now() + timeout;
  while (!predicate()) { assert.ok(Date.now() < deadline, 'resource condition did not settle'); await delay(10); }
}

test('coalesces concurrent starts and bounds aggregate worker, heap and invocation admission', async () => {
  const first = await fixture(`await new Promise(resolve => {
    if(context.signal.aborted) resolve(); else context.signal.addEventListener('abort',resolve,{once:true});
  }); context.signal.throwIfAborted(); return {};`);
  const second = await fixture('return {};');
  const baseline = isolatedPluginResourceSnapshot();
  const supervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS,
    maxWorkers: 1, maxStarting: 1, heapPerWorkerMiB: 32, heapBudgetMiB: 32, maxInvocations: 1, maxInvocationsPerRelease: 1 } });
  try {
    const [plugin, duplicate, duplicate2] = await Promise.all([supervisor.start(first.input), supervisor.start(first.input), supervisor.start(first.input)]);
    assert.equal(plugin, duplicate); assert.equal(plugin, duplicate2);
    assert.equal(isolatedPluginResourceSnapshot().workers, baseline.workers);
    assert.equal(isolatedPluginResourceSnapshot().reserved_heap_mib, baseline.reserved_heap_mib);
    const other = await supervisor.start(second.input);
    const controller = new AbortController();
    const pending = plugin.invoke(call(controller.signal));
    const rejected = assert.rejects(pending, code('invocation.cancelled'));
    await until(() => isolatedPluginResourceSnapshot().invocations === baseline.invocations + 1);
    assert.equal(isolatedPluginResourceSnapshot().workers, baseline.workers + 1);
    assert.equal(isolatedPluginResourceSnapshot().reserved_heap_mib, baseline.reserved_heap_mib + 32);
    await assert.rejects(plugin.invoke(call()), code('worker.overloaded'));
    await assert.rejects(other.invoke(call()), code('worker.overloaded'));
    await assert.rejects(supervisor.start({ ...second.input, version: '2.0.0' }), code('worker.overloaded'));
    controller.abort(); await rejected;
    await plugin.ping();
    await (await supervisor.start({ ...second.input, version: '2.0.0' })).ping();
    await supervisor.close();
    assert.equal(isolatedPluginResourceSnapshot().workers, baseline.workers);
    assert.equal(isolatedPluginResourceSnapshot().invocations, baseline.invocations);
    await assert.rejects(supervisor.start(first.input), code('worker.unavailable'));
  } finally { await supervisor.close(); await first.cleanup(); await second.cleanup(); }
});

test('heartbeat retires a busy worker, retains no reservation after exit, and applies bounded restart backoff', async () => {
  const item = await fixture('while(true) {}');
  const baseline = isolatedPluginResourceSnapshot();
  const supervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS,
    heartbeatIntervalMs: 50, heartbeatTimeoutMs: 100, restartBackoffMs: 150, restartBackoffMaxMs: 150 } });
  try {
    const plugin = await supervisor.start(item.input);
    await assert.rejects(plugin.invoke(call()), code('worker.exited'));
    await until(() => isolatedPluginResourceSnapshot().workers === baseline.workers);
    assert.equal(isolatedPluginResourceSnapshot().healthy, baseline.healthy);
    await assert.rejects(plugin.invoke(call()), code('worker.restart_backoff'));
    await assert.rejects(supervisor.start(item.input), code('worker.restart_backoff'));
    await delay(170);
    const replacement = await supervisor.start(item.input);
    assert.notEqual(replacement, plugin); await replacement.ping();
  } finally { await supervisor.close(); await item.cleanup(); }
});

test('uncooperative cancellation settles only after worker exit and releases admission', async () => {
  const item = await fixture('await new Promise(() => undefined);');
  const baseline = isolatedPluginResourceSnapshot();
  const supervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS, cancellationGraceMs: 20 } });
  try {
    const plugin = await supervisor.start(item.input);
    const controller = new AbortController();
    const pending = plugin.invoke(call(controller.signal));
    const rejected = assert.rejects(pending, code('invocation.cancelled'));
    controller.abort(); await rejected;
    assert.equal(isolatedPluginResourceSnapshot().workers, baseline.workers);
    assert.equal(isolatedPluginResourceSnapshot().invocations, baseline.invocations);
    await plugin.ping();
  } finally { await supervisor.close(); await item.cleanup(); }
});

test('per-release capacity above sixteen is bounded by physical startup admission and releases every listener', async () => {
  const item = await fixture(`await new Promise(resolve => {
    if(context.signal.aborted) resolve(); else context.signal.addEventListener('abort',resolve,{once:true});
  }); context.signal.throwIfAborted();`);
  const baseline = isolatedPluginResourceSnapshot();
  const supervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS,
    maxWorkers: 3, maxStarting: 3, heapPerWorkerMiB: 32, heapBudgetMiB: 96, maxInvocationsPerRelease: 18 } });
  try {
    const plugin = await supervisor.start(item.input);
    const controllers = Array.from({ length: 3 }, () => new AbortController());
    let settled = 0;
    const pending = controllers.map(controller => assert.rejects(plugin.invoke(call(controller.signal)), code('invocation.cancelled'))
      .finally(() => { settled += 1; }));
    await plugin.ping(); await delay(30);
    assert.equal(settled, 0);
    assert.equal(isolatedPluginResourceSnapshot().invocations, baseline.invocations + 3);
    await assert.rejects(plugin.invoke(call()), code('worker.overloaded'));
    controllers.forEach(controller => controller.abort());
    await Promise.all(pending);
    assert.equal(isolatedPluginResourceSnapshot().invocations, baseline.invocations);
    await plugin.ping();
  } finally { await supervisor.close(); await item.cleanup(); }
});

test('the child consumes the configured pending RPC budget and its overload remains retryable', async () => {
  const item = await fixture(`const binding={resourceId:channel.id,networkId:channel.networkId,resourceType:channel.type,key:'state.token'};
    await Promise.all([scope.credentialVault.seal(binding,'one'),scope.credentialVault.seal(binding,'two')]); return {};`);
  let release: (() => void) | undefined;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const baseline = isolatedPluginResourceSnapshot();
  const supervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS, maxPendingRequestsPerWorker: 1 },
    credentialVaultFactory: () => ({ seal: async () => { await gate; return 'opaque'; }, open: async () => 'value' }) });
  try {
    const plugin = await supervisor.start(item.input);
    let settled = false;
    const pending = assert.rejects(plugin.invoke(call()), code('host.overloaded')).finally(() => { settled = true; });
    await until(() => isolatedPluginResourceSnapshot().host_operations === baseline.host_operations + 1);
    await delay(30); assert.equal(settled, false);
    release!(); await pending;
    assert.equal(isolatedPluginResourceSnapshot().host_operations, baseline.host_operations);
    await plugin.ping();
  } finally { release?.(); await supervisor.close(); await item.cleanup(); }
});

test('a worker deadline kills uncooperative work and shutdown drains an already admitted start', async () => {
  const item = await fixture('await new Promise(() => undefined);');
  const baseline = isolatedPluginResourceSnapshot();
  const supervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS, cancellationGraceMs: 20 } });
  try {
    const starting = supervisor.start(item.input);
    const closing = supervisor.close();
    const plugin = await starting; await closing;
    await assert.rejects(plugin.invoke(call()), code('worker.unavailable'));
    assert.equal(isolatedPluginResourceSnapshot().workers, baseline.workers);
    assert.equal(isolatedPluginResourceSnapshot().starting, baseline.starting);
  } finally { await supervisor.close(); }
  const deadlineSupervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS, cancellationGraceMs: 20 } });
  try {
    const plugin = await deadlineSupervisor.start(item.input);
    await assert.rejects(plugin.invoke({ ...call(), deadlineAt: Date.now() + 100 }), code('invocation.timeout'));
    assert.equal(isolatedPluginResourceSnapshot().workers, baseline.workers);
    assert.equal(isolatedPluginResourceSnapshot().invocations, baseline.invocations);
  } finally { await deadlineSupervisor.close(); await item.cleanup(); }
});

test('rollback rejects the host transaction instead of committing and commit acknowledgement waits for durable settlement', async () => {
  const item = await fixture(`try {
    await scope.runTransaction({}, async client => { await client.query('SELECT 1',[]);
      if(message.body === 'rollback') throw new Error('rollback requested'); });
    return {providerMessageId:'committed'};
  } catch { return {providerMessageId:'rolled-back'}; }`);
  let commits = 0, rollbacks = 0, committing = false;
  let allowCommit: (() => void) | undefined;
  const gate = new Promise<void>(resolve => { allowCommit = resolve; });
  const baseline = isolatedPluginResourceSnapshot();
  const supervisor = new IsolatedPluginSupervisor({ runTransaction: async (_context, operation) => {
    try {
      const value = await operation({ query: async <Row = Record<string, unknown>,>() => ({ rows: [] as Row[], rowCount: 0 }) });
      committing = true; await gate; commits += 1; return value;
    } catch (error) { rollbacks += 1; throw error; }
  } });
  try {
    const plugin = await supervisor.start(item.input);
    assert.deepEqual(await plugin.invoke(call(undefined, 'rollback')), { providerMessageId: 'rolled-back' });
    assert.equal(commits, 0); assert.equal(rollbacks, 1);
    let settled = false;
    const pending = plugin.invoke(call(undefined, 'commit')).finally(() => { settled = true; });
    await until(() => committing); await delay(20); assert.equal(settled, false);
    assert.equal(isolatedPluginResourceSnapshot().host_operations, baseline.host_operations + 1);
    allowCommit!(); assert.deepEqual(await pending, { providerMessageId: 'committed' });
    assert.equal(commits, 1);
    await until(() => isolatedPluginResourceSnapshot().host_operations === baseline.host_operations);
  } finally { allowCommit?.(); await supervisor.close(); await item.cleanup(); }
});

test('host operation capacity stays occupied across cancellation and worker replacement until the original work settles', async () => {
  const item = await fixture(`await scope.credentialVault.seal({resourceId:channel.id,networkId:channel.networkId,resourceType:channel.type,key:'state.token'},'secret'); return {};`);
  let release: (() => void) | undefined;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const baseline = isolatedPluginResourceSnapshot();
  const supervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS,
    maxHostOperations: 1, restartBackoffMs: 10, restartBackoffMaxMs: 10, cancellationGraceMs: 20 },
    credentialVaultFactory: () => ({ seal: async () => { await gate; return 'opaque'; }, open: async () => 'value' }) });
  try {
    const plugin = await supervisor.start(item.input);
    const controller = new AbortController();
    const rejected = assert.rejects(plugin.invoke(call(controller.signal)), code('invocation.cancelled'));
    await until(() => isolatedPluginResourceSnapshot().host_operations === baseline.host_operations + 1);
    controller.abort();
    await delay(30);
    assert.equal(isolatedPluginResourceSnapshot().host_operations, baseline.host_operations + 1);
    assert.equal(isolatedPluginResourceSnapshot().invocations, baseline.invocations + 1);
    const replacement = await supervisor.start(item.input);
    assert.equal(replacement, plugin);
    await assert.rejects(replacement.invoke(call()), code('credential.limit'));
    release!(); await rejected;
    assert.equal(isolatedPluginResourceSnapshot().host_operations, baseline.host_operations);
    assert.deepEqual(await replacement.invoke(call()), {});
  } finally { release?.(); await supervisor.close(); await item.cleanup(); }
});

test('transaction queue overflow aborts pending work without a false commit and frees the retained host slot after rollback', async () => {
  const item = await fixture(`try { await scope.runTransaction({}, async client => {
    await Promise.all([client.query('SELECT 1',[]),client.query('SELECT 2',[]),client.query('SELECT 3',[])]);
  }); return {providerMessageId:'wrong-commit'}; } catch(error) { return {providerMessageId:error.code}; }`);
  let release: (() => void) | undefined;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let rollbacks = 0, commits = 0, started = false;
  const baseline = isolatedPluginResourceSnapshot();
  const supervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS, maxTransactionCommands: 1 },
    runTransaction: async (_context, operation) => {
      try { const value = await operation({ query: async <Row = Record<string, unknown>,>() => {
        started = true; await gate; return { rows: [] as Row[], rowCount: 0 };
      } }); commits += 1; return value; } catch(error) { rollbacks += 1; throw error; }
    } });
  try {
    const plugin = await supervisor.start(item.input);
    const pending = plugin.invoke(call());
    await until(() => started);
    await delay(30); release!();
    assert.deepEqual(await pending, { providerMessageId: 'transaction.queue_full' });
    await until(() => isolatedPluginResourceSnapshot().host_operations === baseline.host_operations);
    assert.equal(commits, 0); assert.equal(rollbacks, 1);
  } finally { release?.(); await supervisor.close(); await item.cleanup(); }
});

test('release facade capacity bounds idle metadata and retirement and close return every reservation', async () => {
  const item = await fixture('return {};'); const baseline = isolatedPluginResourceSnapshot();
  const supervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS, maxReleases: 2 } });
  try {
    const first = await supervisor.start(item.input);
    const second = await supervisor.start({ ...item.input, version: '2.0.0' });
    assert.equal(isolatedPluginResourceSnapshot().release_facades, baseline.release_facades + 2);
    assert.equal(isolatedPluginResourceSnapshot().workers, baseline.workers);
    assert.equal(isolatedPluginResourceSnapshot().starting, baseline.starting);
    assert.equal(await supervisor.start(item.input), first);
    await assert.rejects(supervisor.start({ ...item.input, version: '3.0.0' }), code('worker.overloaded'));
    assert.equal(isolatedPluginResourceSnapshot().release_facades, baseline.release_facades + 2);
    await supervisor.retain([second]);
    await assert.rejects(first.ping(), code('worker.unavailable'));
    assert.equal(isolatedPluginResourceSnapshot().release_facades, baseline.release_facades + 1);
    const third = await supervisor.start({ ...item.input, version: '3.0.0' }); await third.ping();
    await second.stop();
    assert.equal(isolatedPluginResourceSnapshot().release_facades, baseline.release_facades + 1);
    const replacement = await supervisor.start({ ...item.input, version: '2.0.0' });
    assert.notEqual(replacement, second);
    assert.equal(isolatedPluginResourceSnapshot().release_facades, baseline.release_facades + 2);
    await supervisor.close();
    assert.equal(isolatedPluginResourceSnapshot().release_facades, baseline.release_facades);
    assert.equal(isolatedPluginResourceSnapshot().workers, baseline.workers);
  } finally { await supervisor.close(); await item.cleanup(); }
});

test('failed metadata validation does not consume the last release facade slot', async () => {
  const item = await fixture('return {};'); const baseline = isolatedPluginResourceSnapshot();
  const supervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS, maxReleases: 1 } });
  try {
    await writeFile(join(item.input.releasePath, 'server.mjs'), 'export const registration = {};');
    await assert.rejects(supervisor.start(item.input), (error: unknown) => error instanceof IsolatedPluginError
      && error.diagnosticCode === 'registration.surface_invalid');
    assert.equal(isolatedPluginResourceSnapshot().release_facades, baseline.release_facades);
    await writeFile(join(item.input.releasePath, 'server.mjs'), `export const registration={registerContracts(scope){
      scope.register({id:'sample.lookup',version:1,handle(){return {};}});}};`);
    const plugin = await supervisor.start({ ...item.input, version: '2.0.0' }); await plugin.ping();
    assert.equal(isolatedPluginResourceSnapshot().release_facades, baseline.release_facades + 1);
  } finally { await supervisor.close(); await item.cleanup(); }
  assert.equal(isolatedPluginResourceSnapshot().release_facades, baseline.release_facades);
});
