import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { Client, type PoolClient } from 'pg';
import { createPostCommandKey, postCreationCommandPolicy } from '@platform/api-client/post-creation-command';
import { PostgresAdminPostRepository } from './repository.ts';
import { currentSiteRequester } from '../auth/current-requester.ts';
import { AdminContentCapacityError, AdminContentConflictError, AdminContentNotFoundError } from './errors.ts';
import type { AdminTransactionRunner, PostMutationInput } from './types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

test('durable Post creation serializes duplicate clients and recovers rollback, quota and deleted results', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL required for Post creation acceptance', timeout: 60_000,
}, async () => {
  const connectionString = process.env.DATABASE_URL;
  const options = { connectionString, connectionTimeoutMillis: 5_000, statement_timeout: 10_000, lock_timeout: 5_000 };
  const owner = new Client({ ...options, connectionString: process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL });
  await owner.connect();
  const suffix = randomUUID().replaceAll('-', '');
  let network = '', user = '';
  try {
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.is_platform_admin','true',true)");
    user = (await owner.query<{ id: string }>("INSERT INTO users(email,display_name) VALUES ($1,'Creation recovery') RETURNING id::TEXT", [`creation-${suffix}@example.test`])).rows[0]!.id;
    network = (await owner.query<{ id: string }>("INSERT INTO networks(name) VALUES ('Creation recovery') RETURNING id::TEXT")).rows[0]!.id;
    const site = (await owner.query<{ id: string }>("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES ($1,'Creation recovery',$2,true,'public') RETURNING id::TEXT", [network, `https://creation-${suffix}.example.test`])).rows[0]!.id;
    await owner.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES ($1,$2,$3,'network_admin','active',NOW())", [network, user, `creation-${suffix}`]);
    await owner.query('COMMIT');
    const tenant = { network_id: network, site_id: site } as TenantContext;
    const run = (failCommand = false): AdminTransactionRunner => async (context, operation) => {
      const client = new Client(options); await client.connect();
      try {
        await client.query('BEGIN'); await client.query('SET LOCAL ROLE app_runtime');
        await client.query("SELECT set_config('app.network_id',$1,true),set_config('app.site_id',$2,true),set_config('app.user_id',$3,true)", [context.networkId, context.siteId, context.userId]);
        const guarded = failCommand ? new Proxy(client, { get(target, key) {
          if (key === 'query') return (statement: string, values?: unknown[]) => {
            if (statement.includes('INSERT INTO post_creation_command')) throw Object.assign(new Error('Injected storage exhaustion'), { code: '53100' });
            return target.query(statement, values);
          };
          const value = Reflect.get(target, key); return typeof value === 'function' ? value.bind(target) : value;
        } }) : client;
        const result = await operation(guarded as unknown as PoolClient);
        await client.query('COMMIT'); return result;
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { await client.end(); }
    };
    const authorize = async (client: PoolClient) => {
      const { current } = await currentSiteRequester(client, tenant, { userId: user, networkId: network, platformAdmin: false, networkAdmin: false }, () => new Error('Requester forbidden.'));
      assert.equal(current.networkAdmin, true);
      assert.equal((await client.query<{ active: boolean }>('SELECT lock_active_site($1,$2) AS active', [network, site])).rows[0]!.active, true);
    };
    const input = (slug: string): PostMutationInput => ({ command_key: createPostCommandKey(), post_type: 'post', locale: 'en',
      parent_post_id: null, menu_order: 0, translation_post_id: null, visibility: 'public', title: 'Recovered draft', slug,
      excerpt: '', body_markdown: 'Body', category_term_ids: [], tag_term_ids: [], distribution_site_ids: [] });
    const repository = new PostgresAdminPostRepository(run());
    const first = input(`duplicate-${suffix}`);
    const results = await Promise.all(Array.from({ length: 6 }, () => repository.create(tenant, user, first, authorize)));
    assert.equal(new Set(results.map(({ post }) => post.id)).size, 1);
    assert.equal(results.filter(({ created }) => created).length, 1);
    const postId = results[0]!.post.id;
    // Reconstructing the repository and client proves committed cross-client
    // visibility. Actual process/DB restart remains a separate release gate.
    assert.equal((await new PostgresAdminPostRepository(run()).create(tenant, user, first, authorize)).post.id, postId);
    await assert.rejects(repository.create(tenant, user, { ...first, body_markdown: 'Changed command' }, authorize), AdminContentConflictError);
    const rejected = input(`rollback-${suffix}`);
    await assert.rejects(new PostgresAdminPostRepository(run(true)).create(tenant, user, rejected, authorize), { code: '53100' });
    assert.equal((await owner.query('SELECT id FROM post WHERE network_id=$1 AND slug=$2', [network, rejected.slug])).rows.length, 0);
    assert.equal((await repository.create(tenant, user, rejected, authorize)).created, true);
    await owner.query("UPDATE post SET status='archived' WHERE id=$1", [postId]);
    await owner.query('DELETE FROM post WHERE id=$1', [postId]);
    await assert.rejects(repository.create(tenant, user, first, authorize), AdminContentNotFoundError);
    assert.equal((await owner.query('SELECT id FROM post WHERE network_id=$1 AND slug=$2', [network, first.slug])).rows.length, 0);
    await assert.rejects(repository.create(tenant, user, { ...first, command_key: createPostCommandKey(Date.now() - postCreationCommandPolicy.lifetimeMs - 1) }, authorize), AdminContentConflictError);
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.network_id',$1,true),set_config('app.site_id',$2,true),set_config('app.user_id',$3,true)", [network, site, user]);
    const used = Number((await owner.query<{ total: string }>('SELECT count(*)::TEXT AS total FROM post_creation_command WHERE network_id=$1 AND site_id=$2 AND requester_user_id=$3', [network, site, user])).rows[0]!.total);
    const keys = Array.from({ length: postCreationCommandPolicy.maximumPendingPerUserSite - used }, () => createPostCommandKey());
    await owner.query(`INSERT INTO post_creation_command(network_id,site_id,requester_user_id,command_key,request_hash,expires_at)
      SELECT $1,$2,$3,key,$4,NOW()+INTERVAL '1 day' FROM unnest($5::UUID[]) key`, [network, site, user, 'a'.repeat(64), keys]);
    await owner.query('COMMIT');
    const full = input(`quota-${suffix}`);
    await assert.rejects(repository.create(tenant, user, full, authorize), AdminContentCapacityError);
    assert.equal((await owner.query('SELECT id FROM post WHERE network_id=$1 AND slug=$2', [network, full.slug])).rows.length, 0);
    // Expired metadata is disposable; immutable key time prevents recreation.
    await owner.query("UPDATE post_creation_command SET expires_at=NOW()-INTERVAL '1 second' WHERE network_id=$1 AND command_key=ANY($2::UUID[])", [network, keys]);
    assert.equal((await repository.create(tenant, user, full, authorize)).created, true);
    // Denial at the trusted effect boundary cannot consume command quota or
    // create a Post, even after an outside-transaction admission succeeded.
    const denied = input(`revoked-${suffix}`);
    await assert.rejects(repository.create(tenant, user, denied, async () => { throw new Error('Current permission revoked'); }), /permission revoked/u);
    assert.equal((await owner.query('SELECT id FROM post WHERE network_id=$1 AND slug=$2', [network, denied.slug])).rows.length, 0);
    const retained = Number((await owner.query<{ total: string }>('SELECT count(*)::TEXT AS total FROM post_creation_command WHERE network_id=$1', [network])).rows[0]!.total);
    assert.equal(retained, postCreationCommandPolicy.maximumPendingPerUserSite - postCreationCommandPolicy.cleanupBatch + 1);
  } finally {
    try {
      await owner.query('ROLLBACK').catch(() => undefined);
      if (network) {
        // Only the migration owner cleans this committed fixture. The Site
        // permanence trigger remains enabled throughout runtime acceptance;
        // its cleanup exception is transactional and hidden behind a table
        // lock, then restored before any other session can access the table.
        await owner.query('BEGIN');
        try {
          await owner.query('LOCK TABLE sites IN ACCESS EXCLUSIVE MODE');
          await owner.query('ALTER TABLE sites DISABLE TRIGGER sites_protect_primary_root');
          await owner.query('DELETE FROM networks WHERE id=$1', [network]);
          await owner.query('SET CONSTRAINTS ALL IMMEDIATE');
          await owner.query('ALTER TABLE sites ENABLE TRIGGER sites_protect_primary_root');
          await owner.query('COMMIT');
        } catch (error) { await owner.query('ROLLBACK'); throw error; }
      }
      if (user) await owner.query('DELETE FROM users WHERE id=$1', [user]);
    } finally { await owner.end(); }
  }
});
