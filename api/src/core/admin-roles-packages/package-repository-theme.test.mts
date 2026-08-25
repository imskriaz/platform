import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { PostgreSQLAdminPackageRepository } from './package-repository.ts';
import { AdminPolicyConflictError } from './errors.ts';

test('enabling a theme serializes the scope and disables the prior exact-scope theme', async () => {
  const queries: Array<{ sql: string; values: readonly unknown[] }> = [];
  const client = {
    query: async (sql: string, values: readonly unknown[] = []) => {
      queries.push({ sql, values });
      if (sql.includes('SELECT network_id::TEXT') && !sql.includes('WITH ancestors')) {
        return { rows: [{ network_id: '7' }] };
      }
      if (sql.startsWith('SELECT id::TEXT')) return { rows: [] };
      return { rows: [], rowCount: 1 };
    },
  } as unknown as PoolClient;
  const repository = new PostgreSQLAdminPackageRepository(async (_context, operation) => operation(client));

  await repository.replaceStates(
    { scopeType: 'site', networkId: '7', siteId: '9' },
    [{
      scope: { scopeType: 'site', networkId: '7', siteId: '9' },
      packageKey: 'alumnicommons',
      packageType: 'theme',
      desiredState: 'enabled',
    }],
    'revision',
    [],
    {
      tenant: {} as never,
      actor: { userId: '2', networkId: '7', siteAdmin: true },
    },
  );

  assert.match(queries[0].sql, /pg_advisory_xact_lock_shared/u);
  assert.deepEqual(queries[0].values, ['packages:platform']);
  assert.match(queries[2].sql, /pg_advisory_xact_lock_shared/u);
  assert.deepEqual(queries[2].values, ['packages:network:7']);
  assert.match(queries[3].sql, /pg_advisory_xact_lock/u);
  assert.deepEqual(queries[3].values, ['packages:site:7:9']);
  assert.match(queries[5].sql, /package_type='theme'/u);
  assert.deepEqual(queries[5].values, ['7', '9', 'alumnicommons']);
  assert.match(queries.at(-1)!.sql, /INSERT INTO packages/u);
});

test('rejects a package write when locked lifecycle state changed after the caller read it', async () => {
  const writes: string[] = [];
  const client = {
    query: async (sql: string) => {
      if (sql.includes('FROM packages') && sql.includes('LIMIT 10001')) {
        return {
          rows: [{
            network_id: '7',
            site_id: '9',
            package_key: 'forms',
            package_type: 'module',
            status: 'enabled',
            updated_at: '2026-08-23 10:00:00+00',
          }],
        };
      }
      if (/\b(?:INSERT|UPDATE|DELETE)\b/u.test(sql)) writes.push(sql);
      return { rows: [], rowCount: 1 };
    },
  } as unknown as PoolClient;
  const repository = new PostgreSQLAdminPackageRepository(async (_context, operation) => operation(client));

  await assert.rejects(
    repository.replaceStates(
      { scopeType: 'site', networkId: '7', siteId: '9' },
      [{
        scope: { scopeType: 'site', networkId: '7', siteId: '9' },
        packageKey: 'forms',
        packageType: 'module',
        desiredState: 'disabled',
      }],
      'revision',
      [],
      { tenant: {} as never, actor: { userId: '2', networkId: '7', siteAdmin: true } },
    ),
    AdminPolicyConflictError,
  );
  assert.deepEqual(writes, []);
});
