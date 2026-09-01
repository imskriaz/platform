import test from 'node:test';
import assert from 'node:assert/strict';
import { PluginLifecycleError, PluginLifecycleRegistry, PluginLifecycleStateCoordinator } from './lifecycle.ts';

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

test('resumes upgrade migrations from the exact ordered ledger prefix', async () => {
  const calls: string[] = [];
  const recorded: Array<readonly [string, number]> = [];
  const registry = new PluginLifecycleRegistry([manifest('sample')], [{ owner: 'sample', registration: {
    migrations: [
      { id: 'sample.001', run: () => { calls.push('migration:001'); } },
      { id: 'sample.002', run: ({ migrationId }) => { calls.push(`migration:${migrationId}`); } },
    ],
    upgrade: () => { calls.push('upgrade'); },
  } }]);

  await registry.run('upgrade', 'sample', '2.0.0', {
    previousVersion: '1.0.0',
    appliedMigrationIds: ['sample.001'],
    migrationApplied: (id, order) => { recorded.push([id, order]); },
  });
  assert.deepEqual(calls, ['migration:sample.002', 'upgrade']);
  assert.deepEqual(recorded, [['sample.002', 1]]);
  await assert.rejects(
    registry.run('upgrade', 'sample', '2.0.0', { appliedMigrationIds: ['sample.002'] }),
    (error: unknown) => error instanceof PluginLifecycleError && error.code === 'migration_ledger_conflict',
  );
});

test('coordinates dependency activation and compensates a failed state transition', async () => {
  const calls: string[] = [];
  const provider = { ...manifest('provider'), allowedScopes: ['site'] as const };
  const consumer = { ...manifest('consumer'), allowedScopes: ['site'] as const, dependencies: [{ key: 'provider', version: '1.0.0' }] };
  const registry = new PluginLifecycleRegistry([provider, consumer], [
    { owner: 'provider', registration: {
      activate: ({ scope }) => { calls.push(`provider:activate:${scope?.scopeType}`); },
      deactivate: ({ scope }) => { calls.push(`provider:deactivate:${scope?.scopeType}`); },
    } },
    { owner: 'consumer', registration: {
      activate: () => { calls.push('consumer:activate'); throw new Error('activation failed'); },
    } },
  ]);
  const coordinator = new PluginLifecycleStateCoordinator([provider, consumer], registry);

  await assert.rejects(coordinator.run([
    { key: 'provider', scope: { scopeType: 'site', networkId: '7', siteId: '9' }, desiredState: 'enabled' },
    { key: 'consumer', scope: { scopeType: 'site', networkId: '7', siteId: '9' }, desiredState: 'enabled' },
  ], []), (error: unknown) => error instanceof PluginLifecycleError && error.code === 'callback_failed');
  assert.deepEqual(calls, [
    'provider:activate:site',
    'consumer:activate',
    'provider:deactivate:site',
  ]);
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
