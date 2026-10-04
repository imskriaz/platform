import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS } from './supervisor-configuration.ts';
import { isolatedPluginResourceSnapshot, IsolatedPluginError, IsolatedPluginSupervisor, type IsolatedPluginProcess } from './supervisor.ts';

const runtime = { sdkVersion: 1, messages: ['Run', 'Execute', 'Result'],
  capabilities: [{ key: 'sample.run', label: 'Run', actions: [{ key: 'execute', label: 'Execute' }] }],
  operationPermissions: [], services: ['core.clock.read'], hooks: [],
  tasks: [{ key: 'sample.run', input: [], output: [{ key: 'result', label: 'Result', kind: 'boolean' }],
    maxAttempts: 1, origins: ['requester'], capabilityKey: 'sample.run', action: 'execute' }] };

async function fixture(body: string) {
  const directory = await mkdtemp(join(tmpdir(), 'platform-plugin-settlement-'));
  await writeFile(join(directory, 'server.mjs'), `let invocationId;
    process.on('message', message => { if(message.type === 'invoke') invocationId = message.id; });
    export const registration = { registerRuntime(scope) {
      scope.register(${JSON.stringify(runtime)}, { tasks: {'sample.run': async (input, context) => { ${body} }}, hooks: {} });
    } };`);
  return { input: { key: 'sample', version: '1.0.0', releasePath: directory, serverEntry: 'server.mjs' as const },
    cleanup: () => rm(directory, { recursive: true, force: true }) };
}
const invoke = (plugin: IsolatedPluginProcess, hostCall: NonNullable<Parameters<IsolatedPluginProcess['invoke']>[0]['hostCall']>,
  options: { signal?: AbortSignal; deadlineAt?: number } = {}) => plugin.invoke({ target: 'pluginTask', key: 'sample.run',
  method: 'invoke', args: [{}, { version: '1.0.0', idempotencyKey: 'settlement-test' }],
  deadlineAt: Date.now() + PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs, hostCall, ...options });
const code = (expected: string) => (error: unknown) => error instanceof IsolatedPluginError && error.diagnosticCode === expected;
async function until(predicate: () => boolean, timeout = PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs) {
  const deadline = Date.now() + timeout;
  while (!predicate()) { assert.ok(Date.now() < deadline, 'settlement condition did not arrive'); await delay(10); }
}
function gate() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => { release = resolve; });
  return { promise, release };
}

test('success drains parallel unawaited SDK calls and releases child RPC slots for the next invocation', async () => {
  const item = await fixture(`void context.host.call('core.clock.read',{}); void context.host.call('core.clock.read',{}); return {result:true};`);
  const supervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS, maxPendingRequestsPerWorker: 2 } });
  const first = gate(), second = gate(); let calls = 0, settled = false;
  const baseline = isolatedPluginResourceSnapshot();
  try {
    const plugin = await supervisor.start(item.input);
    const pending = invoke(plugin, async () => { const index = ++calls; await (index === 1 ? first.promise : second.promise); return {}; })
      .finally(() => { settled = true; });
    await until(() => calls === 2); await plugin.ping(); assert.equal(settled, false);
    first.release(); await until(() => isolatedPluginResourceSnapshot().host_operations === baseline.host_operations + 1);
    assert.equal(settled, false); second.release();
    assert.deepEqual(await pending, { result: true });
    assert.equal(isolatedPluginResourceSnapshot().host_operations, baseline.host_operations);
    assert.deepEqual(await invoke(plugin, async () => ({})), { result: true });
  } finally { first.release(); second.release(); await supervisor.close(); await item.cleanup(); }
});

for (const failure of ['host.failed', 'host.result_invalid']) {
  test(`caught SDK ${failure} cannot become invocation success`, async () => {
    const item = await fixture(`try { await context.host.call('core.clock.read',{}); } catch {} return {result:true};`);
    const supervisor = new IsolatedPluginSupervisor();
    try {
      const plugin = await supervisor.start(item.input);
      await assert.rejects(invoke(plugin, async () => {
        if (failure === 'host.failed') throw new Error('private host failure');
        return 'x'.repeat(65 * 1024);
      }), code(failure));
      await plugin.ping();
    } finally { await supervisor.close(); await item.cleanup(); }
  });
}

test('host failure after the worker success result rejects the draining invocation', async () => {
  const item = await fixture(`void context.host.call('core.clock.read',{}); return {result:true};`);
  const supervisor = new IsolatedPluginSupervisor(); const hold = gate(); let admitted = false;
  try {
    const plugin = await supervisor.start(item.input);
    const pending = assert.rejects(invoke(plugin, async () => {
      admitted = true; await hold.promise; throw new Error('private failure after terminal result');
    }), code('host.failed'));
    await until(() => admitted); await plugin.ping(); hold.release(); await pending; await plugin.ping();
  } finally { hold.release(); await supervisor.close(); await item.cleanup(); }
});

