import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseReportForbiddenError, DatabaseReportInputError, PlatformDatabaseReportService } from './database-report.ts';

const tenant = { network_id: '10', site_id: '20' } as never;

test('executes database inspection SQL in a bounded read-only transaction', async () => {
  const statements: string[] = [];
  let context: Record<string, unknown> | undefined;
  const service = new PlatformDatabaseReportService(async (value, operation) => {
    context = value;
    return operation({
      query: async (sql: string) => {
        statements.push(sql);
        if (sql.startsWith('SELECT * FROM')) return {
          command: 'SELECT',
          fields: [{ name: 'id' }],
          rows: [{ id: 1 }],
        };
        return { command: 'SET', fields: [], rows: [] };
      },
    } as never);
  });

  const result = await service.query(tenant, { userId: '7', platformAdmin: true }, 'SELECT id FROM users');

  assert.deepEqual(context, { networkId: '10', siteId: '20', userId: '7', platformAdmin: true });
  assert.equal(statements[0], 'SET TRANSACTION READ ONLY');
  assert.match(statements[2] ?? '', /^SELECT \* FROM \(SELECT id FROM users\) AS bounded_query LIMIT 501$/u);
  assert.deepEqual(result.columns, ['id']);
  assert.equal(result.row_count, 1);
  assert.equal(result.truncated, false);
});

test('rejects unsafe database inspection requests before opening a transaction', async () => {
  const service = new PlatformDatabaseReportService();
  await assert.rejects(service.query(tenant, { userId: '7', platformAdmin: true }, 'DELETE FROM users'), DatabaseReportInputError);
  await assert.rejects(service.query(tenant, { userId: '7' }, 'SELECT 1'), DatabaseReportForbiddenError);
  await assert.rejects(service.table(tenant, { userId: '7', platformAdmin: true }, 'users;DROP', 100, 0), DatabaseReportInputError);
});

test('reads table indexes from the PostgreSQL index catalog', async () => {
  const statements: string[] = [];
  const service = new PlatformDatabaseReportService(async (_context, operation) => operation({
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes('to_regclass')) return { rows: [{ exists: true }] };
      if (sql.includes('COUNT(*)::TEXT AS total')) return { rows: [{ total: '0' }] };
      return { rows: [] };
    },
  } as never));

  const result = await service.table(tenant, { userId: '7', platformAdmin: true }, 'users', 50, 0);

  assert.equal(result.table_name, 'users');
  assert.match(statements.find((sql) => sql.includes('pg_indexes')) ?? '', /JOIN pg_index index_meta/u);
  assert.match(statements.find((sql) => sql.includes('pg_policy')) ?? '', /\)::TEXT\[\] AS roles/u);
});
