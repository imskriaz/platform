import assert from 'node:assert/strict';
import test from 'node:test';
import { PluginLifecycleRegistry, PluginLifecycleStateCoordinator } from './lifecycle.ts';
import { PostgreSQLPluginRepository } from './repository.ts';

test('a transaction commit failure compensates completed Plugin callbacks', async () => {
  const manifest = {
    key: 'sample', name: 'Sample', summary: 'Sample Plugin.', author: 'Test', version: '1.0.0', hostApi: 1,
    allowedScopes: ['platform'] as const, dependencies: [],
  };
  const calls: string[] = [];
  const lifecycle = new PluginLifecycleRegistry([manifest], [{ owner: manifest.key, registration: {
    activate: () => { calls.push('activate'); },
    deactivate: () => { calls.push('deactivate'); },
  } }]);
  const coordinator = new PluginLifecycleStateCoordinator([manifest], lifecycle);
  const repository = new PostgreSQLPluginRepository(async (_context, operation) => {
    await operation({
      query: async (sql: string) => {
        const normalized = sql.replace(/\s+/gu, ' ').trim();
        if (normalized.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [], rowCount: 1 };
        if (normalized.includes('SELECT resource.network_id')) return { rows: [], rowCount: 0 };
        if (normalized.startsWith('SELECT id::TEXT AS id')) return { rows: [], rowCount: 0 };
        if (normalized.startsWith('INSERT INTO plugins')) return { rows: [], rowCount: 1 };
        throw new Error(`Unexpected query: ${normalized}`);
      },
    } as never);
    throw new Error('commit failed');
  }, coordinator);

  await assert.rejects(repository.replaceStates(
    { scopeType: 'platform' },
    [{ scope: { scopeType: 'platform' }, key: manifest.key, desiredState: 'enabled' }],
    'revision',
    [],
    {
      tenant: { network_id: '1', site_id: '2' },
      actor: { userId: '9', platformAdmin: true },
      transactionContext: {},
    } as never,
  ), /commit failed/u);
  assert.deepEqual(calls, ['activate', 'deactivate']);
});
