import assert from 'node:assert/strict';
import test from 'node:test';
import { coreNotificationDrivers } from '../channels/service.ts';
import { CompiledPluginRegistry, reconciledPluginRegistry } from './registry.ts';

test('composes isolated Marketplace driver descriptors into the Core registry', async () => {
  const calls: unknown[] = [];
  const process = {
    registration: {
      protocolVersion: 2 as const,
      key: 'sample',
      version: '1.0.0',
      notificationDrivers: [{ key: 'sample.delivery', supportedTypes: ['sample.delivery'], configurationMode: 'manual' as const }],
      managedConnections: [],
      contractDescriptors: [],
    },
    ping: async () => undefined,
    invoke: async (input: unknown) => { calls.push(input); return { providerMessageId: 'accepted' }; },
    stop: async () => undefined,
  };
  const registry = new CompiledPluginRegistry([], [{
    manifest: { key: 'sample', name: 'Sample', summary: 'Sample', author: 'Publisher', version: '1.0.0', hostApi: 1, allowedScopes: ['platform'], dependencies: [] },
    process,
  }]);
  const drivers = coreNotificationDrivers(registry.notificationDriverRegistrations(), {});
  const driver = drivers.resolve('sample.delivery', 'sample.delivery');
  assert.equal(driver.ready({ id: '1', channelKey: 'sample', type: 'sample.delivery', driverKey: 'sample.delivery', metadata: {} }), true);
  assert.deepEqual(await driver.send(
    { id: '1', channelKey: 'sample', type: 'sample.delivery', driverKey: 'sample.delivery', metadata: {} },
    { idempotencyKey: 'request-1', type: 'sample.delivery', to: 'recipient', body: 'hello' },
    { signal: AbortSignal.timeout(1_000), deadlineAt: Date.now() + 1_000 },
  ), { providerMessageId: 'accepted' });
  assert.equal(calls.length, 1);
});

test('bounds the complete active Plugin registry to the public contribution contract', () => {
  const registrations = Array.from({ length: 101 }, (_, index) => ({
    manifest: {
      key: `plugin-${index}`,
      name: `Plugin ${index}`,
      summary: 'Plugin registration.',
      author: 'Publisher',
      version: '1.0.0',
      hostApi: 1,
      allowedScopes: ['platform'] as const,
      dependencies: [],
    },
  }));
  assert.throws(() => new CompiledPluginRegistry(registrations), /at most 100/u);
});

test('exposes Marketplace Plugin contracts only to exact manifest dependants', async () => {
  const calls: unknown[] = [];
  const process = {
    registration: { protocolVersion: 2 as const, key: 'provider', version: '1.0.0', notificationDrivers: [], managedConnections: [], contractDescriptors: [{ id: 'provider.lookup', version: 1 }] },
    ping: async () => undefined,
    invoke: async (input: unknown) => { calls.push(input); return { ok: true }; },
    stop: async () => undefined,
  };
  const provider = { key: 'provider', name: 'Provider', summary: 'Provider', author: 'Publisher', version: '1.0.0', hostApi: 1, allowedScopes: ['platform'] as const, dependencies: [] };
  const consumer = { key: 'consumer', name: 'Consumer', summary: 'Consumer', author: 'Publisher', version: '1.0.0', hostApi: 1, allowedScopes: ['platform'] as const, dependencies: [{ key: 'provider', version: '1.0.0' }] };
  const registry = new CompiledPluginRegistry([{ manifest: consumer }], [{ manifest: provider, process }]);
  assert.deepEqual(await registry.contracts().invoke('consumer', 'provider.lookup', 1, { id: '42' }), { ok: true });
  assert.equal(calls.length, 1);
});

test('reconciliation coordinates the compiled Plugin release ledger before publishing the registry', async () => {
  const reconciliations: string[][] = [];
  const registry = await reconciledPluginRegistry({
    runTransaction: async (_context, operation) => operation({
      query: async () => ({ rows: [], rowCount: 0 }),
    } as never),
    supervisor: {
      retain: async () => undefined,
    } as never,
    lifecycleLedger: {
      reconcile: async (manifests) => { reconciliations.push(manifests.map(({ key }) => key)); },
      uninstall: async () => undefined,
    },
  });

  assert.deepEqual(reconciliations, [registry.compiledManifests().map(({ key }) => key)]);
  assert.ok(reconciliations[0]!.length > 0);
});
