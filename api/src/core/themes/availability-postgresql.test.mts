import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import { replaceLifecycleState, readLifecycleRows } from '../scoped-lifecycle/postgresql.ts';

test('Theme availability permits multiple offers, selects only at Site scope and reverses without deleting state', {
  skip: !process.env.DATABASE_URL || process.env.PLATFORM_THEME_LAYOUT_TEST_DISPOSABLE !== '1', timeout: 120_000,
}, async () => {
  const fixture = await openPostgreSQLTestDatabase();
  const setup = fixture.owner;
  const owner = fixture.runtime;
  const storage = { table: 'themes', keyColumn: 'theme_key', exclusiveEnabled: true } as const;
  try {
    await setup.query('BEGIN');
    await setup.query("SELECT set_config('app.is_platform_admin','true',true)");
    const networkId = (await setup.query("INSERT INTO networks(name) VALUES('Theme availability acceptance') RETURNING id::TEXT")).rows[0].id as string;
    const siteId = (await setup.query("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Theme availability',$2,true,'public') RETURNING id::TEXT", [networkId, `https://themes-${randomUUID()}.example.test`])).rows[0].id as string;
    await setup.query('COMMIT');
    await owner.query('BEGIN');
    await owner.query('SET LOCAL ROLE app_runtime');
    await owner.query("SELECT set_config('app.is_platform_admin','true',true)");
    assert.equal((await owner.query("SELECT NOT rolsuper AND NOT rolbypassrls AS restricted FROM pg_roles WHERE rolname=current_user")).rows[0].restricted, true);
    const client = owner as unknown as PoolClient;
    const selected = async () => (await owner.query('SELECT effective_site_theme_key($1::BIGINT,$2::BIGINT) AS key', [networkId, siteId])).rows[0].key;
    for (const scope of [{ scopeType: 'platform' as const }, { scopeType: 'network' as const, networkId }]) {
      for (const key of ['community', 'twentytwentyfive']) await replaceLifecycleState(client, { scope, key, desiredState: 'enabled' }, storage);
      const rows = await readLifecycleRows(client, scope, storage);
      assert.equal(rows.filter((row) => row.networkId === (scope.scopeType === 'network' ? networkId : null) && row.siteId === null && row.status === 'enabled').length, 2);
    }
    assert.equal(await selected(), null, 'Availability must not implicitly choose a Theme');
    const scope = { scopeType: 'site' as const, networkId, siteId };
    for (const key of ['community', 'twentytwentyfive']) {
      await replaceLifecycleState(client, { scope, key, desiredState: 'enabled' }, storage);
      assert.equal(await selected(), key);
      const rows = await readLifecycleRows(client, scope, storage);
      assert.equal(rows.filter((row) => row.siteId === siteId && row.status === 'enabled').length, 1);
      assert.equal(rows.filter((row) => row.siteId === null && row.status === 'enabled').length, 4);
    }
    await owner.query('SAVEPOINT index_conflict');
    await assert.rejects(owner.query("UPDATE themes SET status='enabled' WHERE network_id=$1 AND site_id=$2", [networkId, siteId]), (error: unknown) => (error as {code: string}).code === '23505');
    await owner.query('ROLLBACK TO SAVEPOINT index_conflict');
    await replaceLifecycleState(client, { scope: {scopeType: 'network', networkId}, key: 'twentytwentyfive', desiredState: 'disabled' }, storage);
    assert.equal(await selected(), null, 'An explicit parent disable must block the selected Theme');
    await replaceLifecycleState(client, { scope: {scopeType: 'network', networkId}, key: 'twentytwentyfive', desiredState: 'enabled' }, storage);
    assert.equal(await selected(), 'twentytwentyfive');
    const sql = await readFile(new URL('../../../db/migrations/00103_theme_availability_scopes.sql', import.meta.url), 'utf8');
    await owner.query('COMMIT');
    await setup.query('BEGIN');
    await setup.query("SELECT set_config('app.is_platform_admin','true',true)");
    const [up, down] = sql.split('-- +migrate Down');
    await setup.query('SAVEPOINT incompatible_down');
    await assert.rejects(setup.query(down!), /Restore at most one enabled Theme/u);
    await setup.query('ROLLBACK TO SAVEPOINT incompatible_down');
    assert.equal(await selected(), 'twentytwentyfive');
    await replaceLifecycleState(setup as unknown as PoolClient, { scope: {scopeType: 'platform'}, key: 'community', desiredState: 'disabled' }, storage);
    await replaceLifecycleState(setup as unknown as PoolClient, { scope: {scopeType: 'network', networkId}, key: 'community', desiredState: 'disabled' }, storage);
    await setup.query(down!); await setup.query(up!);
    assert.equal((await setup.query('SELECT effective_site_theme_key($1::BIGINT,$2::BIGINT) AS key',[networkId,siteId])).rows[0].key, 'twentytwentyfive');
    await setup.query('ROLLBACK');
  } finally {
    await owner.query('ROLLBACK').catch(() => {});
    await setup.query('ROLLBACK').catch(() => {});
    await fixture.close();
  }
});
