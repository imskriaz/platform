import assert from 'node:assert/strict';
import test from 'node:test';
import { PluginContractRegistry } from './contracts.ts';

const identity = (key: string, dependencies: readonly { key: string; version: string }[] = []) => ({
  key,
  name: key,
  summary: 'Test Plugin',
  author: 'Platform Test Team',
  version: '1.0.0',
  hostApi: 1,
  allowedScopes: ['platform'] as const,
  dependencies,
});

test('resolves an owner-prefixed contract for an exact Plugin dependency', async () => {
  const registry = new PluginContractRegistry(
    [identity('provider'), identity('consumer', [{ key: 'provider', version: '1.0.0' }])],
    [{
      owner: 'provider',
      register(scope) {
        scope.register({
          id: 'provider.lookup',
          version: 2,
          handle: (input, context) => ({ input, consumer: context.pluginKey, aborted: context.signal.aborted }),
        });
      },
    }],
  );

  assert.equal(registry.has('provider.lookup', 2), true);
  assert.deepEqual(await registry.invoke('consumer', 'provider.lookup', 2, { id: '7' }), {
    input: { id: '7' },
    consumer: 'consumer',
    aborted: false,
  });
  assert.deepEqual(registry.definitions().map(({ id, version, owner }) => ({ id, version, owner })), [
    { id: 'provider.lookup', version: 2, owner: 'provider' },
  ]);
});

test('rejects undeclared consumers, duplicate contracts, and namespace escapes', async () => {
  const provider = identity('provider');
  const consumer = identity('consumer');
  assert.throws(() => new PluginContractRegistry([provider], [{
    owner: 'provider',
    register(scope) {
      scope.register({ id: 'other.lookup', version: 1, handle: () => undefined });
    },
  }]), /outside its owner namespace/u);

  const registry = new PluginContractRegistry([provider, consumer], [{
    owner: 'provider',
    register(scope) {
      scope.register({ id: 'provider.lookup', version: 1, handle: () => undefined });
      assert.throws(() => scope.register({ id: 'provider.lookup', version: 1, handle: () => undefined }), /more than once/u);
    },
  }]);
  await assert.rejects(registry.invoke('consumer', 'provider.lookup', 1, null), /exact dependency/u);
});

test('aborts a contract handler when the caller signal is cancelled', async () => {
  const registry = new PluginContractRegistry([identity('provider')], [{
    owner: 'provider',
    register(scope) {
      scope.register({
        id: 'provider.slow',
        version: 1,
        handle: (_input, context) => new Promise((resolve) => {
          context.signal.addEventListener('abort', () => resolve('cancelled'), { once: true });
        }),
      });
    },
  }], 1000);
  const controller = new AbortController();
  const pending = registry.invoke('provider', 'provider.slow', 1, null, { signal: controller.signal });
  setTimeout(() => controller.abort(), 10);
  assert.equal(await pending, 'cancelled');
});
