import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { PostgreSQLAdminPackageRepository } from './package-repository.ts';

test('enabling a theme serializes the scope and disables the prior exact-scope theme', async () => {
  const queries: Array<{ sql: string; values: readonly unknown[] }> = [];
  const client = {
    query: async (sql: string, values: readonly unknown[] = []) => {
      queries.push({ sql, values });
      if (sql.startsWith('SELECT id::TEXT')) return { rows: [] };
      return { rows: [], rowCount: 1 };
    },
  } as unknown as PoolClient;
  const repository = new PostgreSQLAdminPackageRepository(async (_context, operation) => operation(client));

  await repository.replaceState(
    { scopeType: 'site', networkId: '7', siteId: '9' },
    'alumnicommons',
    'theme',
    'enabled',
    'revision',
    {
      tenant: {} as never,
      actor: { userId: '2', networkId: '7', siteAdmin: true },
    },
  );

  assert.match(queries[0].sql, /pg_advisory_xact_lock/u);
  assert.deepEqual(queries[0].values, ['theme:7:9']);
  assert.match(queries[1].sql, /package_type='theme'/u);
  assert.deepEqual(queries[1].values, ['7', '9', 'alumnicommons']);
  assert.match(queries.at(-1)!.sql, /INSERT INTO packages/u);
});