test('terminal result seals admission and duplicate terminal IPC cannot replace the first result', async () => {
  const item = await fixture(`void context.host.call('core.clock.read',{});
    process.send({type:'result',id:invocationId,ok:true,value:{result:true}});
    process.send({type:'host-call',invocationId,requestId:'late-call',service:'core.clock.read',input:{}});
    return {result:false};`);
  const supervisor = new IsolatedPluginSupervisor(); const hold = gate(); let calls = 0;
  try {
    const plugin = await supervisor.start(item.input);
    const pending = invoke(plugin, async () => { calls += 1; await hold.promise; return {}; });
    await until(() => calls === 1); await plugin.ping(); assert.equal(calls, 1);
    hold.release(); assert.deepEqual(await pending, { result: true }); await plugin.ping();
  } finally { hold.release(); await supervisor.close(); await item.cleanup(); }
});

test('duplicate host request IDs do not perform the effect twice and taint success', async () => {
  const item = await fixture(`const request={type:'host-call',invocationId,requestId:'duplicate-call',service:'core.clock.read',input:{}};
    process.send(request); process.send(request); return {result:true};`);
  const supervisor = new IsolatedPluginSupervisor(); const hold = gate(); let calls = 0;
  try {
    const plugin = await supervisor.start(item.input);
    const pending = assert.rejects(invoke(plugin, async () => { calls += 1; await hold.promise; return {}; }), code('host.unavailable'));
    await until(() => calls === 1); await plugin.ping(); hold.release(); await pending; assert.equal(calls, 1);
  } finally { hold.release(); await supervisor.close(); await item.cleanup(); }
});

test('saturated host admission cannot be hidden by an unawaited SDK call', async () => {
  const item = await fixture(`void context.host.call('core.clock.read',{}); void context.host.call('core.clock.read',{}); return {result:true};`);
  const holder = await fixture(`await context.host.call('core.clock.read',{}); return {result:true};`);
  const supervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS, maxHostOperations: 1 } });
  const holderSupervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS, maxHostOperations: 1 } });
  const hold = gate(); let calls = 0;
  try {
    const holdingPlugin = await holderSupervisor.start(holder.input);
    const holding = invoke(holdingPlugin, async () => { calls += 1; await hold.promise; return {}; });
    void holding.catch(() => undefined);
    await until(() => calls === 1);
    const plugin = await supervisor.start(item.input);
    await assert.rejects(invoke(plugin, async () => { calls += 1; return {}; }), code('host.overloaded'));
    assert.equal(calls, 1);
    await plugin.ping(); hold.release(); await holding;
  } finally { hold.release(); await supervisor.close(); await holderSupervisor.close(); await item.cleanup(); await holder.cleanup(); }
});

test('child RPC capacity rejection remains an invocation failure after the admitted call drains', async () => {
  const item = await fixture(`void context.host.call('core.clock.read',{}); void context.host.call('core.clock.read',{}); return {result:true};`);
  const supervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS, maxPendingRequestsPerWorker: 1 } });
  const hold = gate(); let calls = 0;
  try {
    const plugin = await supervisor.start(item.input);
    const pending = assert.rejects(invoke(plugin, async () => { calls += 1; await hold.promise; return {}; }), code('host.overloaded'));
    await until(() => calls === 1); hold.release(); await pending;
    assert.equal(calls, 1); await plugin.ping();
  } finally { hold.release(); await supervisor.close(); await item.cleanup(); }
});

test('per-invocation SDK call ceiling drains the admitted call and fails the excess call', async () => {
  const item = await fixture(`void context.host.call('core.clock.read',{}); void context.host.call('core.clock.read',{}); return {result:true};`);
  const supervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS, maxHostCallsPerInvocation: 1 } });
  const hold = gate(); let calls = 0;
  try {
    const plugin = await supervisor.start(item.input);
    const pending = assert.rejects(invoke(plugin, async () => { calls += 1; await hold.promise; return {}; }), code('host.unavailable'));
    await until(() => calls === 1); await plugin.ping(); hold.release(); await pending; assert.equal(calls, 1);
  } finally { hold.release(); await supervisor.close(); await item.cleanup(); }
});

test('malformed SDK admission never executes the host service or returns success', async () => {
  const item = await fixture(`process.send({type:'host-call',invocationId,requestId:'invalid-call',service:'not.allowed',input:{}}); return {result:true};`);
  const supervisor = new IsolatedPluginSupervisor(); let calls = 0;
  try {
    const plugin = await supervisor.start(item.input);
    await assert.rejects(invoke(plugin, async () => { calls += 1; return {}; }), code('host.unavailable'));
    assert.equal(calls, 0); await plugin.ping();
  } finally { await supervisor.close(); await item.cleanup(); }
});

