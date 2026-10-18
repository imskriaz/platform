import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { Block, Post, ReplaceBlocks } from '@platform/api-client';
import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import { currentSiteRequester } from '../auth/current-requester.ts';
import { PostgresBlockRepository } from '../blocks/repository.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import { AdminContentNotFoundError, InheritedBlockPatternReferenceError } from './errors.ts';
import { PostgresAdminPostRepository } from './repository.ts';
import type { AdminTransactionRunner, PostUpdateMutationInput } from './types.ts';

test('inherited Page overrides reject foreign patterns before writes and persist explicit Site-local replacements', {
  skip: process.env.PLATFORM_INHERITED_PATTERN_TEST !== '1' || !process.env.DATABASE_URL || !process.env.MIGRATION_DATABASE_URL,
  timeout: 120_000,
}, async () => {
  const fixture = await openPostgreSQLTestDatabase();
  const { owner, runtime } = fixture;
  const failures: Error[] = [];
  owner.on('error', error => failures.push(error)); runtime.on('error', error => failures.push(error));
  try {
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.is_platform_admin','true',true)");
    const parent = (await owner.query("INSERT INTO networks(name) VALUES('Inherited patterns source') RETURNING id::TEXT")).rows[0]!.id as string;
    const child = (await owner.query("INSERT INTO networks(name,parent_network_id) VALUES('Inherited patterns reader',$1) RETURNING id::TEXT", [parent])).rows[0]!.id as string;
    const sourceSite = (await owner.query(`INSERT INTO sites(network_id,name,url,is_primary,status)
      VALUES($1,'Source','https://inherited-pattern-source.test',true,'public') RETURNING id::TEXT`, [parent])).rows[0]!.id as string;
    const localSites = (await owner.query(`INSERT INTO sites(network_id,name,url,is_primary,status)
      VALUES($1,'Reader','https://inherited-pattern-reader.test',true,'public'),
      ($1,'Unrelated','https://inherited-pattern-unrelated.test',false,'public') RETURNING id::TEXT`, [child])).rows;
    const localSite = localSites[0]!.id as string, unrelatedSite = localSites[1]!.id as string;
    const user = (await owner.query("INSERT INTO users(email,display_name) VALUES('inherited-pattern-author@example.test','Author') RETURNING id::TEXT")).rows[0]!.id as string;
    await owner.query(`INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at)
      VALUES($1,$2,'inherited-pattern-author','network_admin','active',NOW())`, [child, user]);
    await owner.query(`INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at)
      VALUES($1,$2,'inherited-pattern-author','member','active',NOW())`, [parent, user]);
    const foreignPattern = randomUUID(), localPattern = randomUUID(), patternRevision = 'P'.repeat(43);
    const independent: Block[] = [{ client_id: 'source', parent_client_id: null, block_type: 'core.heading', sort_order: 0,
      content: { text: 'Independent heading' }, metadata: { name: 'Preserved name' } }];
    for (const [id, network, site] of [[foreignPattern, parent, sourceSite], [localPattern, child, localSite]]) {
      await owner.query(`INSERT INTO block_pattern(id,network_id,site_id,creator_user_id,updater_user_id,translation_group_id,
        locale,name,description,mode,revision,published_revision)
        VALUES($1,$2,$3,$4,$4,$1,'en','Pattern','','synced',$5,$5)`, [id, network, site, user, patternRevision]);
      await owner.query(`INSERT INTO block_pattern_revision(network_id,site_id,pattern_id,revision,blocks)
        VALUES($1,$2,$3,$4,$5::JSONB)`, [network, site, id, patternRevision, JSON.stringify(independent)]);
    }
    const sources: string[] = [];
    for (const mode of ['empty', 'independent', 'local-pattern', 'same-tree']) {
      const postId = (await owner.query(`INSERT INTO post(network_id,site_id,author_user_id,post_type,locale,title,slug,status,visibility,published_at)
        VALUES($1,$2,$3,'page','en',$4,$4,'published','public',NOW()-INTERVAL '1 minute') RETURNING id::TEXT`, [parent, sourceSite, user, mode])).rows[0]!.id as string;
      sources.push(postId);
      const block = mode === 'same-tree' ? independent[0]! : { ...independent[0]!, block_type: 'core.pattern', content: { pattern_id: foreignPattern } };
      await owner.query(`INSERT INTO page_block(network_id,site_id,post_id,client_id,block_type,sort_order,content_json,metadata_json)
        VALUES($1,$2,$3,$4,$5,0,$6::JSONB,$7::JSONB)`, [parent, sourceSite, postId, block.client_id, block.block_type, JSON.stringify(block.content), JSON.stringify(block.metadata)]);
    }
    await owner.query('COMMIT');
    await owner.query("SELECT set_config('app.is_platform_admin','true',false)");
    const sourceRows = async () => ({
      posts: (await owner.query('SELECT * FROM post WHERE network_id=$1 ORDER BY id', [parent])).rows,
      blocks: (await owner.query('SELECT * FROM page_block WHERE network_id=$1 ORDER BY id', [parent])).rows,
      patterns: (await owner.query('SELECT * FROM block_pattern WHERE network_id=$1 ORDER BY id', [parent])).rows,
      history: (await owner.query('SELECT * FROM post_revision WHERE network_id=$1 ORDER BY id', [parent])).rows,
    });
    const originalSource = await sourceRows();
    const calls: string[] = [];
    const observed = new Proxy(runtime, { get(target, key) {
      if (key === 'query') return (statement: string, values?: unknown[]) => {
        calls.push(statement); return target.query(statement, values);
      };
      const value = Reflect.get(target, key); return typeof value === 'function' ? value.bind(target) : value;
    } }) as unknown as PoolClient;
    const run: AdminTransactionRunner = async (context, operation) => {
      await runtime.query('BEGIN');
      try {
        await runtime.query('SET LOCAL ROLE app_runtime');
        await runtime.query(`SELECT set_config('app.network_id',$1,true),set_config('app.site_id',$2,true),
          set_config('app.user_id',$3,true),set_config('app.is_platform_admin','false',true),
          set_config('app.is_network_admin','false',true),set_config('app.is_site_admin','false',true)`,
        [context.networkId ?? '', context.siteId ?? '', context.userId ?? '']);
        const role = (await runtime.query('SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user')).rows[0]!;
        assert.equal(role.rolsuper || role.rolbypassrls, false);
        const result = await operation(observed);
        await runtime.query('COMMIT'); return result;
      } catch (error) { await runtime.query('ROLLBACK'); throw error; }
    };
    const tenant = (site: string): TenantContext => ({ network_id: child, network_name: 'Reader', site_id: site,
      site_name: 'Reader', site_icon_url: null, url: 'https://inherited-pattern-reader.test', origin: 'https://inherited-pattern-reader.test',
      path_prefix: '/', scope: 'site', status: 'public' });
    const local = tenant(localSite), unrelated = tenant(unrelatedSite);
    const repository = new PostgresAdminPostRepository(run), blockRepository = new PostgresBlockRepository(run);
    const access = { userId: user, readOwn: true, readOthers: true, readPrivate: true };
    const readBlocks = (postId: string) => run({ networkId: child, siteId: localSite, userId: user },
      client => blockRepository.get(local, postId, client));
    const authorize = async (client: PoolClient) => {
      const { current } = await currentSiteRequester(client, local, { userId: user }, () => new Error('Requester forbidden'));
      assert.equal(current.platformAdmin, false); assert.equal(current.networkAdmin, true);
      assert.equal((await client.query('SELECT lock_active_site($1,$2) AS active', [child, localSite])).rows[0]!.active, true);
    };
    const input = (post: Post, blocks?: ReplaceBlocks): PostUpdateMutationInput => ({
      revision: post.revision, locale: post.locale, parent_post_id: null, menu_order: 0, translation_post_id: null,
      title: `Local ${post.title}`, slug: post.slug, excerpt: '', body_markdown: post.body_markdown,
      status: 'published', visibility: 'public', published_at: post.published_at ?? null,
      expected_category_term_ids: [], expected_tag_term_ids: [], category_term_ids: [], tag_term_ids: [], distribution_site_ids: [],
      ...(blocks ? { blocks } : {}),
    });
    const inherited = await repository.get(local, sources[0]!, access);
    assert.ok(inherited?.inherited);
    const sourceTree = await readBlocks(inherited.id);
    assert.equal(sourceTree.blocks[0]!.content.pattern_id, foreignPattern);
    await run({ networkId: child, siteId: localSite, userId: user }, async client => {
      assert.equal((await client.query('SELECT id FROM block_pattern WHERE id=$1', [foreignPattern])).rowCount, 0);
      assert.equal((await client.query('SELECT id FROM block_pattern WHERE id=$1', [localPattern])).rowCount, 1);
    });
    for (const patternId of [undefined, foreignPattern, randomUUID()]) {
      const replacement = patternId === undefined ? undefined : { revision: sourceTree.revision,
        blocks: sourceTree.blocks.map(block => ({ ...block, content: { pattern_id: patternId } })) };
      calls.length = 0;
      await assert.rejects(repository.update(local, user, inherited.id, input(inherited, replacement), authorize,
        undefined, replacement ? async () => replacement : undefined), InheritedBlockPatternReferenceError);
      assert.equal(calls.some(sql => /^\s*(INSERT|UPDATE|DELETE)\b/u.test(sql)), false, 'Ownership rejection precedes every write');
      assert.equal((await owner.query('SELECT id FROM post WHERE network_id=$1', [child])).rowCount, 0);
      assert.equal((await owner.query('SELECT id FROM post_revision WHERE network_id=$1', [child])).rowCount, 0);
      assert.deepEqual(await sourceRows(), originalSource);
    }
    for (const [index, mode] of ['empty', 'independent', 'local-pattern', 'same-tree'].entries()) {
      const source = await repository.get(local, sources[index]!, access); assert.ok(source?.inherited);
      const tree = await readBlocks(source.id);
      const blocks = mode === 'empty' ? [] : mode === 'local-pattern'
        ? [{ ...independent[0]!, block_type: 'core.pattern', content: { pattern_id: localPattern } }]
        : mode === 'same-tree' ? tree.blocks : independent;
      const replacement = { revision: tree.revision, blocks };
      const update = input(source, replacement);
      calls.length = 0;
      const saved = await repository.update(local, user, source.id, update, authorize, undefined, async () => replacement);
      assert.equal(saved.inherited, false); assert.equal(saved.origin_post_id, source.id);
      assert.equal(saved.network_id, child); assert.equal(saved.site_id, localSite);
      assert.equal(calls.some(sql => sql.includes('FROM page_block AS block')), false, 'Explicit replacement never clones the source tree');
      assert.equal(calls.filter(sql => /^\s*INSERT INTO page_block\b/u.test(sql)).length, blocks.length);
      assert.deepEqual((await readBlocks(saved.id)).blocks, blocks);
      assert.equal((await repository.get(local, saved.id, access))?.revision, saved.revision);
      const revisions = await repository.revisions(local, saved.id, 10, 0);
      assert.equal(revisions.items.length, mode === 'same-tree' ? 0 : 1);
      if (mode !== 'same-tree') assert.deepEqual(revisions.items[0]!.snapshot.blocks?.blocks, tree.blocks);
      assert.equal(await repository.get(unrelated, saved.id, access), undefined, 'Other Sites cannot read the local override');
      // The effective resolver retires the inherited identity after its local override exists.
      assert.equal((await repository.update(local, user, saved.id, update, authorize, undefined, async () => replacement)).revision, saved.revision);
      assert.equal((await repository.revisions(local, saved.id, 10, 0)).items.length, revisions.items.length);
      await assert.rejects(repository.update(local, user, source.id, update, authorize, undefined, async () => replacement), AdminContentNotFoundError);
    }
    await run({ networkId: child, siteId: unrelatedSite, userId: user }, async client => {
      assert.equal((await client.query('SELECT id FROM block_pattern WHERE id=$1', [localPattern])).rowCount, 0);
      assert.equal((await client.query('SELECT id FROM page_block WHERE network_id=$1 AND site_id=$2', [child, localSite])).rowCount, 0);
      assert.equal((await client.query("UPDATE block_pattern SET name='Foreign edit' WHERE id=$1", [localPattern])).rowCount, 0);
    });
    assert.equal((await owner.query('SELECT id FROM page_block WHERE network_id=$1 AND pattern_id=$2', [child, foreignPattern])).rowCount, 0);
    assert.equal((await owner.query('SELECT id FROM post WHERE network_id=$1', [child])).rowCount, 4);
    assert.deepEqual(await sourceRows(), originalSource);
    assert.deepEqual(failures, []);
  } finally {
    await Promise.allSettled([owner.query('ROLLBACK'), runtime.query('ROLLBACK')]);
    await fixture.close();
  }
});
