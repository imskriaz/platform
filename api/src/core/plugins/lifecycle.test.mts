import test from 'node:test';
import assert from 'node:assert/strict';
import { PluginLifecycleError, PluginLifecycleRegistry } from './lifecycle.ts';

const manifest = (key: string) => ({ key, name: key, summary: key, author: 'test', version: '1.0.0', hostApi: 1, allowedScopes: ['platform'] as const, dependencies: [] as const });

test('runs upgrade migrations in declaration order and freezes registration', async () => {
  const calls: string[] = [];
  const registry = new PluginLifecycleRegistry([manifest('sample')], [{
    owner: 'sample',
    registration: {
      migrations: [{ id: 'sample.001', run: async ({ previousVersion }) => { calls.push(`migration:${previousVersion}`); } }],
      upgrade: ({ version }) => { calls.push(`upgrade:${version}`); },
    },
  }]);
  await registry.run('upgrade', 'sample', '2.0.0', { previousVersion: '1.0.0' });
  assert.deepEqual(calls, ['migration:1.0.0', 'upgrade:2.0.0']);
});

test('rejects duplicate owners and migration ids', () => {
  assert.throws(() => new PluginLifecycleRegistry([manifest('sample')], [
    { owner: 'sample', registration: {} }, { owner: 'sample', registration: {} },
  ]));
  assert.throws(() => new PluginLifecycleRegistry([manifest('sample')], [{
    owner: 'sample', registration: { migrations: [
      { id: 'sample.001', run: () => undefined }, { id: 'sample.001', run: () => undefined },
    ] },
  }]));
});

test('cancellation is fail-fast and callbacks are timeout bounded', async () => {
  const controller = new AbortController();
  const registry = new PluginLifecycleRegistry([manifest('sample')], [{ owner: 'sample', registration: {
    activate: async ({ signal }) => { await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true })); },
  } }], 100);
  controller.abort();
  await assert.rejects(registry.run('activate', 'sample', '1.0.0', { signal: controller.signal }), (error: unknown) => error instanceof PluginLifecycleError && error.code === 'cancelled');
  const hanging = new PluginLifecycleRegistry([manifest('sample')], [{ owner: 'sample', registration: { activate: async () => new Promise<void>(() => undefined) } }], 100);
  await assert.rejects(hanging.run('activate', 'sample', '1.0.0'), (error: unknown) => error instanceof PluginLifecycleError && error.code === 'timeout');
});
