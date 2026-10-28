import assert from 'node:assert/strict';
import test from 'node:test';
import { NotificationChannelDriverRegistry } from './registry.ts';
import { coreNotificationDrivers } from './service.ts';

const driver = {
  key: 'plugin.transactional-mail', supportedTypes: ['mail'] as const,
  ready: () => true, send: async () => ({}),
};

test('Plugin notification registration exposes the shared fail-closed outbound capability', async () => {
  const registry = new NotificationChannelDriverRegistry();
  const scope = registry.scope('plugin', ['network'], { NODE_ENV: 'production', NOTIFICATION_PROVIDER_ORIGINS: 'https://provider.example' });
  await assert.rejects(async () => scope.providerHttp.request('https://evil.example/send', { method: 'POST', body: '{}' }), /endpoint is invalid/u);
  await assert.rejects(async () => scope.providerHttp.request('http://127.0.0.1/send', { method: 'POST', body: '{}' }), /endpoint is invalid/u);
});

test('composes owned compiled Plugin drivers before freezing the final registry', () => {
  const registry = coreNotificationDrivers([{
    owner: 'plugin', allowedScopes: ['network'], registrar: (drivers) => drivers.register(driver),
  }]);
  assert.equal(registry.resolve('plugin.transactional-mail', 'mail'), driver);
  assert.throws(() => registry.register({ ...driver, key: 'plugin.sms' }), /frozen/u);
});

test('rejects duplicate, unnamespaced, and transportless drivers', () => {
  const registry = new NotificationChannelDriverRegistry();
  registry.register(driver);
  assert.throws(() => registry.register(driver), /already registered/u);
  assert.throws(() => registry.register({ ...driver, key: 'mail' }), /namespaced/u);
  assert.throws(() => registry.register({
    ...driver, key: 'plugin.empty', supportedTypes: [],
  }), /at least one transport/u);
  assert.throws(
    () => coreNotificationDrivers([{
      owner: 'other', allowedScopes: ['network'], registrar: (drivers) => drivers.register(driver),
    }]),
    /must be owned/u,
  );
});

test('rejects an unknown driver configuration authority', () => {
  const registry = new NotificationChannelDriverRegistry();
  assert.throws(() => registry.register({
    ...driver,
    key: 'plugin.invalid-mode',
    configurationMode: 'automatic' as 'managed',
  }), /configuration mode/u);
});

test('rejects malformed runtime driver objects', () => {
  const registry = new NotificationChannelDriverRegistry();
  assert.throws(() => registry.register(null as never), /keys must be/u);
  assert.throws(() => registry.register({ ...driver, supportedTypes: 'mail' } as never), /at least one transport/u);
  assert.throws(() => registry.register({ ...driver, ready: true } as never), /implement ready and send/u);
});
