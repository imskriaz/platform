import assert from 'node:assert/strict';
import test from 'node:test';
import { Client, type PoolClient } from 'pg';
import { DatabaseTableNotFoundError, PlatformDatabaseReportService } from './database-report.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

test('database diagnostics respect runtime table privileges without opening private guard tables', {
  skip: !process.env.DATABASE_URL,
  timeout: 30_000,
}, async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5_000, statement_timeout: 10_000 });
  await client.connect();
  try {
    await client.query('BEGIN READ ONLY');
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query("SELECT set_config('app.is_platform_admin','true',true)");
    const role = (await client.query('SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user')).rows[0];
    assert.deepEqual(role, { rolsuper: false, rolbypassrls: false });
    assert.equal((await client.query("SELECT has_table_privilege('public.form_submission_mutation_guard','SELECT') AS readable")).rows[0].readable, false);
    const service = new PlatformDatabaseReportService(async (_context, operation) => operation(client as unknown as PoolClient));
    const tenant = { network_id: '1', site_id: '1' } as TenantContext;
    const actor = { userId: '1', platformAdmin: true };
    const expected = (await client.query(`SELECT c.relname AS name,c.relrowsecurity AND c.relforcerowsecurity AS forced,
      (SELECT COUNT(*)::INTEGER FROM pg_index i WHERE i.indrelid=c.oid) AS indexes
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind IN ('r','p') AND has_table_privilege(c.oid,'SELECT')
        AND c.relname NOT IN ('schema_migrations','network_closure') ORDER BY c.relname`)).rows;
    const report = await service.read(tenant, actor);
    assert.equal(report.objects.table_count, expected.length);
    assert.equal(report.objects.index_count, expected.reduce((count, row) => count + row.indexes, 0));
    assert.equal(report.rls.tenant_table_count, expected.length);
    assert.equal(report.rls.forced_table_count, expected.filter(row => row.forced).length);
    assert.equal(report.rls.complete, expected.every(row => row.forced));
    assert.deepEqual(report.rls.items.map(row => row.table_name), expected.slice(0, 500).map(row => row.name));
    assert.equal(report.rls.page.total, expected.length);
    for (const name of ['schema_migrations', 'network_closure', 'form_submission_mutation_guard']) {
      await assert.rejects(service.table(tenant, actor, name, 25, 0), DatabaseTableNotFoundError);
    }
    const users = await service.table(tenant, actor, 'users', 25, 0);
    assert.equal(users.table_name, 'users');
    assert.ok(users.columns.some(column => column.name === 'password_hash'));
    assert.equal((await client.query("SELECT has_table_privilege('public.form_submission_mutation_guard','SELECT') AS readable")).rows[0].readable, false);
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
  }
});
