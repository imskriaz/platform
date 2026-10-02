import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { readFileSync } from 'node:fs';
import { lockActiveSite } from './active-site-lock.ts';

const tenant = { network_id: '1', site_id: '2' };
test('active Site lock uses exact bound tenant and returns only strict boolean results', async () => {
  for (const active of [true, false]) {
    const client = { query: async (sql: string, values: readonly unknown[]) => {
      assert.equal(sql, 'SELECT lock_active_site($1::BIGINT, $2::BIGINT) AS active');
      assert.deepEqual(values, ['1', '2']); return { rows: [{ active }] };
    } } as unknown as PoolClient;
    assert.equal(await lockActiveSite(client, tenant), active);
  }
  for (const rows of [[], [{ active: null }], [{ active: 'true' }], [{ active: true }, { active: false }]]) {
    await assert.rejects(lockActiveSite({ query: async () => ({ rows }) } as unknown as PoolClient, tenant), /invalid result/u);
  }
});
test('active Site lock cancellation and dependency failures fail closed and fresh retry recovers', async () => {
  let queries = 0; let failing = true;
  const controller = new AbortController();
  const client = { query: async () => {
    queries += 1; if (failing) throw new Error('lock timeout'); return { rows: [{ active: true }] };
  } } as unknown as PoolClient;
  controller.abort(new Error('cancelled'));
  await assert.rejects(lockActiveSite(client, tenant, controller.signal), /cancelled/u); assert.equal(queries, 0);
  await assert.rejects(lockActiveSite(client, tenant), /lock timeout/u);
  failing = false; assert.equal(await lockActiveSite(client, tenant), true);
  const late = new AbortController();
  await assert.rejects(lockActiveSite({ query: async () => {
    late.abort(new Error('cancelled after lock')); return { rows: [{ active: true }] };
  } } as unknown as PoolClient, tenant, late.signal), /cancelled after lock/u);
});
test('migration keeps exact context admission, safe definer settings, boolean projection and ordered read locks', () => {
  const sql = readFileSync(new URL('../../../db/migrations/00069_scoped_active_site_lock.sql', import.meta.url), 'utf8');
  assert.match(sql, /RETURNS BOOLEAN[\s\S]*SECURITY DEFINER[\s\S]*SET search_path = pg_catalog, public[\s\S]*SET row_security = off/u);
  assert.match(sql, /app_network_matches\(target_network_id\) IS NOT TRUE/u);
  assert.match(sql, /app_site_matches\(target_site_id\) IS NOT TRUE/u);
  assert.match(sql, /target_network_id <= 0 OR target_site_id <= 0/u);
  assert.ok(sql.indexOf('FOR SHARE OF network') < sql.indexOf('FOR SHARE OF site'));
  assert.doesNotMatch(sql, /app_is_platform_admin\(|FOR UPDATE|GRANT UPDATE/u);
  assert.match(sql, /REVOKE ALL ON FUNCTION lock_active_site\(BIGINT, BIGINT\) FROM PUBLIC/u);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION lock_active_site\(BIGINT, BIGINT\) TO app_runtime/u);
});
