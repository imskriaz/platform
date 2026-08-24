import assert from 'node:assert/strict';
import test from 'node:test';
import { ManagedChannelConnectionRegistry } from './connection-registry.ts';

const transaction = async () => { throw new Error('not used'); };
const provider = {
  providerKey: 'community.connection',
  driverKey: 'community.driver',
  name: 'Community connection',
  supportedTypes: ['whatsapp'] as const,
  artifactKinds: ['qr', 'pairing_code'] as const,
  community: true,
  adminNotice: 'Community maintained.',
  async status() { throw new Error('not used'); },
  async start() { throw new Error('not used'); },
  async disconnect() { throw new Error('not used'); },
};

test('registers bounded package-owned providers and exposes immutable descriptors', () => {
  const registry = new ManagedChannelConnectionRegistry();
  registry.scope('community', ['platform', 'network'], {}, transaction).register(provider);

  const descriptors = registry.descriptors('whatsapp', 'network');
  assert.equal(descriptors[0]?.providerKey, 'community.connection');
  assert.equal(Object.isFrozen(descriptors), true);
  assert.equal(Object.isFrozen(descriptors[0]?.supportedTypes), true);
  assert.equal(Object.isFrozen(descriptors[0]?.artifactKinds), true);
  assert.equal(registry.descriptors('whatsapp', 'site').length, 0);
});

test('rejects malformed runtime providers before accessing unbounded fields', () => {
  const registry = new ManagedChannelConnectionRegistry();
  const scope = registry.scope('community', ['network'], {}, transaction);
  for (const malformed of [null, {}, { ...provider, supportedTypes: 'whatsapp' }, { ...provider, community: 'yes' }, { ...provider, start: true }]) {
    assert.throws(() => scope.register(malformed as never), /registration is invalid/u);
  }
  assert.throws(
    () => scope.register({ ...provider, providerKey: 'another.connection' }),
    /registration is invalid/u,
  );
});

test('enforces the global and per-transport provider bounds', () => {
  const registry = new ManagedChannelConnectionRegistry();
  const scope = registry.scope('community', ['network'], {}, transaction);
  for (let index = 0; index < 16; index += 1) {
    scope.register({ ...provider, providerKey: `community.connection-${index}`, driverKey: `community.driver-${index}` });
  }
  assert.throws(
    () => scope.register({ ...provider, providerKey: 'community.connection-16', driverKey: 'community.driver-16' }),
    /type limit exceeded/u,
  );
});
