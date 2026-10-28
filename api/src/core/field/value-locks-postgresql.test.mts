import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { fieldValueLockIdentity } from '@platform/field';
import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import { PostgreSQLFieldValueLocks } from './value-locks.ts';

test('PostgreSQL first-save history enforces RLS, server timestamps and owner lifecycle cleanup', {
  skip: process.env.DATABASE_URL ? false : 'PostgreSQL is required for first-save history acceptance.', timeout: 45_000,
}, async () => {
  const fixture = await openPostgreSQLTestDatabase(); const client = fixture.runtime;
  const locks = new PostgreSQLFieldValueLocks(); let sequence = 0;
  const authority = async (user: string, network: string, site: string, admin = false) => {
    await client.query("SELECT set_config('app.user_id',$1,true),set_config('app.network_id',$2,true),set_config('app.site_id',$3,true),set_config('app.is_platform_admin',$4,true),set_config('app.is_network_admin','false',true),set_config('app.is_site_admin','false',true)", [user, network, site, String(admin)]);
  };
  const denied = async (operation: () => Promise<unknown>) => {
    const point = 'denied_' + (++sequence); await client.query('SAVEPOINT ' + point);
    await assert.rejects(operation);
    await client.query('ROLLBACK TO SAVEPOINT ' + point); await client.query('RELEASE SAVEPOINT ' + point);
  };
  try {
    await client.query('BEGIN'); await client.query('SET LOCAL ROLE app_runtime');
    await authority('', '', '', true);
    const suffix = randomUUID();
    const network = (await client.query("INSERT INTO networks(name) VALUES('Field locks') RETURNING id::TEXT")).rows[0].id;
    const site = (await client.query("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Field locks',$2,true,'public') RETURNING id::TEXT", [network, 'https://locks-' + suffix + '.example.test'])).rows[0].id;
    const otherSite = (await client.query("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Other Site',$2,false,'public') RETURNING id::TEXT", [network, 'https://locks-other-' + suffix + '.example.test'])).rows[0].id;
    const user = (await client.query("INSERT INTO users(email,display_name) VALUES($1,'Lock owner') RETURNING id::TEXT", ['locks-' + suffix + '@example.test'])).rows[0].id;
    const other = (await client.query("INSERT INTO users(email,display_name) VALUES($1,'Other owner') RETURNING id::TEXT", ['locks-other-' + suffix + '@example.test'])).rows[0].id;
    await client.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES($1,$2,$2::BIGINT::TEXT,'member','active',NOW()),($1,$3,$3::BIGINT::TEXT,'member','active',NOW())", [network, user, other]);
    await authority(user, network, site, true);
    const createField = async (context: string, scoped: boolean) => {
      const root = (await client.query("INSERT INTO field_groups(network_id,site_id,context_key,schema_key,group_key,label) VALUES($1,$2,$3,'page',$3,'Field locks') RETURNING id::TEXT", [scoped ? network : null, scoped ? site : null, context])).rows[0].id;
      const field = (await client.query("INSERT INTO fields(field_group_id,root_group_id,field_key,label,field_type,value_kind) VALUES($1,$1,'name','Name','text','text') RETURNING id::TEXT", [root])).rows[0].id;
      return { root, field };
    };
    const profile = await createField('profile', false);
    const extra = (await client.query("INSERT INTO fields(field_group_id,root_group_id,field_key,label,field_type,value_kind) VALUES($1,$1,'extra','Extra','text','text') RETURNING id::TEXT", [profile.root])).rows[0].id;
    const postField = await createField('post', true);
    const formField = await createField('form', true);
    const post = (await client.query("INSERT INTO post(network_id,site_id,author_user_id,post_type,locale,title,slug) VALUES($1,$2,$3,'page','en','Field locks',$4) RETURNING id::TEXT", [network, site, user, 'locks-' + suffix])).rows[0].id;
    const form = (await client.query("INSERT INTO form(network_id,site_id,field_group_id,created_by_user_id,name,status) VALUES($1,$2,$3,$4,'Field locks','published') RETURNING id::TEXT", [network, site, formField.root, user])).rows[0].id;
    const hash = createHash('sha256').update(suffix).digest();
    await client.query("INSERT INTO form_draft(network_id,site_id,form_id,draft_key_hash,draft_revision,version,draft_answers,owner_user_id,expires_at) VALUES($1,$2,$3,$4,$5,$5,'[]',$6,clock_timestamp()+INTERVAL '1 hour')", [network, site, form, hash, 'A'.repeat(43), user]);
    await authority(user, network, site);
    const owner = { context: 'profile' as const, resourceKey: user, userId: user };
    const answer = (id: string) => [{ field_id: id, field_key: 'name', occurrence_path: [], value_kind: 'text' as const, value: 'Saved' }];
    await locks.record(client as unknown as PoolClient, owner, answer(profile.field));
    const first = await locks.snapshot(client as unknown as PoolClient, owner, []);
    assert.ok(first.first_saved[fieldValueLockIdentity(profile.field, [])]! <= first.now);
    await locks.record(client as unknown as PoolClient, owner, answer(profile.field));
    assert.deepEqual((await locks.snapshot(client as unknown as PoolClient, owner, [])).first_saved, first.first_saved);
    await denied(() => client.query("UPDATE field_value_lock SET first_saved_at='2000-01-01'"));
    await client.query("INSERT INTO field_value_lock(context_key,resource_key,owner_user_id,field_id,first_saved_at) VALUES('profile',$1::TEXT,$1::BIGINT,$2::BIGINT,'2000-01-01')", [user, extra]);
    assert.equal((await client.query("SELECT first_saved_at > clock_timestamp()-INTERVAL '1 minute' AS server_clock FROM field_value_lock WHERE field_id=$1", [extra])).rows[0].server_clock, true);
    await authority(other, network, site);
    assert.equal((await client.query('SELECT * FROM field_value_lock')).rowCount, 0);
    await denied(() => client.query("INSERT INTO field_value_lock(context_key,resource_key,owner_user_id,field_id) VALUES('profile',$1::TEXT,$1::BIGINT,$2::BIGINT)", [user, profile.field]));
    await authority(user, network, site);
    const postOwner = { context: 'post' as const, resourceKey: post, userId: user, networkId: network, siteId: site };
    const draftOwner = { context: 'form_draft' as const, resourceKey: hash.toString('hex'), userId: user, networkId: network, siteId: site };
    await locks.record(client as unknown as PoolClient, postOwner, answer(postField.field));
    await locks.record(client as unknown as PoolClient, draftOwner, answer(formField.field));
    await authority(user, network, otherSite);
    assert.equal((await client.query("SELECT * FROM field_value_lock WHERE context_key<>'profile'")).rowCount, 0);
    await authority(user, network, site);
    await client.query('DELETE FROM form_draft WHERE draft_key_hash=$1', [hash]);
    assert.deepEqual((await locks.snapshot(client as unknown as PoolClient, draftOwner, [])).first_saved, {});
    await authority(user, network, site, true);
    await client.query('DELETE FROM post WHERE id=$1', [post]);
    await authority(user, network, site);
    assert.deepEqual((await locks.snapshot(client as unknown as PoolClient, postOwner, [])).first_saved, {});
    await locks.erase(client as unknown as PoolClient, owner);
    assert.deepEqual((await locks.snapshot(client as unknown as PoolClient, owner, [])).first_saved, {});
    const flags = (await client.query("SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE oid='field_value_lock'::REGCLASS")).rows[0];
    assert.deepEqual(flags, { relrowsecurity: true, relforcerowsecurity: true });
  } finally { await client.query('ROLLBACK').catch(() => undefined); await fixture.close(); }
});
