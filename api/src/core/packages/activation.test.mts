import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { PostgreSQLPackageActivationRepository } from './activation.ts';

test('module activation prefers a Network enable over a Site disable', async () => {
  const queries: { sql: string; values: readonly unknown[] }[] = [];
  const repository = new PostgreSQLPackageActivationRepository();
  const enabled = await repository.enabled(
    { network_id: '7', site_id: '9' },
    'forms',
    'module',
    fakeClient('enabled', 'disabled', queries),
  );
  assert.equal(enabled, true);
  assert.deepEqual(queries[0].values, ['7', '9', 'forms', 'module']);
});

test('a Site enable activates a module without a Network row', async () => {
  const repository = new PostgreSQLPackageActivationRepository();
  const enabled = await repository.enabled(
    { network_id: '7', site_id: '9' },
    'forms',
    'module',
    fakeClient(null, 'enabled'),
  );
  assert.equal(enabled, true);
});

test('missing activation fails closed', async () => {
  const repository = new PostgreSQLPackageActivationRepository();
  const enabled = await repository.enabled(
    { network_id: '7', site_id: '9' },
    'forms',
    'module',
    fakeClient(null, null),
  );
  assert.equal(enabled, false);
});

function fakeClient(
  networkStatus: string | null,
  siteStatus: string | null,
  queries: { sql: string; values: readonly unknown[] }[] = [],
): PoolClient {
  return {
    query: async (sql: string, values: readonly unknown[]) => {
      queries.push({ sql, values });
      return {
        rows: [
          ...(networkStatus === null ? [] : [{ network_id: '7', site_id: null, network_depth: 0, status: networkStatus }]),
          ...(siteStatus === null ? [] : [{ network_id: '7', site_id: '9', network_depth: 0, status: siteStatus }]),
        ],
      };
    },
  } as unknown as PoolClient;
}
