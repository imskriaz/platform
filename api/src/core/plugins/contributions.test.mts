import test from 'node:test';
import assert from 'node:assert/strict';
import type { PoolClient } from 'pg';
import { InstalledPluginContributions } from './contributions.ts';
import type { PluginManifest } from './types.ts';

const manifest: PluginManifest = { key: 'sample', version: '1.0.0', name: 'Sample', summary: 'Sample contributions', author: 'Publisher', hostApi: 1, allowedScopes: ['network', 'site'], dependencies: [], translation: { textDomain: 'sample', sourceRoots: ['src'] }, contributions: { sdkVersion: 1, messages: { role: 'Reviewer' }, postTypes: [], roles: [{ key: 'sample.reviewer', name: 'role', description: '', scopes: ['network', 'site'] }] } };
test('contribution availability uses caller transaction, installation/hierarchy fences and current generation', async () => {
  const calls: string[] = [];
  const client = { query: async (sql: string) => { calls.push(sql); return sql.includes('plugin_application_generation') ? { rows: [{ plugin_key: 'sample', generation: '7' }] } : { rows: [], rowCount: 1 }; } } as unknown as PoolClient;
  const catalog = new InstalledPluginContributions([manifest], { enabled: async () => true, enabledKeys: async (_scope, actual) => { assert.equal(actual, client); calls.push('hierarchy'); return ['sample']; } });
  const active = await catalog.available({ scopeType: 'network', networkId: '1' }, client);
  assert.equal(active.get('sample'), manifest);
  assert.match(calls[0]!, /pg_advisory_xact_lock_shared/u);
  assert.equal(calls[1], 'hierarchy');
  assert.equal((await catalog.available({ scopeType: 'platform' }, client)).size, 0);
});

test('owner roles retain ancestor decisions, local materialization and catalog identity without defaults', async () => {
  const client = { query: async (sql: string) => sql.includes('lock_active_site') ? { rows: [{ active: true }] } : sql.includes('plugin_application_generation') ? { rows: [{ plugin_key: 'sample', generation: '11' }] } : { rows: [], rowCount: 1 } } as unknown as PoolClient;
  const catalog = new InstalledPluginContributions([manifest], { enabled: async () => true, enabledKeys: async () => ['sample'] });
  const scope = { scopeType: 'site' as const, networkId: '1', siteId: '2' };
  const rows = await catalog.effectiveRoles(scope, client, [
    { scope: { scopeType: 'network', networkId: '1' }, roleKey: 'sample.reviewer', state: 'defined', default: false, pluginOwner: 'sample', pluginMaterialized: false },
    { scope, roleKey: 'sample.reviewer', state: 'defined', default: false, pluginOwner: 'sample', pluginMaterialized: true },
    { scope, roleKey: 'other.reviewer', state: 'defined', default: false, pluginOwner: 'other' },
  ]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((role) => role.pluginMaterialized), [false, true]);
  assert.ok(rows.every((role) => role.name === 'Reviewer' && role.textDomain === 'sample' && role.pluginGeneration === '11' && !role.default && !role.baseRoleKey));
  const virtual = await catalog.effectiveRoles(scope, client, []);
  assert.equal(virtual[0]?.pluginMaterialized, false);
});

test('dependency installations are locked in sorted order and stale dependency versions hide the owner', async () => {
  const dependency = { ...manifest, key: 'dependency', contributions: undefined, serverEntry: 'server.mjs' as const };
  const owner = { ...manifest, dependencies: [{ key: dependency.key, version: dependency.version }] };
  let available = false; const locks: unknown[][] = [];
  const client = { query: async (sql: string, values: unknown[]) => {
    if (sql.includes('installation_key')) locks.push(values[0] as unknown[]);
    return sql.includes('plugin_application_generation') ? { rows: [{ plugin_key: 'dependency', generation: available ? '1' : null }, { plugin_key: 'sample', generation: '2' }] } : { rows: [], rowCount: 1 };
  } } as unknown as PoolClient;
  const catalog = new InstalledPluginContributions([owner, dependency], { enabled: async () => true, enabledKeys: async () => ['dependency', 'sample'] });
  assert.equal((await catalog.available({ scopeType: 'network', networkId: '1' }, client)).size, 0);
  available = true;
  assert.deepEqual([...(await catalog.available({ scopeType: 'network', networkId: '1' }, client)).keys()], ['sample']);
  assert.deepEqual(locks[0], ['plugin-installation:dependency', 'plugin-installation:sample']);
  assert.throws(() => new InstalledPluginContributions([owner], catalog.activation), /dependency/u);
});
test('disabled, uninstalled and malformed activation snapshots never expose contributions', async () => {
  for (const [enabled, rows, throws] of [
    [false, [{ plugin_key: 'sample', generation: '7' }], false],
    [true, [{ plugin_key: 'sample', generation: null }], false],
    [true, [{ plugin_key: 'other', generation: '7' }], true],
    [true, [{ plugin_key: 'sample', generation: '0' }], true],
    [true, [], true],
  ] as const) {
    const client = { query: async (sql: string) => sql.includes('plugin_application_generation') ? { rows } : { rows: [], rowCount: 1 } } as unknown as PoolClient;
    const catalog = new InstalledPluginContributions([manifest], { enabled: async () => enabled, enabledKeys: async () => enabled ? ['sample'] : [] });
    const read = catalog.available({ scopeType: 'network', networkId: '1' }, client);
    if (throws) await assert.rejects(read, /metadata/u); else assert.equal((await read).size, 0);
  }
});
