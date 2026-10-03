import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS } from './supervisor-configuration.ts';
import { isolatedPluginResourceSnapshot, IsolatedPluginError, IsolatedPluginSupervisor, type IsolatedPluginProcess } from './supervisor.ts';

const application = { sdkVersion: 1, label: 'Sample', messages: ['Sample', 'Run', 'Value'], settings: [], hooks: [],
  operations: [{ key: 'sample.run', label: 'Run', input: [{ key: 'value', label: 'Value', kind: 'text', maxLength: 100 }],
    output: [{ key: 'value', label: 'Value', kind: 'text', maxLength: 100 }] }],
  screens: [{ key: 'sample.main', label: 'Sample', operationKey: 'sample.run' }] };
const runtime = { sdkVersion: 1, messages: ['Run', 'Execute', 'Value'],
  capabilities: [{ key: 'sample.run', label: 'Run', actions: [{ key: 'execute', label: 'Execute' }] }],
  operationPermissions: [], services: [],
  tasks: [{ key: 'sample.task', input: [], output: [{ key: 'value', label: 'Value', kind: 'text', maxLength: 100 }],
    maxAttempts: 1, origins: ['requester'], capabilityKey: 'sample.run', action: 'execute' }],
  hooks: [{ key: 'sample.hook', event: 'core.posts.public.order.v1', kind: 'filter', priority: 0 }] };
const source = `let retained = null;
  const remember = async input => {
    const previous = retained; retained = input.value;
    await new Promise(resolve => setTimeout(resolve, 20));
    return { previous, value: retained, pid: process.pid };
  };
  export const registration = {
    registerNotificationDrivers(scope) { scope.register({ key:'sample.delivery', supportedTypes:['sample'],
      configurationMode:'manual', ready(){return true;}, send(_channel,message){return remember(message);} }); },
    registerManagedChannelConnections(scope) { scope.register({ providerKey:'sample.connection',driverKey:'sample.delivery',
      name:'Sample',supportedTypes:['sample'],artifactKinds:['qr'],community:false,
      status:remember,start:remember,disconnect:remember }); },
    registerContracts(scope) { scope.register({ id:'sample.lookup',version:1,handle:remember }); },
    registerApplication(scope) { scope.register(${JSON.stringify(application)},{operations:{'sample.run':remember}}); },
    registerRuntime(scope) { scope.register(${JSON.stringify(runtime)},{tasks:{'sample.task':remember},hooks:{'sample.hook':remember}}); }
  };`;
async function fixture() {
  const directory = await mkdtemp(join(tmpdir(), 'platform-plugin-isolation-'));
  const entry = join(directory, 'server.mjs'); await writeFile(entry, source);
  return { entry, input: { key: 'sample', version: '1.0.0', releasePath: directory, serverEntry: 'server.mjs' as const },
    cleanup: () => rm(directory, { recursive: true, force: true }) };
}
const targets = ['notificationDriver', 'managedConnection', 'pluginContract', 'pluginOperation', 'pluginTask', 'pluginHook'] as const;
function call(target: typeof targets[number], value: string): Parameters<IsolatedPluginProcess['invoke']>[0] {
  const context = { version: '1.0.0', settings: {}, idempotencyKey: '12345678-1234-4123-9123-123456789abc' };
  return { target, key: ({ notificationDriver: 'sample.delivery', managedConnection: 'sample.connection',
    pluginContract: 'sample.lookup', pluginOperation: 'sample.run', pluginTask: 'sample.task', pluginHook: 'sample.hook' })[target],
    method: target === 'notificationDriver' ? 'send' : target === 'managedConnection' ? 'status' : 'invoke',
    args: target === 'notificationDriver' ? [{}, { value }] : target === 'managedConnection' ? [{ value }] : [{ value }, context],
    deadlineAt: Date.now() + PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs };
}
const code = (expected: string) => (error: unknown) => error instanceof IsolatedPluginError && error.diagnosticCode === expected;
async function until(predicate: () => boolean) {
  const deadline = Date.now() + PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs;
  while (!predicate()) { assert.ok(Date.now() < deadline, 'isolation condition did not arrive'); await delay(10); }
}
function assertIdle(baseline: ReturnType<typeof isolatedPluginResourceSnapshot>) {
  const actual = isolatedPluginResourceSnapshot();
  for (const key of ['workers', 'starting', 'invocations', 'reserved_heap_mib', 'host_operations', 'healthy'] as const) {
    assert.equal(actual[key], baseline[key], `${key} retained after physical exit`);
  }
}

test('every installed target gets a fresh heap across callers, targets and simultaneous invocation', async () => {
  const item = await fixture(); const baseline = isolatedPluginResourceSnapshot();
  const supervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS,
    maxStarting: 3, maxWorkers: 3, heapPerWorkerMiB: 32, heapBudgetMiB: 96 } });
  try {
    const plugin = await supervisor.start(item.input); assertIdle(baseline);
    assert.throws(() => (plugin.registration.notificationDrivers[0]!.supportedTypes as string[]).push('other'), TypeError);
    assert.throws(() => (plugin.registration.managedConnections[0]!.artifactKinds as string[]).push('pairing_code'), TypeError);
    assert.deepEqual(plugin.registration.notificationDrivers[0]!.supportedTypes, ['sample']);
    assert.deepEqual(plugin.registration.managedConnections[0]!.artifactKinds, ['qr']);
    const check = (result: unknown, value: string) => {
      const actual = result as { previous: unknown; value: string; pid: number };
      assert.equal(actual.previous, null, 'another caller or target left a value in the release heap');
      assert.equal(actual.value, value); assert.ok(Number.isSafeInteger(actual.pid));
    };
    for (const [index, target] of [...targets, ...[...targets].reverse()].entries()) {
      const value = `site-${index % 2}-requester-${index}-private`;
      check(await plugin.invoke(call(target, value)), value); assertIdle(baseline);
    }
    for (let offset = 0; offset < targets.length; offset += 3) {
      const batch = targets.slice(offset, offset + 3);
      const results = await Promise.all(batch.map((target, index) => plugin.invoke(call(target, `concurrent-${offset + index}`))));
      results.forEach((result, index) => check(result, `concurrent-${offset + index}`));
      assert.equal(new Set(results.map(result => (result as { pid: number }).pid)).size, batch.length, 'simultaneous invocations shared a physical child');
      assertIdle(baseline);
    }
    assertIdle(baseline); await plugin.ping();
  } finally { await supervisor.close(); await item.cleanup(); }
});