for (const reason of ['cancel', 'timeout', 'worker-exit'] as const) {
  test(`${reason} aborts admitted work and retains truthful capacity until non-cooperative settlement`, async () => {
    const item = await fixture(reason === 'worker-exit'
      ? `void context.host.call('core.clock.read',{}); await new Promise(resolve => setTimeout(resolve,30)); process.exit(1);`
      : `void context.host.call('core.clock.read',{}); return {result:true};`);
    const supervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS, cancellationGraceMs: 20 } });
    const hold = gate(); const controller = new AbortController(); let signal: AbortSignal | undefined;
    const baseline = isolatedPluginResourceSnapshot(); let settled = false;
    try {
      const plugin = await supervisor.start(item.input);
      const pending = assert.rejects(invoke(plugin, async (_service, _input, admittedSignal) => {
        signal = admittedSignal; await hold.promise; return {};
      }, { signal: controller.signal, ...(reason === 'timeout' ? { deadlineAt: Date.now() + PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs } : {}) }),
      code(reason === 'cancel' ? 'invocation.cancelled' : reason === 'timeout' ? 'invocation.timeout' : 'worker.exited'))
        .finally(() => { settled = true; });
      await until(() => signal !== undefined);
      if (reason === 'cancel') controller.abort();
      await until(() => signal!.aborted, PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs + 250);
      assert.equal(settled, false);
      assert.equal(isolatedPluginResourceSnapshot().invocations, baseline.invocations + 1);
      assert.equal(isolatedPluginResourceSnapshot().host_operations, baseline.host_operations + 1);
      hold.release(); await pending;
      assert.equal(isolatedPluginResourceSnapshot().invocations, baseline.invocations);
      assert.equal(isolatedPluginResourceSnapshot().host_operations, baseline.host_operations);
    } finally { hold.release(); await supervisor.close(); await item.cleanup(); }
  });
}

test('missing worker result still times out after admitted host work completes', async () => {
  const item = await fixture(`await context.host.call('core.clock.read',{}); await new Promise(() => undefined);`);
  const supervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS, cancellationGraceMs: 20 } });
  const baseline = isolatedPluginResourceSnapshot();
  try {
    const plugin = await supervisor.start(item.input);
    await assert.rejects(invoke(plugin, async () => ({}), { deadlineAt: Date.now() + 200 }), code('invocation.timeout'));
    assert.equal(isolatedPluginResourceSnapshot().invocations, baseline.invocations);
    assert.equal(isolatedPluginResourceSnapshot().host_operations, baseline.host_operations);
  } finally { await supervisor.close(); await item.cleanup(); }
});

test('release retirement waits for physical exit and admitted host drain before reporting cleanup', async () => {
  const item = await fixture(`void context.host.call('core.clock.read',{}); return {result:true};`);
  const supervisor = new IsolatedPluginSupervisor(); const hold = gate();
  const baseline = isolatedPluginResourceSnapshot(); let signal: AbortSignal | undefined, settled = false, retired = false;
  try {
    const plugin = await supervisor.start(item.input);
    const pending = assert.rejects(invoke(plugin, async (_service, _input, admittedSignal) => {
      signal = admittedSignal; await hold.promise; return {};
    }), code('worker.unavailable')).finally(() => { settled = true; });
    await until(() => signal !== undefined);
    const retiring = supervisor.retain([]).finally(() => { retired = true; });
    await until(() => signal!.aborted); await delay(20);
    assert.equal(settled, false); assert.equal(retired, false);
    assert.equal(isolatedPluginResourceSnapshot().invocations, baseline.invocations + 1);
    assert.equal(isolatedPluginResourceSnapshot().host_operations, baseline.host_operations + 1);
    hold.release(); await pending; await retiring;
    assert.equal(isolatedPluginResourceSnapshot().workers, baseline.workers);
    assert.equal(isolatedPluginResourceSnapshot().invocations, baseline.invocations);
    assert.equal(isolatedPluginResourceSnapshot().host_operations, baseline.host_operations);
    await assert.rejects(plugin.ping(), code('worker.unavailable'));
  } finally { hold.release(); await supervisor.close(); await item.cleanup(); }
});

test('wall-clock expiry rejects a result even before the delayed deadline timer fires', async () => {
  const item = await fixture(`await context.host.call('core.clock.read',{}); return {result:true};`);
  const supervisor = new IsolatedPluginSupervisor(); const baseline = isolatedPluginResourceSnapshot();
  const originalNow = Date.now; let shifted = false;
  try {
    const plugin = await supervisor.start(item.input);
    const deadlineAt = originalNow() + PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs;
    await assert.rejects(invoke(plugin, async (_service, _input, signal) => {
      assert.equal(signal.aborted, false, 'host call must be admitted before clock advancement');
      Date.now = () => originalNow() + PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs + 1;
      shifted = true;
      assert.equal(signal.aborted, false, 'the real timer has not fired at the clock boundary');
      return {};
    }, { deadlineAt }), code('invocation.timeout'));
    assert.equal(shifted, true);
    assert.equal(isolatedPluginResourceSnapshot().workers, baseline.workers);
    assert.equal(isolatedPluginResourceSnapshot().invocations, baseline.invocations);
    assert.equal(isolatedPluginResourceSnapshot().host_operations, baseline.host_operations);
  } finally { Date.now = originalNow; await supervisor.close(); await item.cleanup(); }
});
