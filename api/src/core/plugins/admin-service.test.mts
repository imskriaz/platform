import assert from 'node:assert/strict';
import test from 'node:test';
import { AdminPluginService } from './admin-service.ts';
import { PluginLifecycleRegistry } from './lifecycle.ts';
import type { PluginLifecycleRow, PluginManifest, PluginRepository } from './types.ts';

test('Admin Plugin state updates invoke compiled activation and deactivation callbacks', async () => {
  const definition = manifest();
  const calls: string[] = [];
  const lifecycle = new PluginLifecycleRegistry([definition], [{ owner: definition.key, registration: {
    activate: ({ scope }) => { calls.push(`activate:${scope?.scopeType}`); },
    deactivate: ({ scope }) => { calls.push(`deactivate:${scope?.scopeType}`); },
  } }]);
  const repository = memoryRepository();
  const service = new AdminPluginService({ manifests: () => [definition], lifecycle: () => lifecycle }, repository);
  const scope = { scopeType: 'platform' } as const;
  const context = {
    tenant: { network_id: '1', site_id: '2' },
    actor: { userId: '9', platformAdmin: true },
    transactionContext: {},
  } as never;

  const inactive = await service.get(context, scope, definition.key);
  const active = await service.updateState(context, scope, definition.key, {
    desired_state: 'enabled', revision: inactive.revision, scope: { scope_type: 'platform' },
  });
  assert.equal(active.effective_state, 'enabled');
  const disabled = await service.updateState(context, scope, definition.key, {
    desired_state: 'disabled', revision: active.revision, scope: { scope_type: 'platform' },
  });
  assert.equal(disabled.effective_state, 'disabled');
  assert.deepEqual(calls, ['activate:platform', 'deactivate:platform']);
});

test('a failed activation callback prevents the administrative state write', async () => {
  const definition = manifest();
  const lifecycle = new PluginLifecycleRegistry([definition], [{ owner: definition.key, registration: {
    activate: () => { throw new Error('cannot activate'); },
  } }]);
  const repository = memoryRepository();
  const service = new AdminPluginService({ manifests: () => [definition], lifecycle: () => lifecycle }, repository);
  const scope = { scopeType: 'platform' } as const;
  const context = { tenant: { network_id: '1', site_id: '2' }, actor: { userId: '9', platformAdmin: true } } as never;
  const inactive = await service.get(context, scope, definition.key);

  await assert.rejects(service.updateState(context, scope, definition.key, {
    desired_state: 'enabled', revision: inactive.revision, scope: { scope_type: 'platform' },
  }));
  assert.deepEqual(repository.rows, []);
});

test('a failed administrative write compensates a completed activation callback', async () => {
  const definition = manifest();
  const calls: string[] = [];
  const lifecycle = new PluginLifecycleRegistry([definition], [{ owner: definition.key, registration: {
    activate: () => { calls.push('activate'); },
    deactivate: () => { calls.push('deactivate'); },
  } }]);
  const repository = memoryRepository(true);
  const service = new AdminPluginService({ manifests: () => [definition], lifecycle: () => lifecycle }, repository);
  const scope = { scopeType: 'platform' } as const;
  const context = { tenant: { network_id: '1', site_id: '2' }, actor: { userId: '9', platformAdmin: true } } as never;
  const inactive = await service.get(context, scope, definition.key);

  await assert.rejects(service.updateState(context, scope, definition.key, {
    desired_state: 'enabled', revision: inactive.revision, scope: { scope_type: 'platform' },
  }), /write failed/u);
  assert.deepEqual(calls, ['activate', 'deactivate']);
  assert.deepEqual(repository.rows, []);
});

function manifest(): PluginManifest {
  return {
    key: 'sample', name: 'Sample', summary: 'Sample Plugin.', author: 'Platform Test Team',
    version: '1.0.0', hostApi: 1, allowedScopes: ['platform'], dependencies: [],
  };
}

function memoryRepository(failWrite = false): PluginRepository & { rows: PluginLifecycleRow[] } {
  const repository: PluginRepository & { rows: PluginLifecycleRow[] } = {
    rows: [] as PluginLifecycleRow[],
    async list() { return [...repository.rows]; },
    async replaceStates(_scope, changes) {
      if (failWrite) throw new Error('write failed');
      for (const change of changes) {
        repository.rows = repository.rows.filter((row) => !(row.key === change.key
          && row.networkId === (change.scope.networkId ?? null)
          && row.siteId === (change.scope.siteId ?? null)));
        if (change.desiredState !== 'inherit') repository.rows.push({
          key: change.key,
          networkId: change.scope.networkId ?? null,
          siteId: change.scope.siteId ?? null,
          status: change.desiredState,
        });
      }
    },
  };
  return repository;
}
