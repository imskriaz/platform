import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import type { PackageManifest } from '../admin-roles-packages/types.ts';
import { PostgreSQLPackageActivationRepository } from './activation.ts';

test('a Site disable overrides a Network-enabled module', async () => {
  const queries: { sql: string; values: readonly unknown[] }[] = [];
  const definition = manifest('forms', 'module');
  const repository = new PostgreSQLPackageActivationRepository([definition]);
  const enabled = await repository.enabled(
    siteScope,
    definition,
    fakeClient(definition, 'enabled', 'disabled', queries),
  );
  assert.equal(enabled, false);
  assert.deepEqual(queries.map((query) => query.values), [
    ['packages:platform'],
    ['7'],
    ['packages:network:7'],
    ['packages:site:7:9'],
    ['7', '9', ['forms']],
  ]);
});

test('nearest-scope precedence is shared by every package type', async () => {
  for (const packageType of ['module', 'theme', 'language'] as const) {
    const definition = manifest(`sample-${packageType}`, packageType);
    const repository = new PostgreSQLPackageActivationRepository([definition]);
    const enabled = await repository.enabled(
      siteScope,
      definition,
      fakeClient(definition, 'disabled', 'enabled', [], 'enabled'),
    );
    assert.equal(enabled, true, packageType);
  }
});

test('a Site enable activates a module without a Network row', async () => {
  const definition = manifest('forms', 'module');
  const repository = new PostgreSQLPackageActivationRepository([definition]);
  const enabled = await repository.enabled(
    siteScope,
    definition,
    fakeClient(definition, null, 'enabled'),
  );
  assert.equal(enabled, true);
});

test('a Network disable overrides a Platform-enabled module', async () => {
  const definition = manifest('forms', 'module');
  const repository = new PostgreSQLPackageActivationRepository([definition]);
  const enabled = await repository.enabled(
    { scopeType: 'network', networkId: '7' },
    definition,
    fakeClient(definition, 'disabled', null, [], 'enabled'),
  );
  assert.equal(enabled, false);
});

test('a Platform enable applies when lower scopes inherit', async () => {
  const definition = manifest('forms', 'module');
  const repository = new PostgreSQLPackageActivationRepository([definition]);
  const enabled = await repository.enabled(
    { scopeType: 'platform' },
    definition,
    fakeClient(definition, null, null, [], 'enabled'),
  );
  assert.equal(enabled, true);
});

test('rows at scopes the manifest disallows do not affect runtime activation', async () => {
  const definition = manifest('memberships', 'module', ['network']);
  const repository = new PostgreSQLPackageActivationRepository([definition]);
  const enabled = await repository.enabled(
    siteScope,
    definition,
    fakeClient(definition, 'enabled', 'disabled', [], 'disabled'),
  );
  assert.equal(enabled, true);
});

test('missing activation fails closed', async () => {
  const definition = manifest('forms', 'module');
  const repository = new PostgreSQLPackageActivationRepository([definition]);
  const enabled = await repository.enabled(
    siteScope,
    definition,
    fakeClient(definition, null, null),
  );
  assert.equal(enabled, false);
});

test('an enabled package fails closed when its dependency is disabled', async () => {
  const profile = manifest('profile', 'module', ['platform', 'network']);
  const memberships = {
    ...manifest('memberships', 'module', ['network']),
    dependencies: [{ key: profile.key, version: profile.version }],
  };
  const repository = new PostgreSQLPackageActivationRepository([profile, memberships]);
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

const siteScope = { scopeType: 'site', networkId: '7', siteId: '9' } as const;

function fakeClient(
  definition: PackageManifest,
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
  definition: PackageManifest,
  networkId: string | null,
  siteId: string | null,
  networkDepth: number | null,
  status: string,
) {
  return {
    network_id: networkId,
    site_id: siteId,
    network_depth: networkDepth,
    package_key: definition.key,
    package_type: definition.type,
    status,
  };
}

function manifest(
  key: string,
  type: PackageManifest['type'],
  allowedScopes: PackageManifest['allowedScopes'] = ['platform', 'network', 'site'],
): PackageManifest {
  return {
    key,
    type,
    name: 'Test package',
    summary: 'Test package.',
    version: '1.0.0',
    hostApi: 1,
    allowedScopes,
  };
}
