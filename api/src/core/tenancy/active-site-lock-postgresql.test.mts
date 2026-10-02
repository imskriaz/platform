import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';

test('restricted active Site locks admit ordinary members and Site administrators without widening UPDATE RLS', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is required for active Site lock acceptance.', timeout: 30_000,
}, async () => {
  const client = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000, statement_timeout: 5000, lock_timeout: 1000 });
  const suffix = randomUUID().replaceAll('-', ''); let connected = false; let point = 0;
  async function scope(network = '', site = '', platform = false, siteAdmin = false) {
    await client.query(`SELECT set_config('app.network_id', $1, TRUE), set_config('app.site_id', $2, TRUE),
      set_config('app.is_platform_admin', $3, TRUE), set_config('app.is_network_admin', 'false', TRUE),
      set_config('app.is_site_admin', $4, TRUE)`, [network, site, String(platform), String(siteAdmin)]);
  }
  async function rejected(network: string | null, site: string | null, code: string) {
    const savepoint = `active_site_${++point}`; await client.query(`SAVEPOINT ${savepoint}`);
    try { await assert.rejects(client.query('SELECT lock_active_site($1::BIGINT, $2::BIGINT)', [network, site]),
      (error: unknown) => (error as { code?: string }).code === code); }
    finally { await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`); await client.query(`RELEASE SAVEPOINT ${savepoint}`); }
  }
  try {
    await client.connect(); connected = true; await client.query('BEGIN'); await client.query('SET LOCAL ROLE app_runtime');
    const ownership = await client.query<{ safe: boolean }>(`SELECT proc.prosecdef AND (owner.rolsuper OR owner.rolbypassrls) AS safe
      FROM pg_proc proc JOIN pg_roles owner ON owner.oid = proc.proowner
      WHERE proc.oid = 'public.lock_active_site(bigint,bigint)'::regprocedure`);
    assert.equal(ownership.rows[0]?.safe, true, 'Forced RLS lock helper must have a trusted bypass owner.');
    await scope('', '', true);
    const network = (await client.query<{ id: string }>(`INSERT INTO networks (name) VALUES ('Active Site lock') RETURNING id::TEXT`)).rows[0]!.id;
    const site = (await client.query<{ id: string }>(`INSERT INTO sites (network_id, name, url, is_primary, status)
      VALUES ($1, 'Active lock', $2, TRUE, 'public') RETURNING id::TEXT`, [network, `https://active-lock-${suffix}.example.test`])).rows[0]!.id;
    const inactiveSite = (await client.query<{ id: string }>(`INSERT INTO sites (network_id, name, url, is_primary, status)
      VALUES ($1, 'Inactive lock', $2, FALSE, 'inactive') RETURNING id::TEXT`, [network, `https://inactive-lock-${suffix}.example.test`])).rows[0]!.id;
    for (const siteAdmin of [false, true]) {
      await scope(network, site, false, siteAdmin);
      assert.equal((await client.query<{ active: boolean }>('SELECT lock_active_site($1, $2) AS active', [network, site])).rows[0]?.active, true);
      assert.equal((await client.query('UPDATE networks SET name = name WHERE id = $1', [network])).rowCount, 0);
      await rejected(network, (BigInt(site) + 1n).toString(), '42501');
      await rejected((BigInt(network) + 1n).toString(), site, '42501');
    }
    await scope('', '', true); await rejected(network, site, '42501');
    await scope(network, site, true); await rejected(network, inactiveSite, '42501');
    await scope(network, site, true);
    for (const invalid of [[null, site], [network, null], ['0', site], [network, '-1']]) await rejected(invalid[0]!, invalid[1]!, '22023');
    await client.query("UPDATE sites SET status = 'private' WHERE id = $1", [site]);
    assert.equal((await client.query<{ active: boolean }>('SELECT lock_active_site($1, $2) AS active', [network, site])).rows[0]?.active, true);
    await client.query("UPDATE networks SET status = 'inactive' WHERE id = $1", [network]);
    assert.equal((await client.query<{ active: boolean }>('SELECT lock_active_site($1, $2) AS active', [network, site])).rows[0]?.active, false);
    await client.query("UPDATE networks SET status = 'active' WHERE id = $1", [network]);
    await scope(network, inactiveSite);
    assert.equal((await client.query<{ active: boolean }>('SELECT lock_active_site($1, $2) AS active', [network, inactiveSite])).rows[0]?.active, false);
    const missing = '9223372036854775807';
    await scope(network, missing);
    assert.equal((await client.query<{ active: boolean }>('SELECT lock_active_site($1, $2) AS active', [network, missing])).rows[0]?.active, false);
    await scope(missing, site);
    assert.equal((await client.query<{ active: boolean }>('SELECT lock_active_site($1, $2) AS active', [missing, site])).rows[0]?.active, false);
  } finally {
    if (connected) { await client.query('ROLLBACK').catch(() => undefined); await client.end(); }
  }
});
