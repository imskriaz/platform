import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { PublishedPostRepository } from './repository.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';

test('generic public-post plans retain current tenant RLS and exclude private posts on a reused connection', {
  skip: process.env.PLATFORM_PREPARED_POSTS_TEST !== '1' || !process.env.MIGRATION_DATABASE_URL || !process.env.DATABASE_URL,
  timeout: 120_000,
}, async () => {
  const ownedDatabase = await openPostgreSQLTestDatabase();
  const client = ownedDatabase.runtime;
  const setup = ownedDatabase.owner;
  const suffix = randomUUID();
  try {
    await setup.query('BEGIN');
    await setup.query("SELECT set_config('app.is_platform_admin','true',true)");
    const fixtures: { tenant: TenantContext; publicId: string; privateId: string }[] = [];
    for (let index = 0; index < 2; index += 1) {
      const network = (await setup.query("INSERT INTO networks(name) VALUES($1) RETURNING id::TEXT", [`Prepared acceptance ${suffix} ${index}`])).rows[0].id as string;
      const url = `http://prepared-${suffix}-${index}.localhost:3000`;
      const site = (await setup.query("INSERT INTO sites(network_id,name,url,is_primary,status,default_locale) VALUES($1,'Prepared acceptance',$2,true,'public','en') RETURNING id::TEXT", [network, url])).rows[0].id as string;
      const ids: string[] = [];
      for (const visibility of ['public', 'private']) {
        ids.push((await setup.query(`INSERT INTO post(network_id,site_id,post_type,locale,translation_group_id,title,slug,body_markdown,status,visibility,published_at)
          VALUES($1,$2,'post','en',nextval('post_translation_group_id_seq'),'Prepared acceptance',$3,'','published',$4,NOW()) RETURNING id::TEXT`,
        [network, site, `${visibility}-${suffix}-${index}`, visibility])).rows[0].id as string);
      }
      if (index === 1) await setup.query("UPDATE post SET template_key='page' WHERE id=$1::BIGINT", [ids[0]]);
      fixtures.push({ tenant: { network_id: network, network_name: 'Prepared acceptance', site_id: site, site_name: 'Prepared acceptance', url,
        site_icon_url: null, scope: 'site', status: 'public', origin: url, path_prefix: '/' } satisfies TenantContext, publicId: ids[0]!, privateId: ids[1]! });
    }
    await setup.query('COMMIT');
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query("SET LOCAL plan_cache_mode='force_generic_plan'");
    const role = (await client.query(`SELECT NOT rolsuper AND NOT rolbypassrls AS safe, current_setting('row_security')='on' AS enabled,
      (SELECT bool_and(relrowsecurity AND relforcerowsecurity) FROM pg_class WHERE oid IN ('post'::regclass,'sites'::regclass)) AS forced
      FROM pg_roles WHERE rolname=current_user`)).rows[0];
    assert.ok(role.safe && role.enabled && role.forced);
    const repository = new PublishedPostRepository(async (context, operation) => {
      await client.query(`SELECT set_config('app.network_id',$1,true),set_config('app.site_id',$2,true),set_config('app.user_id','',true),
        set_config('app.is_platform_admin','false',true),set_config('app.is_network_admin','false',true),set_config('app.is_site_admin','false',true)`,
      [context.networkId, context.siteId]);
      return operation(client as unknown as PoolClient);
    });
    const genericByTenant = [0, 0];
    const referenceGenericByTenant = [0, 0];
    for (let turn = 0; turn < 16; turn += 1) {
      const index = turn % fixtures.length; const fixture = fixtures[index]!;
      const counters = () => client.query("SELECT generic_plans::INT AS count FROM pg_prepared_statements WHERE name='platform-published-posts-v4'");
      const before = (await counters()).rows[0]?.count ?? 0;
      const result = await repository.listPublished(fixture.tenant, { limit: 50, offset: 0 }, ['post']);
      assert.equal(result.total, 1);
      assert.deepEqual(result.items.map(({ id }) => id), [fixture.publicId]);
      assert.equal(result.items[0]!.templateKey, index === 1 ? 'page' : 'default', 'Generic plans preserve each tenant\'s selected or SQL-default template.');
      assert.ok(result.items.every(({ id }) => fixtures.every((other) => id !== other.privateId) && id !== fixtures[1 - index]!.publicId));
      genericByTenant[index]! += ((await counters()).rows[0]?.count ?? 0) - before;
      const referenceCounters = () => client.query("SELECT generic_plans::INT AS count FROM pg_prepared_statements WHERE name='platform-published-references-v1'");
      const referenceBefore = (await referenceCounters()).rows[0]?.count ?? 0;
      const references = await repository.listPublishedReferences(fixture.tenant, { limit: 200 }, ['post']);
      assert.deepEqual(references.map(({ id }) => id), [fixture.publicId]);
      assert.deepEqual(Object.keys(references[0]!).sort(), ['id', 'post_type', 'slug', 'title']);
      referenceGenericByTenant[index]! += ((await referenceCounters()).rows[0]?.count ?? 0) - referenceBefore;
    }
    assert.ok(genericByTenant.every((count) => count > 0), 'Generic plans must actually run in both scopes.');
    assert.ok(referenceGenericByTenant.every((count) => count > 0), 'Reference generic plans must retain the current tenant in both scopes.');
    for (const [index, fixture] of fixtures.entries()) {
      for (const postId of [fixture.privateId, fixtures[1 - index]!.publicId]) {
        const hidden = await repository.listPublished(fixture.tenant, { limit: 1, offset: 0, post_id: postId }, ['post']);
        assert.equal(hidden.total, 0); assert.deepEqual(hidden.items, []);
        assert.deepEqual(await repository.listPublishedReferences(fixture.tenant, { limit: 1, post_id: postId }, ['post']), []);
      }
      const selected = await repository.listPublished(fixture.tenant, { limit: 1, offset: 0, post_id: fixture.publicId }, ['post']);
      assert.deepEqual(selected.items.map(({ id }) => id), [fixture.publicId]);
      assert.equal(selected.items[0]!.templateKey, index === 1 ? 'page' : 'default');
    }
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await setup.query('ROLLBACK').catch(() => undefined);
    await ownedDatabase.close();
  }
});