test('registration drift fails before a handler and restores physical budgets', async () => {
  const item = await fixture(); const baseline = isolatedPluginResourceSnapshot();
  const supervisor = new IsolatedPluginSupervisor();
  try {
    const plugin = await supervisor.start(item.input);
    await writeFile(item.entry, source.replace("id:'sample.lookup',version:1", "id:'sample.lookup',version:2"));
    await assert.rejects(plugin.invoke(call('pluginContract', 'private')), code('worker.registration_changed'));
    assertIdle(baseline);
    assert.equal(plugin.registration.contractDescriptors[0]?.version, 1);
  } finally { await supervisor.close(); await item.cleanup(); }
});

for (const reason of ['cancel', 'timeout'] as const) {
  test(`${reason} covers physical startup, restores reservations and leaves the release usable`, async () => {
    const item = await fixture(); const baseline = isolatedPluginResourceSnapshot();
    const supervisor = new IsolatedPluginSupervisor(); const controller = new AbortController();
    try {
      const plugin = await supervisor.start(item.input);
      await writeFile(item.entry, `await new Promise(resolve => setTimeout(resolve, 1000));\n${source}`);
      const pending = assert.rejects(plugin.invoke({ ...call('pluginContract', 'cancelled-private'),
        signal: controller.signal, ...(reason === 'timeout' ? { deadlineAt: Date.now() + 100 } : {}) }),
        code(reason === 'cancel' ? 'invocation.cancelled' : 'invocation.timeout'));
      await until(() => isolatedPluginResourceSnapshot().workers > baseline.workers);
      if (reason === 'cancel') controller.abort(); await pending; assertIdle(baseline);
      await writeFile(item.entry, source); await plugin.ping();
      const result = await plugin.invoke(call('pluginContract', 'new-caller')) as { previous: unknown; value: string };
      assert.equal(result.previous, null); assert.equal(result.value, 'new-caller'); assertIdle(baseline);
    } finally { await supervisor.close(); await item.cleanup(); }
  });
}

test('retirement drains an invocation and permanently fences its facade', async () => {
  const item = await fixture(); const supervisor = new IsolatedPluginSupervisor(); const baseline = isolatedPluginResourceSnapshot();
  try {
    const plugin = await supervisor.start(item.input);
    await writeFile(item.entry, source.replace('setTimeout(resolve, 20)', 'setTimeout(resolve, 1000)'));
    const pending = assert.rejects(plugin.invoke(call('pluginContract', 'retired-private')), IsolatedPluginError);
    await until(() => isolatedPluginResourceSnapshot().workers > baseline.workers);
    await supervisor.retain([]); await pending; assertIdle(baseline);
    await assert.rejects(plugin.invoke(call('pluginContract', 'new-caller')), code('worker.unavailable'));
    await assert.rejects(plugin.ping(), code('worker.unavailable'));
  } finally { await supervisor.close(); await item.cleanup(); }
});

for (const damage of ['missing', 'malformed'] as const) {
  test(`a ${damage} release after metadata registration never executes cached code`, async () => {
    const item = await fixture(); const supervisor = new IsolatedPluginSupervisor(); const baseline = isolatedPluginResourceSnapshot();
    try {
      const plugin = await supervisor.start(item.input);
      if (damage === 'missing') await rm(item.entry);
      else await writeFile(item.entry, source.replace("id:'sample.lookup',version:1", "id:'sample.lookup',version:0"));
      await assert.rejects(plugin.invoke(call('pluginContract', 'private')),
        code(damage === 'missing' ? 'registration.load_failed' : 'registration.contract_invalid'));
      assertIdle(baseline);
      await assert.rejects(plugin.invoke(call('pluginContract', 'retry')), code('worker.restart_backoff'));
    } finally { await supervisor.close(); await item.cleanup(); }
  });
}

test('an oversized ready envelope cannot enter pinned metadata or consume a facade reservation', async () => {
  const item = await fixture(); const baseline = isolatedPluginResourceSnapshot();
  const supervisor = new IsolatedPluginSupervisor({ resources: { ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS, maxReleases: 1 } });
  try {
    await writeFile(item.entry, `process.send({type:'ready',protocolVersion:2,key:'sample',version:'1.0.0',
      notificationDrivers:[],managedConnections:[],contractDescriptors:[{id:'sample.lookup',version:1}],
      oversized:'x'.repeat(1024*1024+1)});\n${source}`);
    await assert.rejects(supervisor.start(item.input), code('worker.protocol_invalid'));
    assertIdle(baseline);
    assert.equal(isolatedPluginResourceSnapshot().release_facades, baseline.release_facades);
    await writeFile(item.entry, source);
    const plugin = await supervisor.start({ ...item.input, version: '2.0.0' }); await plugin.ping();
    assert.equal(isolatedPluginResourceSnapshot().release_facades, baseline.release_facades + 1);
  } finally { await supervisor.close(); await item.cleanup(); }
  assert.equal(isolatedPluginResourceSnapshot().release_facades, baseline.release_facades);
});
