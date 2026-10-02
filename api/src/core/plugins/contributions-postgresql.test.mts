import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';

test('restricted contribution references preserve role decisions and Post cleanup through quarantine and release changes', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is required for contribution acceptance.', timeout: 30_000,
}, async () => {
  const client = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000, statement_timeout: 5000, lock_timeout: 1000 });
  const suffix = randomUUID().replaceAll('-', '').slice(0, 12); const owner = `contrib-${suffix}`;
  const postType = `${owner}.note`; const roleKey = `${owner}.reviewer`;
  const declaration = { postTypes: [{ key: postType, capabilityKey: `${owner}.notes` }], roles: [{ key: roleKey, scopes: ['site'] }] };
  let connected = false; let point = 0;
  async function reject(sql: string, values: unknown[], constraint?: string) {
    const savepoint = `contrib_${++point}`; await client.query(`SAVEPOINT ${savepoint}`);
    try { await assert.rejects(client.query(sql, values), (error: unknown) => {
      const detail = error as { code?: string; constraint?: string };
      return detail.code === '23514' && (!constraint || detail.constraint === constraint);
    }); } finally { await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`); await client.query(`RELEASE SAVEPOINT ${savepoint}`); }
  }
  try {
    await client.connect(); connected = true; await client.query('BEGIN'); await client.query('SET LOCAL ROLE app_runtime');
    await client.query("SELECT set_config('app.is_platform_admin','true',true)");
    const userId = (await client.query<{ id: string }>("INSERT INTO users(email,display_name) VALUES($1,'Contribution fixture') RETURNING id::TEXT", [`${owner}@example.test`])).rows[0]!.id;
    const networkId = (await client.query<{ id: string }>("INSERT INTO networks(name) VALUES('Contribution fixture') RETURNING id::TEXT")).rows[0]!.id;
    const siteId = (await client.query<{ id: string }>("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1::BIGINT,'Contribution fixture',$2,true,'public') RETURNING id::TEXT", [networkId, `https://${owner}.example.test`])).rows[0]!.id;
    await client.query('INSERT INTO plugin_installations(plugin_key,marketplace_slug) VALUES($1,$1)', [owner]);
    const releaseId = (await client.query<{ id: string }>(`INSERT INTO plugin_installation_releases(plugin_key,marketplace_release_id,version,artifact_object_key,artifact_sha256,manifest,state,installed_by_user_id,activated_at)
      VALUES($1,$2,'1.0.0',$3,$4,$5::JSONB,'active',$6::BIGINT,NOW()) RETURNING id::TEXT`, [owner,
      BigInt(`0x${randomUUID().replaceAll('-','').slice(0,30)}`).toString(), `aa/${'a'.repeat(62)}`, 'a'.repeat(64), JSON.stringify({ contributions: declaration }), userId])).rows[0]!.id;
    const roleId = (await client.query<{ id: string }>(`INSERT INTO roles(scope_type,network_id,site_id,role_key,definition_state,plugin_owner)
      VALUES('site',$1::BIGINT,$2::BIGINT,$3,'defined',$4) RETURNING id::TEXT`, [networkId,siteId,roleKey,owner])).rows[0]!.id;
    await reject('UPDATE roles SET is_default=true WHERE id=$1::BIGINT',[roleId]);
    await reject("UPDATE roles SET name='Changed' WHERE id=$1::BIGINT",[roleId]);
    await reject('UPDATE roles SET plugin_owner=NULL WHERE id=$1::BIGINT',[roleId]);
    const postId = (await client.query<{ id: string }>(`INSERT INTO post(network_id,site_id,author_user_id,post_type,locale,title,slug)
      VALUES($1::BIGINT,$2::BIGINT,$3::BIGINT,$4,'en','Note','note') RETURNING id::TEXT`,[networkId,siteId,userId,postType])).rows[0]!.id;
    const lifecycle=new Client({connectionString:process.env.MIGRATION_DATABASE_URL??process.env.DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:5000,lock_timeout:250});
    let lifecycleConnected=false;
    try {
      await lifecycle.connect(); lifecycleConnected=true; await lifecycle.query('BEGIN'); await lifecycle.query('SET LOCAL ROLE app_runtime');
      await assert.rejects(lifecycle.query('SELECT pg_advisory_xact_lock(hashtextextended($1::TEXT,0))',[`plugin-installation:${owner}`]),(error:unknown)=>(error as {code?:string}).code==='55P03');
    } finally {if(lifecycleConnected){await lifecycle.query('ROLLBACK').catch(()=>undefined);await lifecycle.end();}}
    await reject("UPDATE plugin_installation_releases SET manifest='{}'::JSONB WHERE id=$1::BIGINT",[releaseId],'plugin_contribution_references');
    await reject("UPDATE plugin_installation_releases SET manifest=jsonb_set(manifest,'{contributions,postTypes,0,capabilityKey}',to_jsonb('core.posts'::TEXT)) WHERE id=$1::BIGINT",[releaseId],'plugin_contribution_references');
    await reject('UPDATE plugin_installations SET removal_requested_at=NOW() WHERE plugin_key=$1',[owner],'plugin_contribution_references');
    await client.query("UPDATE plugin_installation_releases SET state='quarantined',quarantined_at=NOW(),diagnostic_code='fixture.quarantine' WHERE id=$1::BIGINT",[releaseId]);
    await reject(`INSERT INTO post(network_id,site_id,post_type,locale,title,slug) VALUES($1::BIGINT,$2::BIGINT,$3,'en','New','new')`,[networkId,siteId,postType]);
    const previousGeneration=(await client.query<{activation_generation:string}>('SELECT activation_generation::TEXT FROM plugin_installation_releases WHERE id=$1::BIGINT',[releaseId])).rows[0]!.activation_generation;
    await client.query("UPDATE plugin_installation_releases SET state='active',quarantined_at=NULL,diagnostic_code=NULL WHERE id=$1::BIGINT",[releaseId]);
    const currentGeneration=(await client.query<{activation_generation:string}>('SELECT activation_generation::TEXT FROM plugin_installation_releases WHERE id=$1::BIGINT',[releaseId])).rows[0]!.activation_generation;
    assert.notEqual(currentGeneration,previousGeneration);
    await client.query("UPDATE plugin_installation_releases SET state='quarantined',quarantined_at=NOW(),diagnostic_code='fixture.quarantine' WHERE id=$1::BIGINT",[releaseId]);
    await client.query("UPDATE post SET status='archived' WHERE id=$1::BIGINT",[postId]);
    await client.query('DELETE FROM post WHERE id=$1::BIGINT',[postId]);
    await client.query('DELETE FROM roles WHERE id=$1::BIGINT',[roleId]);
    await client.query('UPDATE plugin_installations SET removal_requested_at=NOW() WHERE plugin_key=$1',[owner]);
    assert.equal((await client.query('SELECT 1 FROM post WHERE id=$1::BIGINT',[postId])).rowCount,0);
  } finally { if (connected) { await client.query('ROLLBACK').catch(()=>undefined); await client.end(); } }
});
