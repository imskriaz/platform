import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { Client } from 'pg';
import { activeSiteHost } from './host-admission.ts';

test('database host admission follows primary/alias/redirect edits and active Site/Network state', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is required for host admission acceptance.', timeout: 30_000,
}, async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000, statement_timeout: 5000, lock_timeout: 1000 });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query("SELECT set_config('app.is_platform_admin','true',true)");
    const suffix = randomUUID().replaceAll('-', '');
    const host = `host-${suffix}.example.test`;
    const alias = `alias-${suffix}.example.test`;
    const redirect = `redirect-${suffix}.example.test`;
    const network = (await client.query("INSERT INTO networks(name) VALUES('Host admission') RETURNING id::TEXT")).rows[0].id;
    const site = (await client.query("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Host admission',$2,false,'private') RETURNING id::TEXT", [network, `https://${host}:8443/community`])).rows[0].id;
    await client.query(`INSERT INTO site_meta(network_id,site_id,meta_key,value_kind,value_text,address_type) VALUES
      ($1,$2,'url_alias.host-test','text',$3,'alias'), ($1,$2,'url_alias.redirect-test','text',$4,'redirect')`, [network, site, `https://${alias}/members`, `https://${redirect}/previous`]);
    await client.query("SELECT set_config('app.is_platform_admin','false',true)");
    for (const hostname of [host, alias, redirect]) assert.equal(await activeSiteHost(hostname, client as never), true);
    for (const hostname of [`foreign.${host}`, `${host}.evil.test`, `missing-${suffix}.example.test`]) assert.equal(await activeSiteHost(hostname, client as never), false);
    await client.query("SELECT set_config('app.is_platform_admin','true',true)");
    await client.query("DELETE FROM site_meta WHERE site_id=$1 AND meta_key='url_alias.host-test'", [site]);
    await client.query('UPDATE sites SET url=$2 WHERE id=$1', [site, `https://changed-${host}`]);
    await client.query("SELECT set_config('app.is_platform_admin','false',true)");
    assert.equal(await activeSiteHost(alias, client as never), false);
    assert.equal(await activeSiteHost(host, client as never), false);
    assert.equal(await activeSiteHost(`changed-${host}`, client as never), true);
    await client.query("SELECT set_config('app.is_platform_admin','true',true)");
    await client.query("UPDATE sites SET status='inactive' WHERE id=$1", [site]);
    await client.query("SELECT set_config('app.is_platform_admin','false',true)");
    assert.equal(await activeSiteHost(redirect, client as never), false);
    await client.query("SELECT set_config('app.is_platform_admin','true',true)");
    await client.query("UPDATE sites SET status='public' WHERE id=$1", [site]);
    await client.query("UPDATE networks SET status='inactive' WHERE id=$1", [network]);
    await client.query("SELECT set_config('app.is_platform_admin','false',true)");
    assert.equal(await activeSiteHost(redirect, client as never), false);
    await client.query("SELECT set_config('app.is_platform_admin','true',true)");
    await client.query("UPDATE networks SET status='active' WHERE id=$1", [network]);
    await client.query("SELECT set_config('app.is_platform_admin','false',true)");
    assert.equal(await activeSiteHost(redirect, client as never), true);
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
  }
});
