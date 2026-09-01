import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import type { PluginManifest } from './types.ts';
import { PostgreSQLPluginActivationRepository } from './activation.ts';

test('a Site disable overrides a Network-enabled Plugin', async () => {
  const queries: { sql: string; values: readonly unknown[] }[] = [];
  const definition = manifest('forms');
  const repository = new PostgreSQLPluginActivationRepository([definition]);
  const enabled = await repository.enabled(
    siteScope,
    definition,
    fakeClient(definition, 'enabled', 'disabled', queries),
  );
  assert.equal(enabled, false);
  assert.deepEqual(queries.map((query) => query.values), [
    ['plugins:platform'],
    ['7'],
    ['plugins:network:7'],
    ['plugins:site:7:9'],
    ['7', '9', ['forms']],
  ]);
});

test('a Site enable activates a Plugin without a Network row', async () => {
  const definition = manifest('forms');
  const repository = new PostgreSQLPluginActivationRepository([definition]);
  const enabled = await repository.enabled(
    siteScope,
    definition,
    fakeClient(definition, null, 'enabled'),
  );
  assert.equal(enabled, true);
});

test('a Network disable overrides a Platform-enabled Plugin', async () => {
  const definition = manifest('forms');
  const repository = new PostgreSQLPluginActivationRepository([definition]);
  const enabled = await repository.enabled(
    { scopeType: 'network', networkId: '7' },
    definition,
    fakeClient(definition, 'disabled', null, [], 'enabled'),
  );
  assert.equal(enabled, false);
});

test('a Platform enable applies when lower scopes inherit', async () => {
  const definition = manifest('forms');
  const repository = new PostgreSQLPluginActivationRepository([definition]);
  const enabled = await repository.enabled(
    { scopeType: 'platform' },
    definition,
    fakeClient(definition, null, null, [], 'enabled'),
  );
  assert.equal(enabled, true);
});

test('rows at scopes the manifest disallows do not affect runtime activation', async () => {
  const definition = manifest('memberships', ['network']);
  const repository = new PostgreSQLPluginActivationRepository([definition]);
  const enabled = await repository.enabled(
    siteScope,
    definition,
    fakeClient(definition, 'enabled', 'disabled', [], 'disabled'),
  );
  assert.equal(enabled, true);
});

test('missing activation fails closed', async () => {
  const definition = manifest('forms');
  const repository = new PostgreSQLPluginActivationRepository([definition]);
  const enabled = await repository.enabled(
    siteScope,
    definition,
    fakeClient(definition, null, null),
  );
  assert.equal(enabled, false);
});

test('an enabled Plugin fails closed when its dependency is disabled', async () => {
  const profile = manifest('profile', ['platform', 'network']);
  const memberships = {
    ...manifest('memberships', ['network']),
    dependencies: [{ key: profile.key, version: profile.version }],
  };
  const repository = new PostgreSQLPluginActivationRepository([profile, memberships]);
  const client = lifecycleClient([
    lifecycleRow(profile, null, null, null, 'disabled'),
    lifecycleRow(memberships, '7', null, 0, 'enabled'),
  ]);

  assert.equal(await repository.enabled(
    { scopeType: 'network', networkId: '7' },
    memberships,
    client,
  ), false);
});

test('resolves every effective Site Plugin and its dependencies in one bounded query', async () => {
  const forms = manifest('forms');
  const profile = manifest('profile');
  const memberships = { ...manifest('memberships'), dependencies: [{ key: profile.key, version: profile.version }] };
  const queries: { sql: string; values: readonly unknown[] }[] = [];
  const client = lifecycleClient([
    lifecycleRow(forms, '7', '9', 0, 'enabled'),
    lifecycleRow(profile, '7', null, 0, 'disabled'),
    lifecycleRow(memberships, '7', '9', 0, 'enabled'),
  ], queries);
  const repository = new PostgreSQLPluginActivationRepository(
    [forms, profile, memberships],
    async (_context, operation) => operation(client),
  );

  assert.deepEqual(await repository.enabledKeys(siteScope), ['forms']);
  assert.equal(queries.length, 1);
  assert.deepEqual(queries[0]?.values, ['7', '9', ['forms', 'profile', 'memberships']]);
});

const siteScope = { scopeType: 'site', networkId: '7', siteId: '9' } as const;

function fakeClient(
  definition: PluginManifest,
  networkStatus: string | null,
  siteStatus: string | null,
  queries: { sql: string; values: readonly unknown[] }[] = [],
  platformStatus: string | null = null,
): PoolClient {
  const rows = [
    ...(platformStatus === null ? [] : [lifecycleRow(definition, null, null, null, platformStatus)]),
    ...(networkStatus === null ? [] : [lifecycleRow(definition, '7', null, 0, networkStatus)]),
    ...(siteStatus === null ? [] : [lifecycleRow(definition, '7', '9', 0, siteStatus)]),
  ];
  return lifecycleClient(rows, queries);
}

function lifecycleClient(
  rows: readonly ReturnType<typeof lifecycleRow>[],
  queries: { sql: string; values: readonly unknown[] }[] = [],
): PoolClient {
  return {
    query: async (sql: string, values: readonly unknown[]) => {
      queries.push({ sql, values });
      if (sql.includes('pg_advisory_xact_lock_shared')) return { rows: [] };
      if (sql.includes('SELECT network_id::TEXT\n    FROM network_ancestor_chain')) {
        return { rows: [{ network_id: '7' }] };
      }
      return { rows };
    },
  } as unknown as PoolClient;
}

function lifecycleRow(
  definition: PluginManifest,
  networkId: string | null,
  siteId: string | null,
  networkDepth: number | null,
  status: string,
) {
  return {
    network_id: networkId,
    site_id: siteId,
    network_depth: networkDepth,
    plugin_key: definition.key,
    status,
  };
}

function manifest(
  key: string,
  allowedScopes: PluginManifest['allowedScopes'] = ['platform', 'network', 'site'],
): PluginManifest {
  return {
    key,
    name: 'Test Plugin',
    summary: 'Test Plugin.',
    author: 'Platform Test Team',
    version: '1.0.0',
    hostApi: 1,
    allowedScopes,
    dependencies: [],
  };
}
