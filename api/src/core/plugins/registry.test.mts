import assert from 'node:assert/strict';
import test from 'node:test';
import { coreNotificationDrivers } from '../channels/service.ts';
import { CompiledPluginRegistry } from './registry.ts';

test('composes isolated Marketplace driver descriptors into the Core registry', async () => {
  const calls: unknown[] = [];
  const process = {
    registration: {
      protocolVersion: 1 as const,
      key: 'sample',
      version: '1.0.0',
      notificationDrivers: [{ key: 'sample.delivery', supportedTypes: ['sample.delivery'], configurationMode: 'manual' as const }],
      managedConnections: [],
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
