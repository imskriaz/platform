import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { Client } from 'pg';
import { TenantResolver, UnknownSiteError } from './resolver.ts';

test('database resolution prefers a registered Platform, matches literal paths and refreshes inactive tenant state', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is required for tenant resolution acceptance.', timeout: 30_000,
}, async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5_000, statement_timeout: 5_000, lock_timeout: 1_000 });
  const origin = `https://tenant-resolution-${randomUUID().replaceAll('-', '')}.example.test`;
  let connected = false;
  try {
    await client.connect(); connected = true;
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query("SELECT set_config('app.is_platform_admin', 'true', TRUE)");
    const network = (await client.query<{ id: string }>(
      "INSERT INTO networks (name) VALUES ('Tenant resolution') RETURNING id::TEXT")).rows[0]!.id;
    const root = (await client.query<{ id: string }>(`INSERT INTO sites (network_id, name, url, is_primary, status)
      VALUES ($1, 'Root', $2, TRUE, 'public') RETURNING id::TEXT`, [network, origin])).rows[0]!.id;
    const child = (await client.query<{ id: string }>(`INSERT INTO sites (network_id, name, url, is_primary, status)
      VALUES ($1, 'Child', $2, FALSE, 'private') RETURNING id::TEXT`, [network, `${origin}/team_one`])).rows[0]!.id;
    const centralOrigin = origin.replace('tenant-resolution-', 'central-resolution-');
    const platform = (await client.query<{ id: string }>(`INSERT INTO sites (network_id, name, url, is_primary, status)
      VALUES ($1, 'Platform', $2, FALSE, 'public') RETURNING id::TEXT`, [network, centralOrigin])).rows[0]!.id;
    await client.query(`INSERT INTO site_meta (network_id, site_id, meta_key, value_kind, value_text, address_type)
      VALUES ($1, $2, 'url_alias.previous', 'text', $3, 'redirect')`, [network, child, `${origin}/old_team`]);
    await client.query("SELECT set_config('app.is_platform_admin', 'false', TRUE)");
    const resolver = new TenantResolver(client as never, { MULTISITE: 'true' });
    const centralEnvironment = { MULTISITE: 'true', PLATFORM_URL: centralOrigin };
    const central = new TenantResolver(client as never, centralEnvironment);
    assert.equal((await central.resolve(centralOrigin, '/admin/platform')).site_id, platform);
    centralEnvironment.MULTISITE = 'false';
    assert.equal((await central.resolve('https://unregistered.example.test', '/')).site_id, platform);
    const firstActive = (await client.query<{ site_id: string }>(`SELECT site_id FROM active_site_resolution
      WHERE address_type = 'primary' ORDER BY site_id::BIGINT LIMIT 1`)).rows[0]!.site_id;
    assert.notEqual(platform, firstActive, 'registered Platform preference must override the stable first Site');
    centralEnvironment.PLATFORM_URL = origin.replace('tenant-resolution-', 'independent-resolution-');
    assert.equal((await central.resolve(centralEnvironment.PLATFORM_URL, '/login')).site_id, firstActive);
    centralEnvironment.PLATFORM_URL = centralOrigin;
    await client.query("SELECT set_config('app.is_platform_admin', 'true', TRUE)");
    await client.query("UPDATE sites SET status = 'inactive' WHERE id = $1", [platform]);
    await client.query("SELECT set_config('app.is_platform_admin', 'false', TRUE)");
    assert.equal((await central.resolve(centralOrigin, '/login')).site_id, firstActive);
    await client.query("SELECT set_config('app.is_platform_admin', 'true', TRUE)");
    await client.query("UPDATE sites SET status = 'public' WHERE id = $1", [platform]);
    await client.query("SELECT set_config('app.is_platform_admin', 'false', TRUE)");
    assert.equal((await central.resolve(centralOrigin, '/login')).site_id, platform);
    assert.equal((await resolver.resolve(origin, '/team_one/posts')).site_id, child);
    assert.equal((await resolver.resolve(origin, '/teamXone/posts')).site_id, root);
    assert.equal((await resolver.resolve(origin, '/team_one-other/posts')).site_id, root);
    assert.equal((await resolver.resolve(origin, '/oldXteam/posts')).site_id, root);
    const redirect = await resolver.resolve(origin, '/old_team/posts');
    assert.equal(redirect.site_id, child);
    assert.equal(redirect.url, `${origin}/team_one`);
    assert.equal(redirect.path_prefix, '/old_team');
    assert.equal(redirect.address_type, 'redirect');
    await client.query("SELECT set_config('app.is_platform_admin', 'true', TRUE)");
    await client.query("UPDATE sites SET status = 'inactive' WHERE id = $1", [child]);
    await client.query("SELECT set_config('app.is_platform_admin', 'false', TRUE)");
    assert.equal((await resolver.resolve(origin, '/team_one/posts')).site_id, root);
    assert.equal((await resolver.resolve(origin, '/old_team/posts')).site_id, root);
    await client.query("SELECT set_config('app.is_platform_admin', 'true', TRUE)");
    await client.query("UPDATE networks SET status = 'inactive' WHERE id = $1", [network]);
    await client.query("SELECT set_config('app.is_platform_admin', 'false', TRUE)");
    await assert.rejects(resolver.resolve(origin, '/'), UnknownSiteError);
    await client.query("SELECT set_config('app.is_platform_admin', 'true', TRUE)");
    await client.query("UPDATE networks SET status = 'active' WHERE id = $1", [network]);
    await client.query("UPDATE sites SET status = 'private' WHERE id = $1", [child]);
    await client.query("SELECT set_config('app.is_platform_admin', 'false', TRUE)");
    assert.equal((await resolver.resolve(origin, '/team_one/posts')).site_id, child);
  } finally {
    if (connected) { await client.query('ROLLBACK').catch(() => undefined); await client.end(); }
  }
});
