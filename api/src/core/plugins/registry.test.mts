import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { parsePluginManifest } from '@platform/extensions';
import { coreNotificationDrivers } from '../channels/service.ts';
import { managedChannelConnections } from '../channels/connection-registry.ts';
import { ManagedChannelConnectionError } from '@platform/notification-contracts';
import { CompiledPluginRegistry, reconciledPluginRegistry } from './registry.ts';

test('signed Marketplace declarations compile PostTypes and explicit capabilities without trusted registrars or role grants', () => {
  const manifest=parsePluginManifest(JSON.parse(readFileSync(new URL('../../../../plugins/text-analysis/manifest.json',import.meta.url),'utf8')));
  const process={registration:{protocolVersion:2 as const,key:manifest.key,version:manifest.version,notificationDrivers:[],managedConnections:[],contractDescriptors:[],application:manifest.application,runtime:manifest.runtime},ping:async()=>undefined,invoke:async()=>undefined,stop:async()=>undefined};
  const registry=new CompiledPluginRegistry([],[{manifest,process}]);
  const type=registry.types().find((definition)=>definition.key==='text-analysis.note');
  assert.equal(type?.owner,'text-analysis'); assert.equal(type?.text_domain,'text-analysis'); assert.equal(type?.capability_key,'text-analysis.notes');
  assert.equal(type?.labels.name,'Notes');
  const capability=registry.roleContributions().flatMap((contribution)=>contribution.capabilities??[]).find((definition)=>definition.key==='text-analysis.notes');
  assert.equal(capability?.actions.length,9); assert.equal(capability?.defaults,undefined);
});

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

test('Marketplace managed results use the same bounded declared-field boundary as HTTP', async () => {
  const descriptor = { providerKey: 'sample.connection', driverKey: 'sample.delivery', name: 'Sample connection',
    supportedTypes: ['whatsapp'], artifactKinds: ['qr'] as const, community: true };
  const expected = { channelId: '12', status: 'connected', source: 'network', sourceNetworkId: '7', available: true, revision: '4' };
  let result: unknown = { ...expected, secret: 'private' };
  const process = {
    registration: { protocolVersion: 2 as const, key: 'sample', version: '1.0.0', notificationDrivers: [],
      managedConnections: [descriptor], contractDescriptors: [] },
    ping: async () => undefined, invoke: async () => result, stop: async () => undefined,
  };
  const registry = new CompiledPluginRegistry([], [{
    manifest: { key: 'sample', name: 'Sample', summary: 'Sample', author: 'Publisher', version: '1.0.0', hostApi: 1,
      allowedScopes: ['network'], dependencies: [] }, process,
  }]);
  const runTransaction = async (_context: unknown, operation: (client: never) => Promise<unknown>) => operation({
    query: async (sql: string) => ({ rows: sql.includes('lock_current_requester') ? [{ platform_admin: false, network_admin: true }]
      : sql.includes('plugin_application_generation') ? [{ generation: '1' }]
      : sql.includes('FROM plugins AS plugin') ? [{ network_id: '7', site_id: null, plugin_key: 'sample', status: 'enabled', network_depth: 0 }]
      : sql.includes('SELECT network.status') ? [{ status: 'active' }]
      : [], rowCount: 0 }),
  } as never);
  const provider = managedChannelConnections(registry.managedConnectionRegistrations(), {}, runTransaction as never)
    .resolve('sample.connection', 'whatsapp', 'network');
  const scope = { channelId: '12', networkId: '7', requesterUserId: '3', platformAdmin: false, networkAdmin: true };
  assert.deepEqual(await provider.status(scope), expected);
  result = { ...expected, revision: 'invalid', secret: 'private' };
  await assert.rejects(provider.status(scope), ManagedChannelConnectionError);
  await assert.rejects(provider.disconnect(scope, '4'), ManagedChannelConnectionError);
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
