import assert from 'node:assert/strict';
import test from 'node:test';
import { NotificationChannelDriverRegistry } from './registry.ts';
import { coreNotificationDrivers } from './service.ts';

const driver = {
  key: 'package.transactional-mail', supportedTypes: ['mail'] as const,
  ready: () => true, send: async () => ({}),
};

test('composes owned compiled package drivers before freezing the final registry', () => {
  const registry = coreNotificationDrivers([{
    owner: 'package', allowedScopes: ['network'], registrar: (drivers) => drivers.register(driver),
  }]);
  assert.equal(registry.resolve('package.transactional-mail', 'mail'), driver);
  assert.throws(() => registry.register({ ...driver, key: 'package.sms' }), /frozen/u);
});

test('rejects duplicate, unnamespaced, and transportless drivers', () => {
  const registry = new NotificationChannelDriverRegistry();
  registry.register(driver);
  assert.throws(() => registry.register(driver), /already registered/u);
  assert.throws(() => registry.register({ ...driver, key: 'mail' }), /namespaced/u);
  assert.throws(() => registry.register({
    ...driver, key: 'package.empty', supportedTypes: [],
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
    key: 'package.invalid-mode',
    configurationMode: 'automatic' as 'managed',
  }), /configuration mode/u);
});

test('rejects malformed runtime driver objects', () => {
  const registry = new NotificationChannelDriverRegistry();
  assert.throws(() => registry.register(null as never), /keys must be/u);
  assert.throws(() => registry.register({ ...driver, supportedTypes: 'mail' } as never), /at least one transport/u);
  assert.throws(() => registry.register({ ...driver, ready: true } as never), /implement ready and send/u);
});
