import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DatabaseReportForbiddenError, DatabaseReportInputError, DatabaseTableNotFoundError, PlatformDatabaseReportService } from './database-report.ts';

const tenant = { network_id: '10', site_id: '20' } as never;

test('rejects unsafe database inspection requests before opening a transaction', async () => {
  const service = new PlatformDatabaseReportService();
  await assert.rejects(service.table(tenant, { userId: '7' }, 'users', 100, 0), DatabaseReportForbiddenError);
  await assert.rejects(service.table(tenant, { userId: '7', platformAdmin: true }, 'users;DROP', 100, 0), DatabaseReportInputError);
});

test('reads table indexes from the PostgreSQL index catalog', async () => {
  const statements: string[] = [];
  const service = new PlatformDatabaseReportService(async (_context, operation) => operation({
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes('FROM pg_class AS table_entry')) return { rows: [{ exists: true }] };
      if (sql.includes('COUNT(*)::TEXT AS total')) return { rows: [{ total: '0' }] };
      return { rows: [] };
    },
  } as never));

  const result = await service.table(tenant, { userId: '7', platformAdmin: true }, 'users', 50, 0);

  assert.equal(result.table_name, 'users');
  assert.match(statements.find((sql) => sql.includes('pg_indexes')) ?? '', /JOIN pg_index index_meta/u);
  assert.match(statements.find((sql) => sql.includes('pg_policy')) ?? '', /\)::TEXT\[\] AS roles/u);
});

test('uses the dedicated read-only transaction runner by default', () => {
  const source = readFileSync(new URL('database-report.ts', import.meta.url), 'utf8');
  assert.match(source, /constructor\(runTransaction: TransactionRunner = withReadOnlyTransaction\)/u);
  assert.doesNotMatch(source, /client\.query\('SET TRANSACTION READ ONLY'\)/u);
  assert.match(source, /relname NOT IN \('schema_migrations',\s*'network_closure'\)/u);
});

test('inaccessible tables stop before metadata or row inspection', async () => {
  const statements: string[] = [];
  const service = new PlatformDatabaseReportService(async (_context, operation) => operation({
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes('FROM pg_class AS table_entry')) return { rows: [{ exists: false }] };
      assert.equal(statements.length, 1, 'Only the bounded timeout precedes table admission.');
      return { rows: [] };
    },
  } as never));
  await assert.rejects(service.table(tenant, { userId: '7', platformAdmin: true }, 'form_submission_mutation_guard', 50, 0), DatabaseTableNotFoundError);
  assert.equal(statements.length, 2);
});

test('redacts direct authentication secrets in the SQL projection', async () => {
  for (const [tableName, secretColumn] of [
    ['users', 'password_hash'],
    ['user_session', 'token_hash'],
    ['otp', 'code_hash'],
  ] as const) {
    const statements: string[] = [];
    const service = tableService(statements, [
      { name: 'id', data_type: 'bigint', nullable: false, primary_key: true, default: null },
      { name: secretColumn, data_type: 'text', nullable: false, primary_key: false, default: null },
    ]);

    await service.table(tenant, { userId: '7', platformAdmin: true }, tableName, 50, 0);

    const rowQuery = statements.find((sql) => sql.startsWith('SELECT "id",')) ?? '';
    assert.match(rowQuery, new RegExp(`'\\[redacted\\]'::TEXT AS "${secretColumn}"`, 'u'));
  }
});

test('fails closed for newly added secret-shaped columns', async () => {
  const statements: string[] = [];
  const service = tableService(statements, [
    { name: 'id', data_type: 'bigint', nullable: false, primary_key: true, default: null },
    { name: 'provider_api_key_ciphertext', data_type: 'text', nullable: false, primary_key: false, default: null },
  ]);

  await service.table(tenant, { userId: '7', platformAdmin: true }, 'future_provider', 50, 0);

  const rowQuery = statements.find((sql) => sql.startsWith('SELECT "id",')) ?? '';
  assert.match(rowQuery, /'\[redacted\]'::TEXT AS "provider_api_key_ciphertext"/u);
});

test('redacts channel credentials, managed state, and encrypted notification payloads', async () => {
  for (const [tableName, condition] of [
    ['channel_meta', "meta_key = 'credential_ciphertext' OR meta_key LIKE 'state.%'"],
    ['notification_meta', "meta_key = 'delivery_payload'"],
  ] as const) {
    const statements: string[] = [];
    const service = tableService(statements, [
      { name: 'meta_key', data_type: 'text', nullable: false, primary_key: false, default: null },
      { name: 'value_text', data_type: 'text', nullable: true, primary_key: false, default: null },
      { name: 'value_json', data_type: 'jsonb', nullable: true, primary_key: false, default: null },
    ]);

    await service.table(tenant, { userId: '7', platformAdmin: true }, tableName, 50, 0);

    const rowQuery = statements.find((sql) => sql.startsWith('SELECT "meta_key",')) ?? '';
    assert.match(rowQuery, new RegExp(`CASE WHEN ${escapeRegExp(condition)} THEN '\\[redacted\\]' ELSE "value_text" END`, 'u'));
    assert.match(rowQuery, new RegExp(`CASE WHEN ${escapeRegExp(condition)} THEN NULL ELSE "value_json" END`, 'u'));
  }
});

function tableService(statements: string[], columns: Record<string, unknown>[]) {
  return new PlatformDatabaseReportService(async (_context, operation) => operation({
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes('FROM pg_class AS table_entry')) return { rows: [{ exists: true }] };
      if (sql.includes('information_schema.columns')) return { rows: columns };
      if (sql.includes('COUNT(*)::TEXT AS total')) return { rows: [{ total: '0' }] };
      return { rows: [] };
    },
  } as never));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}
