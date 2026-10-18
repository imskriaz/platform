import { createPostCommandKey } from '@platform/api-client/post-creation-command';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import type { PoolClient, QueryResult } from 'pg';
import type { ReplaceBlocks } from '@platform/api-client';
import type { TenantContext } from '../tenancy/resolver.ts';
import { PostgresAdminPostRepository, PostgresAdminTermRepository } from './repository.ts';
import type { TransactionContext } from '../../database/pool.ts';
import { AdminContentConflictError, AdminContentForbiddenError, InheritedBlockPatternReferenceError, InvalidAdminContentInputError } from './errors.ts';
import type { PostUpdateMutationInput } from './types.ts';

const tenant: TenantContext = { network_id: '2', network_name: 'Network', site_id: '21', site_name: 'Site', site_icon_url: null, url: 'http://site.test', scope: 'site', status: 'public', origin: 'http://site.test', path_prefix: '/' };
const termContext: TransactionContext = { networkId: '2', siteId: '21', userId: '7' };
const allowTerm = async (_client: PoolClient): Promise<void> => {};

function termRepositoryCalls(repository: PostgresAdminTermRepository, context: TransactionContext,
  authorize: (client: PoolClient) => Promise<void>) {
  const input = { taxonomy: 'category' as const, locale: 'en', parent_term_id: null, name: 'News', slug: 'news', description: '', sort_order: 0 };
  return [
    () => repository.list(tenant, { taxonomy: 'category', locale: 'en', limit: 50, offset: 0 }, context, authorize),
    () => repository.get(tenant, '5', context, authorize),
    () => repository.create(tenant, input, context, authorize),
    () => repository.getForMutation(tenant, '5', context, authorize),
    () => repository.update(tenant, '5', { ...input, revision: 'a'.repeat(43), status: 'active' }, context, authorize),
    () => repository.delete(tenant, '5', 'a'.repeat(43), context, authorize),
  ];
}

test('every Term repository operation authorizes the same transaction client before its first row effect', async () => {
  let authorized = false;
  let authorizations = 0;
  let queries = 0;
  const reachedEffect = new Error('Authorized effect reached.');
  const client = { query: async () => { assert.equal(authorized, true); queries++; throw reachedEffect; } } as unknown as PoolClient;
  const repository = new PostgresAdminTermRepository(async (context, operation) => {
    assert.equal(context, termContext);
    return operation(client);
  });
  const authorize = async (received: PoolClient) => { assert.equal(received, client); authorizations++; authorized = true; };
  for (const invoke of termRepositoryCalls(repository, termContext, authorize)) {
    authorized = false;
    await assert.rejects(invoke, (error: unknown) => error === reachedEffect);
  }
  assert.equal(authorizations, 6);
  assert.equal(queries, 6);
});

test('every Term repository operation rejects foreign, missing or malformed scope before transaction acquisition', async () => {
  let transactions = 0;
  const repository = new PostgresAdminTermRepository(async () => { transactions++; throw new Error('Unexpected acquisition.'); });
  for (const context of [undefined, {}, { networkId: '2', siteId: '21' }, { ...termContext, networkId: '3' },
    { ...termContext, siteId: '22' }, { ...termContext, userId: '0' }, { ...termContext, networkId: '01' },
    { ...termContext, userId: '9223372036854775808' }] as TransactionContext[]) {
    for (const invoke of termRepositoryCalls(repository, context, allowTerm)) await assert.rejects(invoke);
  }
  assert.equal(transactions, 0);
});

test('denied requester, cancellation and expiry after authorization perform no Term row effects', async () => {
  let queries = 0;
  const client = { query: async () => { queries++; throw new Error('Unexpected row effect.'); } } as unknown as PoolClient;
  const repository = new PostgresAdminTermRepository(async (_context, operation) => operation(client));
  for (const invoke of termRepositoryCalls(repository, termContext, async () => { throw new AdminContentForbiddenError(); })) {
    await assert.rejects(invoke, AdminContentForbiddenError);
  }
  for (const index of [0, 1, 2, 3, 4, 5]) {
    const controller = new AbortController();
    const context = { ...termContext, signal: controller.signal };
    await assert.rejects(termRepositoryCalls(repository, context, async () => { controller.abort(); })[index], /abort/i);
    let expired = false;
    const expiry = new Error('Actor lease expired.');
    const expiring = { ...termContext, assertActive: () => { if (expired) throw expiry; } };
    await assert.rejects(termRepositoryCalls(repository, expiring, async () => { expired = true; })[index], (error: unknown) => error === expiry);
  }
  assert.equal(queries, 0);
});

test('admin post repository carries authenticated RLS context and deterministic bounds', async () => {
  const calls: Array<{ text: string; values?: readonly unknown[] }> = [];
  const responses = [
    { rows: [{ total: '1', item_present: true, id: '42', network_id: '2', site_id: '21', origin_post_id: '42', parent_post_id: null, menu_order: 0, author_user_id: '7', author_display_name: 'Editor', comment_count: '0', post_type: 'post', locale: 'en', translation_group_id: '42', title: 'Title', slug: 'title', excerpt: '', body_markdown: '', translations: [], category_term_ids: [], category_terms: [], tag_term_ids: [], tag_terms: [], distribution_site_ids: [], status: 'draft', visibility: 'public', published_at: null, created_at: new Date('2026-08-14T10:00:00Z'), updated_at: new Date('2026-08-14T11:00:00Z') }] },
    { rows: [] },
  ];
  const client = { query: async (text: string, values?: readonly unknown[]) => { calls.push({ text, values }); return responses.shift() as QueryResult<never>; } } as unknown as PoolClient;
  const repository = new PostgresAdminPostRepository(async (context, operation) => { assert.deepEqual(context, { networkId: '2', siteId: '21', userId: '7' }); return operation(client); });
  const result = await repository.list(tenant, { post_type: 'post', limit: 50, offset: 0 }, { userId: '7', readOwn: true, readOthers: false, readPrivate: false });
  assert.equal(calls.length, 2);
  assert.match(calls[0]?.text ?? '', /effective AS MATERIALIZED/u);
  assert.match(calls[0]?.text ?? '', /matching_posts AS MATERIALIZED/u);
  assert.match(calls[0]?.text ?? '', /ORDER BY updated_at DESC, id DESC/u);
  assert.deepEqual(calls[0]?.values?.slice(-2), [50, 0]);
  assert.equal(result.items[0]?.translations.length, 0);
});

test('admin post repository applies the requested language before bounded pagination', async () => {
  const calls: Array<{ text: string; values?: readonly unknown[] }> = [];
  const client = { query: async (text: string, values?: readonly unknown[]) => {
    calls.push({ text, values });
    return { rows: [{ total: '0', item_present: false }] };
  } } as unknown as PoolClient;
  const repository = new PostgresAdminPostRepository(async (_context, operation) => operation(client));

  await repository.list(
    tenant,
    { post_type: 'post', locale: 'bn', limit: 25, offset: 0 },
    { userId: '7', readOwn: true, readOthers: true, readPrivate: true },
  );

  assert.match(calls[0]?.text ?? '', /OR post\.locale = \$11/u);
  assert.match(calls[0]?.text ?? '', /NOT EXISTS \([\s\S]*translated\.translation_group_id=post\.translation_group_id/u);
  assert.deepEqual(calls[0]?.values?.slice(-3), ['bn', 25, 0]);
});

test('admin post list marks the primary-language fallback without materializing a translation', async () => {
  const responses = [
    { rows: [{ total: '1', item_present: true, ...postRow({ locale: 'en' }) }] },
    { rows: [] },
  ];
  const client = { query: async () => responses.shift() as QueryResult<never> } as unknown as PoolClient;
  const repository = new PostgresAdminPostRepository(async (_context, operation) => operation(client));

  const result = await repository.list(
    tenant,
    { post_type: 'post', locale: 'bn', limit: 25, offset: 0 },
    { userId: '7', readOwn: true, readOthers: true, readPrivate: true },
  );

  assert.equal(result.items[0]?.locale, 'en');
  assert.equal(result.items[0]?.translation_missing, true);
});

test('admin post list keeps the snapshot total when the selected page is empty', async () => {
  const calls: Array<{ text: string; values?: readonly unknown[] }> = [];
  const client = { query: async (text: string, values?: readonly unknown[]) => {
    calls.push({ text, values });
    return { rows: [{ total: '37', item_present: false }] };
  } } as unknown as PoolClient;
  const repository = new PostgresAdminPostRepository(async (_context, operation) => operation(client));

  const result = await repository.list(
    tenant,
    { post_type: 'post', limit: 10, offset: 40 },
    { userId: '7', readOwn: true, readOthers: true, readPrivate: true },
  );

  assert.equal(calls.length, 1);
  assert.deepEqual(result, { items: [], page: { limit: 10, offset: 40, total: 37 } });
});

test('empty post revision history returns a zero-item page', async () => {
  const client = { query: async () => ({ rows: [] }) } as unknown as PoolClient;
  const repository = new PostgresAdminPostRepository(async (context, operation) => {
    assert.deepEqual(context, { networkId: '2', siteId: '21' });
    return operation(client);
  });

  const result = await repository.revisions(tenant, '42', 20, 0);

  assert.deepEqual(result, { items: [], page: { limit: 20, offset: 0, total: 0 } });
});

test('admin term repository maps counted rows under Network RLS', async () => {
  let call = 0;
  const queries: Array<{ text: string; values?: readonly unknown[] }> = [];
  const client = { query: async (text: string, values?: readonly unknown[]) => {
    queries.push({ text, values });
    return { rows: call++ === 0 ? [{ total: '0' }] : [] };
  } } as unknown as PoolClient;
  const repository = new PostgresAdminTermRepository(async (context, operation) => { assert.deepEqual(context, termContext); return operation(client); });
  const result = await repository.list(tenant, { taxonomy: 'category', locale: 'en', limit: 50, offset: 0 }, termContext, allowTerm);
  assert.deepEqual(result, { items: [], page: { limit: 50, offset: 0, total: 0 } });
  assert.ok(queries.every(({ text }) => text.includes('effective_network_terms($1::BIGINT)')));
  assert.ok(queries.every(({ text }) => text.includes('term.locale=$3')));
  assert.deepEqual(queries[0]?.values?.slice(0, 3), ['2', 'category', 'en']);
});

test('admin term list marks a primary-language fallback without inserting a row', async () => {
  const row = {
    id: '5', network_id: '2', parent_term_id: null, origin_term_id: '5', translation_group_id: '5', taxonomy: 'category', locale: 'en',
    name: 'News', slug: 'news', description: '', sort_order: 0, status: 'active', post_count: '0',
    created_at: new Date('2026-08-14T10:00:00Z'), updated_at: new Date('2026-08-14T11:00:00Z'),
  };
  const responses = [{ rows: [{ total: '1' }] }, { rows: [row] }];
  const client = { query: async () => responses.shift() as QueryResult<never> } as unknown as PoolClient;
  const repository = new PostgresAdminTermRepository(async (_context, operation) => operation(client));

  const result = await repository.list(tenant, { taxonomy: 'category', locale: 'bn', limit: 50, offset: 0 }, termContext, allowTerm);

  assert.equal(result.items[0]?.locale, 'en');
  assert.equal(result.items[0]?.translation_missing, true);
});

test('post editor translation candidates include effective ancestor posts', async () => {
  const calls: string[] = [];
  const responses = [
    { rows: [{ default_locale: 'en' }] },
    { rows: [] },
    { rows: [{ id: '101', locale: 'bn', title: 'অনুবাদ', status: 'published' }] },
  ];
  const client = { query: async (text: string) => {
    calls.push(text);
    return responses.shift() as QueryResult<never>;
  } } as unknown as PoolClient;
  const repository = new PostgresAdminPostRepository(async (_context, operation) => operation(client));

  const options = await repository.editorOptions(
    tenant,
    { post_type: 'post', locale: 'en', limit: 20 },
    { userId: '7', readOwn: true, readOthers: true, readPrivate: true },
  );

  assert.equal(options.translation_candidates[0]?.post_id, '101');
  assert.match(calls[2] ?? '', /effective_published_site_posts/u);
});

test('admin post creation is one RLS transaction with atomic related writes', async () => {
  const calls: Array<{ text: string; values?: readonly unknown[] }> = [];
  const row = {
    id: '42', network_id: '2', site_id: '21', parent_post_id: null, menu_order: 0, author_user_id: '7', author_display_name: 'Editor', comment_count: '0', post_type: 'post', locale: 'en',
    translation_group_id: '42', title: 'Title', slug: 'title', excerpt: '', body_markdown: '',
    translations: [], category_term_ids: [], category_terms: [], tag_term_ids: [], tag_terms: [], distribution_site_ids: [], status: 'draft',
    visibility: 'public', published_at: null, created_at: new Date('2026-08-14T10:00:00Z'),
    updated_at: new Date('2026-08-14T11:00:00Z'),
  };
  const responses = [
    { rows: [] }, // command admission lock
    { rows: [{ now_ms: String(Date.now()) }] }, // transaction clock
    { rows: [] }, // no earlier command
    { rows: [] }, // bounded expired command cleanup
    { rows: [{ total: '0' }] }, // command capacity
    { rows: [{ id: '9' }] }, // translation-group sequence
    { rows: [{ id: '42' }] }, // inserted post
    { rows: [] }, // configured default category
    { rows: [] }, // category replacement
    { rows: [] }, // tag replacement
    { rows: [] }, // distribution replacement
    { rows: [{ command_key: 'saved' }] }, // durable command
    { rows: [row] }, // authoritative response
    { rows: [] }, // effective translations
  ];
  const client = {
    query: async (text: string, values?: readonly unknown[]) => {
      calls.push({ text, values });
      return responses.shift() as QueryResult<never>;
    },
  } as unknown as PoolClient;
  const repository = new PostgresAdminPostRepository(async (context, operation) => {
    assert.deepEqual(context, { networkId: '2', siteId: '21', userId: '7', signal: undefined });
    return operation(client);
  });
  const result = await repository.create(tenant, '7', {
    command_key: createPostCommandKey(), post_type: 'post', locale: 'en', parent_post_id: null, menu_order: 0, translation_post_id: null, visibility: 'public',
    title: 'Title', slug: 'title', excerpt: '', body_markdown: '', category_term_ids: [],
    tag_term_ids: [], distribution_site_ids: [],
  }, async () => undefined);
  assert.equal(result.post.id, '42');
  assert.equal(result.created, true);
  assert.equal(calls.length, 14);
  assert.match(calls[7]?.text ?? '', /default_post_category_term_id/u);
  assert.match(calls[8]?.text ?? '', /DELETE FROM term_relationship/u);
  assert.match(calls[10]?.text ?? '', /DELETE FROM post_distribution/u);
});

test('hierarchical post lists paginate a deterministic parent-first tree', async () => {
  let statement = '';
  const client = {
    query: async (text: string) => {
      statement = text;
      return { rows: [{ total: '0', item_present: false }] } as QueryResult<never>;
    },
  } as unknown as PoolClient;
  const repository = new PostgresAdminPostRepository(async (_context, operation) => operation(client));
  const result = await repository.list(tenant, {
    post_type: 'page', limit: 20, offset: 0, hierarchical: true,
  }, { userId: '7', readOwn: true, readOthers: true, readPrivate: true });

  assert.equal(result.page.total, 0);
  assert.match(statement, /WITH RECURSIVE/u);
  assert.match(statement, /JOIN post_tree AS parent ON parent\.id=child\.parent_post_id/u);
  assert.match(statement, /LPAD\(child\.menu_order::TEXT/u);
  assert.match(statement, /ORDER BY selected_page\.tree_path/u);
});

test('admin term creation returns the counted generated term contract', async () => {
  const row = {
    id: '5', network_id: '2', parent_term_id: null, origin_term_id: '5', translation_group_id: '5', taxonomy: 'category', locale: 'en', name: 'News', slug: 'news',
    description: '', sort_order: 0, status: 'active', post_count: '0',
    created_at: new Date('2026-08-14T10:00:00Z'), updated_at: new Date('2026-08-14T11:00:00Z'),
  };
  const responses = [
    { rows: [{ id: '5' }] }, // term translation-group sequence
    { rows: [{ id: '5' }] }, // inserted term
    { rows: [row] },
  ];
  const client = { query: async () => responses.shift() as QueryResult<never> } as unknown as PoolClient;
  const repository = new PostgresAdminTermRepository(async (context, operation) => {
    assert.deepEqual(context, termContext);
    return operation(client);
  });
  const result = await repository.create(tenant, {
    taxonomy: 'category', locale: 'en', parent_term_id: null, name: 'News', slug: 'news', description: '', sort_order: 0,
  }, termContext, allowTerm);
  assert.equal(result.taxonomy, 'category');
  assert.equal(result.post_count, 0);
});

test('inherited post override materializes child terms and keeps the effective translation group', async () => {
  const sourcePost = postRow({
    id: '100', network_id: '1', site_id: '11', origin_post_id: '100',
    translation_group_id: '900', locale: 'en', title: 'Inherited title',
    category_term_ids: ['500'], status: 'published',
    published_at: new Date('2026-08-01T00:00:00Z'),
  });
  const localPost = postRow({
    id: '200', network_id: '2', site_id: '21', origin_post_id: '100',
    translation_group_id: '900', locale: 'en', title: 'Local title',
    category_term_ids: ['501'], status: 'published',
    published_at: new Date('2026-08-01T00:00:00Z'),
  });
  const calls: Array<{ text: string; values?: readonly unknown[] }> = [];
  const client = {
    query: async (text: string, values?: readonly unknown[]) => {
      calls.push({ text, values });
      if (text.includes('WHERE post.id = $3::BIGINT') && text.includes('post.origin_post_id::TEXT')) {
        return { rows: [sourcePost] };
      }
      if (text.includes('post.translation_group_id=ANY')) {
        return { rows: [
          { translation_group_id: '900', post_id: '101', locale: 'bn', title: 'অনুবাদ', status: 'published' },
          { translation_group_id: '900', post_id: '200', locale: 'en', title: 'Local title', status: 'published' },
        ] };
      }
      if (text.includes('pg_advisory_xact_lock(1129270868')) return { rows: [] };
      if (text.includes('origin_post_id = $2::BIGINT')) return { rows: [] };
      if (text.includes('SELECT post.translation_group_id::TEXT') && text.includes('WHERE post.id = $3::BIGINT')) {
        return { rows: [{ translation_group_id: '900', post_type: 'post', locale: 'bn' }] };
      }
      if (text.includes('SELECT EXISTS') && text.includes('translation_group_id')) return { rows: [{ exists: false }] };
      if (text.includes('INSERT INTO post (')) return { rows: [{ id: '200' }] };
      if (text.includes("SELECT 1 FROM page_block") && text.includes("block_type='core.pattern'")) return { rows: [] };
      if (text.includes('FROM page_block AS block')) return { rows: [
        { client_id: 'parent', parent_client_id: null, block_type: 'missing.plugin', sort_order: 0, content_json: { authored: 'Preserved' }, metadata_json: { name: 'Inherited', lock: { move: true, remove: false } } },
        { client_id: 'child', parent_client_id: 'parent', block_type: 'core.text', sort_order: 0, content_json: { text: 'Child' }, metadata_json: { visibility: { mobile: false, tablet: true, desktop: true } } },
      ] };
      if (text.includes('INSERT INTO page_block')) return { rows: [{ id: String(900 + calls.filter(call => call.text.includes('INSERT INTO page_block')).length) }] };
      if (text.includes('WITH RECURSIVE requested AS')) return { rows: [{
        id: '500', network_id: '1', parent_term_id: null, origin_term_id: '500', translation_group_id: '500', taxonomy: 'category', locale: 'en',
        name: 'News', slug: 'news', description: null, sort_order: 0, status: 'active', requested: true,
      }] };
      if (text.includes('pg_advisory_xact_lock(1129270869')) return { rows: [] };
      if (text.includes('origin_term_id = ANY')) return { rows: [] };
      if (text.includes('INSERT INTO term (')) return { rows: [{ id: '501' }] };
      if (text.includes('DELETE FROM term_relationship')) return { rows: [] };
      if (text.includes('INSERT INTO term_relationship')) return { rows: [] };
      if (text.includes('DELETE FROM post_distribution')) return { rows: [] };
      if (text.includes('FOR UPDATE') && text.includes('site_id = $3::BIGINT')) return { rows: [] };
      if (text.includes('WHERE id = $1::BIGINT AND network_id = $2::BIGINT')) return { rows: [localPost] };
      throw new Error(`Unexpected query: ${text}`);
    },
  } as unknown as PoolClient;
  const repository = new PostgresAdminPostRepository(async (_context, operation) => operation(client));

  const result = await repository.update(tenant, '7', '100', {
    revision: createHash('sha256').update(JSON.stringify(sourcePost)).digest('base64url'),
    locale: 'en', parent_post_id: null, menu_order: 0, translation_post_id: '101', title: 'Local title', slug: 'local-title', excerpt: '',
    body_markdown: '', status: 'published', visibility: 'public', published_at: '2026-08-01T00:00:00.000Z',
    expected_category_term_ids: ['500'], expected_tag_term_ids: [], category_term_ids: ['500'],
    tag_term_ids: [], distribution_site_ids: [],
  }, async () => undefined);

  assert.equal(result.translation_group_id, '900');
  assert.deepEqual(result.category_term_ids, ['501']);
  assert.deepEqual(result.translations.map(({ post_id: postId }) => postId), ['101']);
  const postInsert = calls.find(({ text }) => text.includes('INSERT INTO post ('));
  assert.equal(postInsert?.values?.[7], '900');
  const termInsert = calls.find(({ text }) => text.includes('INSERT INTO term ('));
  assert.equal(termInsert?.values?.[2], '500');
  assert.equal(termInsert?.values?.[3], '500');
  const termLineage = calls.find(({ text }) => text.includes('WITH RECURSIVE requested AS'));
  assert.match(termLineage?.text ?? '', /lineage\.translation_group_id::TEXT/u);
  const relationshipInsert = calls.find(({ text }) => text.includes('INSERT INTO term_relationship'));
  assert.deepEqual(relationshipInsert?.values?.[2], ['501']);
  const cloned = calls.filter(({ text }) => text.includes('INSERT INTO page_block'));
  assert.equal(cloned.length, 2);
  assert.deepEqual(cloned[0]?.values?.slice(0, 5), ['2', '21', '200', 'parent', null]);
  assert.deepEqual(JSON.parse(String(cloned[0]?.values?.[7])), { authored: 'Preserved' });
  assert.deepEqual(JSON.parse(String(cloned[0]?.values?.[8])), { name: 'Inherited', lock: { move: true, remove: false } });
  assert.deepEqual(cloned[1]?.values?.slice(0, 5), ['2', '21', '200', 'child', '901']);
  assert.deepEqual(JSON.parse(String(cloned[1]?.values?.[8])), { visibility: { mobile: false, tablet: true, desktop: true } });
});

const inheritedPatternId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const localPatternId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function inheritedPageFixture(pattern = true) {
  const source = postRow({ id: '100', network_id: '1', site_id: '11', origin_post_id: '100', post_type: 'page', template_key: 'default', post_format: 'standard' });
  const sourceBlocks: ReplaceBlocks['blocks'] = [{ client_id: 'source', parent_client_id: null, block_type: pattern ? 'core.pattern' : 'core.heading', sort_order: 0,
    content: pattern ? { pattern_id: inheritedPatternId } : { text: 'Inherited' }, metadata: { name: 'Preserved' } }];
  let local: ReturnType<typeof postRow> | undefined;
  let localBlocks: ReplaceBlocks['blocks'] = [];
  let failBlocks: Error | undefined;
  const calls: Array<{ text: string; values: readonly unknown[] }> = [];
  const snapshots: unknown[] = [];
  const blockRevision = (blocks: ReplaceBlocks['blocks']) => createHash('sha256').update(JSON.stringify(blocks.map(block => [block.client_id, block.parent_client_id, block.block_type, block.sort_order, block.content, block.metadata]))).digest('base64url');
  const client = { query: async (text: string, values: readonly unknown[] = []) => {
    calls.push({ text, values });
    if (text.includes('post.translation_group_id=ANY') || text.includes('pg_advisory_xact_lock')) return { rows: [] };
    if (text.includes('WHERE post.id = $3::BIGINT') && text.includes('post.origin_post_id::TEXT')) return { rows: values[2] === '200' ? local ? [local] : [] : [source] };
    if (text.includes('origin_post_id = $2::BIGINT')) return { rows: local ? [{ id: local.id }] : [] };
    if (text.includes('SELECT id FROM block_pattern')) return { rows: (values[2] as string[]).filter(id => id === localPatternId).map(id => ({ id })) };
    if (text.includes("SELECT 1 FROM page_block") && text.includes("block_type='core.pattern'")) return { rows: pattern ? [{ exists: 1 }] : [] };
    if (text.includes('FROM page_block')) {
      const blocks = values[2] === '100' ? sourceBlocks : localBlocks;
      return { rows: blocks.map((block, index) => ({ id: String(index + 1), post_id: values[2], client_id: block.client_id, parent_client_id: block.parent_client_id,
        block_type: block.block_type, sort_order: block.sort_order, content_json: block.content, metadata_json: block.metadata })) };
    }
    if (text.includes('INSERT INTO post (')) {
      local = { ...source, id: '200', network_id: '2', site_id: '21', author_user_id: '7', title: String(values[8]), slug: String(values[9]), updated_at: new Date('2026-08-15T10:00:00Z') };
      return { rows: [{ id: '200' }] };
    }
    if (text.includes('INSERT INTO post_revision')) { snapshots.push(JSON.parse(String(values[4]))); return { rows: [] }; }
    if (text.includes('DELETE FROM page_block')) { localBlocks = []; return { rows: [] }; }
    if (text.includes('INSERT INTO page_block')) {
      if (failBlocks) throw failBlocks;
      localBlocks.push({ client_id: String(values[3]), parent_client_id: null, block_type: String(values[5]), sort_order: Number(values[6]), content: JSON.parse(String(values[7])), metadata: JSON.parse(String(values[8])) });
      return { rows: [{ id: String(localBlocks.length) }] };
    }
    if (text.includes('SELECT origin_post_id::TEXT')) return { rows: local ? [{ origin_post_id: '100' }] : [] };
    if (text.includes('SELECT id::TEXT AS id, author_user_id::TEXT')) return { rows: local ? [local] : [] };
    if (text.includes('WHERE id = $1::BIGINT AND network_id = $2::BIGINT')) return { rows: values[0] === '200' && local ? [local] : [] };
    if (text.includes('DELETE FROM term_relationship') || text.includes('DELETE FROM post_distribution')) return { rows: [] };
    throw new Error(`Unexpected query: ${text}`);
  } } as unknown as PoolClient;
  const repository = new PostgresAdminPostRepository(async (context, operation) => {
    context.signal?.throwIfAborted();
    const before = structuredClone({ local, localBlocks, snapshots });
    try { const result = await operation(client); context.signal?.throwIfAborted(); return result; }
    catch (error) { local = before.local; localBlocks = before.localBlocks; snapshots.splice(0, snapshots.length, ...before.snapshots); throw error; }
  });
  const input: PostUpdateMutationInput = { revision: createHash('sha256').update(JSON.stringify(source)).digest('base64url'), locale: 'en', parent_post_id: null, menu_order: 0,
    translation_post_id: null, title: 'After', slug: 'title', excerpt: '', body_markdown: '', status: 'draft', visibility: 'public', published_at: null,
    expected_category_term_ids: [], expected_tag_term_ids: [], category_term_ids: [], tag_term_ids: [], distribution_site_ids: [] };
  const replacement = (blocks: ReplaceBlocks['blocks']): ReplaceBlocks => ({ revision: blockRevision(sourceBlocks), blocks });
  const save = (blocks?: ReplaceBlocks, authorize = async (_client: PoolClient) => {}, signal?: AbortSignal, postId = '100') => repository.update(tenant, '7', postId, { ...input, ...(blocks ? { blocks } : {}) }, authorize, signal, blocks ? async () => blocks : undefined);
  return { client, calls, snapshots, input, replacement, save, sourceBlocks, local: () => local, blocks: () => localBlocks, fail: (error: Error) => { failBlocks = error; } };
}

test('inherited Page metadata overrides clone a pattern-free tree with its metadata', async () => {
  const fixture = inheritedPageFixture(false);
  const saved = await fixture.save();
  assert.equal(saved.id, '200');
  assert.deepEqual(fixture.blocks(), fixture.sourceBlocks);
  assert.deepEqual(fixture.calls.find(call => call.text.includes('SELECT 1 FROM page_block'))?.values, ['1', '11', '100']);
});

test('inherited Page replacements save independent, empty or local-pattern trees without cloning foreign references', async () => {
  for (const mode of ['independent', 'empty', 'local-pattern', 'unchanged']) {
    const fixture = inheritedPageFixture(mode !== 'unchanged');
    const blocks = mode === 'empty' ? [] : mode === 'unchanged' ? fixture.sourceBlocks : [{ ...fixture.sourceBlocks[0]!,
      block_type: mode === 'local-pattern' ? 'core.pattern' : 'core.heading', content: mode === 'local-pattern' ? { pattern_id: localPatternId } : { text: 'Independent' } }];
    const replacement = fixture.replacement(blocks);
    const saved = await fixture.save(replacement, async client => { assert.equal(client, fixture.client); });
    assert.equal(saved.id, '200');
    assert.deepEqual(fixture.blocks(), blocks);
    assert.equal(fixture.calls.some(call => call.text.includes('FROM page_block AS block') || call.text.includes('SELECT 1 FROM page_block')), false);
    assert.equal(fixture.snapshots.length, mode === 'unchanged' ? 0 : 1);
    if (mode !== 'unchanged') assert.deepEqual((fixture.snapshots[0] as { blocks: ReplaceBlocks }).blocks.blocks, fixture.sourceBlocks);
    const writes = fixture.calls.filter(call => /INSERT|DELETE|UPDATE post\n/u.test(call.text)).length;
    await fixture.save(replacement, undefined, undefined, '200');
    assert.equal(fixture.calls.filter(call => /INSERT|DELETE|UPDATE post\n/u.test(call.text)).length, writes);
  }
});

test('inherited pattern references fail safely before any override, taxonomy or tree writes', async () => {
  for (const mode of ['metadata', 'foreign', 'missing', 'malformed', 'empty-id']) {
    const fixture = inheritedPageFixture();
    const replacement = mode === 'metadata' ? undefined : fixture.replacement([{ ...fixture.sourceBlocks[0]!, content: { pattern_id:
      mode === 'foreign' ? inheritedPatternId : mode === 'missing' ? 'cccccccc-cccc-4ccc-8ccc-cccccccccccc' : mode === 'empty-id' ? '' : 'invalid' } }]);
    await assert.rejects(fixture.save(replacement), mode === 'malformed' || mode === 'empty-id' ? InvalidAdminContentInputError : InheritedBlockPatternReferenceError);
    assert.equal(fixture.calls.some(call => /INSERT|DELETE|UPDATE post\n/u.test(call.text)), false);
    assert.equal(fixture.local(), undefined);
    assert.deepEqual(fixture.sourceBlocks[0]?.content, { pattern_id: inheritedPatternId });
  }
});

test('inherited replacement deduplicates local UUIDs and locks their Site rows before the first write', async () => {
  const fixture = inheritedPageFixture();
  const replacement = fixture.replacement([fixture.sourceBlocks[0]!, { ...fixture.sourceBlocks[0]!, client_id: 'second', sort_order: 1 }]
    .map((block, index) => ({ ...block, content: { pattern_id: index ? localPatternId.toUpperCase() : localPatternId } })));
  await fixture.save(replacement);
  const preflight = fixture.calls.findIndex(call => call.text.includes('SELECT id FROM block_pattern'));
  assert.match(fixture.calls[preflight]!.text, /FOR KEY SHARE/u);
  assert.deepEqual(fixture.calls[preflight]!.values, ['2', '21', [localPatternId]]);
  assert.ok(preflight < fixture.calls.findIndex(call => call.text.includes('INSERT INTO post (')));
  assert.deepEqual(fixture.blocks(), replacement.blocks);
});

test('a competing inherited override is rejected without duplicating the local document or revision', async () => {
  const fixture = inheritedPageFixture();
  const replacement = fixture.replacement([{ ...fixture.sourceBlocks[0]!, block_type: 'core.heading', content: { text: 'Independent' } }]);
  await fixture.save(replacement);
  const writes = fixture.calls.filter(call => /INSERT|DELETE|UPDATE post\n/u.test(call.text)).length;
  await assert.rejects(fixture.save(replacement), AdminContentConflictError);
  assert.equal(fixture.calls.filter(call => /INSERT|DELETE|UPDATE post\n/u.test(call.text)).length, writes);
  assert.equal(fixture.snapshots.length, 1);
});

test('inherited override denial, stale fences, storage failure and cancellation preserve the source and roll back effects', async () => {
  for (const mode of ['denied', 'revoked', 'post-fence', 'block-fence', 'storage', 'cancelled']) {
    const fixture = inheritedPageFixture();
    const replacement = fixture.replacement([{ ...fixture.sourceBlocks[0]!, block_type: 'core.heading', content: { text: 'Independent' } }]);
    if (mode === 'post-fence') fixture.input.revision = 'z'.repeat(43);
    if (mode === 'block-fence') replacement.revision = 'z'.repeat(43);
    if (mode === 'storage') fixture.fail(Object.assign(new Error('Storage full'), { code: '53100' }));
    const controller = new AbortController();
    const authorize = async () => {
      if (mode === 'denied' || mode === 'revoked' && fixture.local()) throw new AdminContentForbiddenError();
      if (mode === 'cancelled' && fixture.local()) controller.abort(new Error('cancelled'));
    };
    await assert.rejects(fixture.save(replacement, authorize, controller.signal), mode === 'denied' || mode === 'revoked' ? AdminContentForbiddenError : mode.endsWith('fence') ? AdminContentConflictError : Error);
    assert.equal(fixture.local(), undefined);
    assert.deepEqual(fixture.blocks(), []);
    assert.equal(fixture.snapshots.length, 0);
    assert.deepEqual(fixture.sourceBlocks[0]?.content, { pattern_id: inheritedPatternId });
    if (mode === 'denied' || mode.endsWith('fence')) assert.equal(fixture.calls.some(call => /INSERT|DELETE|UPDATE post\n/u.test(call.text)), false);
  }
});

test('stored revision/autosave metadata is validated without changing historical fences or unavailable Plugin content', async () => {
  const block = { client_id: 'retained', parent_client_id: null, block_type: 'missing.plugin', sort_order: 0, content: { private: 'Authored' },
    metadata: { name: 'Retained', lock: { move: false, remove: true }, visibility: { mobile: false, tablet: true, desktop: true } } };
  const snapshot = { revision: 'A'.repeat(43), title: 'Before', blocks: { revision: 'B'.repeat(43), blocks: [block] } };
  let stored: unknown = snapshot;
  const client = { query: async (sql: string) => sql.includes('FROM post_revision') ? { rows: [{ id: '4', post_id: '42', author_user_id: '7', author_display_name: 'Editor', snapshot: stored, created_at: new Date('2026-01-02T03:04:05Z'), total: '1' }] }
    : { rows: [{ post_id: '42', base_revision: 'C'.repeat(43), snapshot: stored, updated_at: new Date('2026-01-02T03:04:05Z') }] } } as unknown as PoolClient;
  const repository = new PostgresAdminPostRepository(async (_context, operation) => operation(client));
  assert.deepEqual((await repository.revisions(tenant, '42', 10, 0)).items[0]?.snapshot, snapshot);
  const autosave = await repository.autosave(tenant, '7', '42');
  assert.deepEqual(autosave?.snapshot, snapshot);
  assert.equal(autosave?.base_revision, 'C'.repeat(43));
  assert.equal(autosave?.updated_at, '2026-01-02T03:04:05.000Z');
  const malformed = [null, { ...snapshot, blocks: null }, { ...snapshot, blocks: {} },
    ...[undefined, null, [], { name: ' padded' }, { lock: { move: false } }, { visibility: { mobile: false, tablet: true } }]
      .map(metadata => ({ ...snapshot, blocks: { ...snapshot.blocks, blocks: [{ ...block, metadata }] } }))];
  for (const storedSnapshot of malformed) {
    stored = storedSnapshot;
    await assert.rejects(repository.revisions(tenant, '42', 10, 0), /Stored Page revision or autosave blocks are invalid/u);
    await assert.rejects(repository.autosave(tenant, '7', '42'), /Stored Page revision or autosave blocks are invalid/u);
  }
});

function postRow(overrides: Record<string, unknown> = {}) {
  return {
    id: '42', network_id: '2', site_id: '21', origin_post_id: '42', parent_post_id: null, menu_order: 0, author_user_id: '7', author_display_name: 'Editor', comment_count: '0',
    post_type: 'post', locale: 'en', translation_group_id: '42', title: 'Title', slug: 'title',
    excerpt: '', body_markdown: '', translations: [], category_term_ids: [], category_terms: [], tag_term_ids: [], tag_terms: [],
    distribution_site_ids: [], status: 'draft', visibility: 'public', published_at: null,
    created_at: new Date('2026-08-14T10:00:00Z'), updated_at: new Date('2026-08-14T11:00:00Z'),
    ...overrides,
  };
}

function documentFixture() {
  let row = postRow({ post_type: 'page', template_key: 'default', post_format: 'standard', status: 'published', published_at: new Date('2026-08-01T00:00:00Z') });
  let blocks = [{ id: '1', post_id: '42', client_id: 'heading', parent_client_id: null, block_type: 'core.heading', sort_order: 0, content_json: { text: 'Before' }, metadata_json: { name: 'Heading', lock: { move: true, remove: false }, visibility: { mobile: false, tablet: true, desktop: true } } }];
  const calls: string[] = [];
  const snapshots: unknown[] = [];
  let failBlocks: Error | undefined;
  const client = { query: async (text: string, values: unknown[] = []) => {
    calls.push(text);
    if (text.includes('post.translation_group_id=ANY')) return { rows: [] };
    if (text.includes('SELECT') && text.includes('FROM page_block')) return { rows: blocks };
    if (text.includes('SELECT origin_post_id::TEXT')) return { rows: [{ origin_post_id: '42' }] };
    if (text.includes('INSERT INTO post_revision')) { snapshots.push(JSON.parse(String(values[4]))); return { rows: [] }; }
    if (text.includes('UPDATE post\n')) { row = { ...row, title: String(values[9]), status: String(values[13]), updated_at: new Date('2026-08-15T10:00:00Z') }; return { rows: [] }; }
    if (text.includes('DELETE FROM page_block')) { blocks = []; return { rows: [] }; }
    if (text.includes('INSERT INTO page_block')) {
      if (failBlocks) throw failBlocks;
      blocks.push({ id: String(blocks.length + 1), post_id: '42', client_id: String(values[3]), parent_client_id: null, block_type: String(values[5]), sort_order: Number(values[6]), content_json: JSON.parse(String(values[7])), metadata_json: JSON.parse(String(values[8])) });
      return { rows: [{ id: String(blocks.length) }] };
    }
    if (text.includes('FROM post') && text.includes('SELECT')) return { rows: [row] };
    if (text.includes('INSERT INTO post_autosave')) return { rows: [{ post_id: '42', base_revision: values[4], snapshot: JSON.parse(String(values[5])), updated_at: new Date('2026-08-15T10:00:00Z') }] };
    return { rows: [] };
  } } as unknown as PoolClient;
  const repository = new PostgresAdminPostRepository(async (context, operation) => {
    context.signal?.throwIfAborted();
    const before = structuredClone({ row, blocks, snapshots });
    try { const result = await operation(client); context.signal?.throwIfAborted(); return result; }
    catch (error) { row = before.row; blocks = before.blocks; snapshots.splice(0, snapshots.length, ...before.snapshots); throw error; }
  });
  const currentBlocks = () => ({ revision: createHash('sha256').update(JSON.stringify(blocks.map((block) => [block.client_id, block.parent_client_id, block.block_type, block.sort_order, block.content_json, block.metadata_json]))).digest('base64url'), blocks: blocks.map(({ client_id, parent_client_id, block_type, sort_order, content_json, metadata_json }) => ({ client_id, parent_client_id, block_type, sort_order, content: content_json, metadata: metadata_json })) });
  const input = () => ({ revision: createHash('sha256').update(JSON.stringify(row)).digest('base64url'), locale: 'en', parent_post_id: null, menu_order: 0, translation_post_id: null, title: 'After', slug: 'title', excerpt: '', body_markdown: '', status: 'published' as const, visibility: 'public' as const, published_at: '2026-08-01T00:00:00.000Z', expected_category_term_ids: [], expected_tag_term_ids: [], category_term_ids: [], tag_term_ids: [], distribution_site_ids: [], blocks: { ...currentBlocks(), blocks: [{ ...currentBlocks().blocks[0]!, content: { text: 'After' } }] } });
  return { repository, client, calls, snapshots, input, currentBlocks, row: () => row, fail: (error: Error) => { failBlocks = error; } };
}

test('Page update commits document and blocks on one client and captures the complete prior revision', async () => {
  const fixture = documentFixture();
  const input = fixture.input();
  const authorize = async (client: PoolClient) => { assert.equal(client, fixture.client); };
  const saved = await fixture.repository.update(tenant, '7', '42', input, authorize, undefined, async (client) => { assert.equal(client, fixture.client); return input.blocks; });
  assert.equal(saved.title, 'After');
  assert.equal(fixture.currentBlocks().blocks[0]?.content.text, 'After');
  assert.equal(fixture.snapshots.length, 1);
  const snapshot = fixture.snapshots[0] as { title: string; blocks: { blocks: Array<{ content: { text: string }; metadata: unknown }> } };
  assert.equal(snapshot.title, 'Title');
  assert.equal(snapshot.blocks.blocks[0]?.content.text, 'Before');
  assert.deepEqual(snapshot.blocks.blocks[0]?.metadata, input.blocks.blocks[0]?.metadata);
  assert.deepEqual(fixture.currentBlocks().blocks[0]?.metadata, input.blocks.blocks[0]?.metadata);
  assert.ok(fixture.calls.findIndex((sql) => sql.includes('INSERT INTO post_revision')) < fixture.calls.findIndex((sql) => sql.includes('UPDATE post\n')));
});

test('stale document or block fences and catalog failures reject Page update before any row writes', async () => {
  for (const failure of ['post', 'blocks', 'catalog', 'missing-validator']) {
    const fixture = documentFixture();
    const input = fixture.input();
    if (failure === 'post') input.revision = 'z'.repeat(43);
    if (failure === 'blocks') input.blocks.revision = 'z'.repeat(43);
    const prepare = failure === 'missing-validator' ? undefined : async () => {
      if (failure === 'catalog') throw new Error('Plugin was disabled');
      return input.blocks;
    };
    await assert.rejects(fixture.repository.update(tenant, '7', '42', input, async () => {}, undefined, prepare));
    assert.equal(fixture.row().title, 'Title');
    assert.equal(fixture.currentBlocks().blocks[0]?.content.text, 'Before');
    assert.equal(fixture.calls.some((sql) => /INSERT INTO post_revision|UPDATE post\n|DELETE FROM page_block/u.test(sql)), false);
  }
});

test('block storage failure and cancellation roll back Page metadata and revision effects', async () => {
  for (const cancel of [false, true]) {
    const fixture = documentFixture();
    const input = fixture.input();
    const controller = new AbortController();
    if (!cancel) fixture.fail(Object.assign(new Error('Storage full'), { code: '53100' }));
    const prepare = async () => { if (cancel) controller.abort(new Error('cancelled')); return input.blocks; };
    await assert.rejects(fixture.repository.update(tenant, '7', '42', input, async () => {}, controller.signal, prepare));
    assert.equal(fixture.row().title, 'Title');
    assert.equal(fixture.currentBlocks().blocks[0]?.content.text, 'Before');
    assert.equal(fixture.snapshots.length, 0);
  }
});

test('lost Page update receipts replay the same document and blocks without a second revision', async () => {
  const fixture = documentFixture();
  const input = fixture.input();
  const prepare = async () => input.blocks;
  const first = await fixture.repository.update(tenant, '7', '42', input, async () => {}, undefined, prepare);
  const second = await fixture.repository.update(tenant, '7', '42', input, async () => {}, undefined, prepare);
  assert.equal(first.revision, second.revision);
  assert.equal(fixture.snapshots.length, 1);
});

test('durable Page autosave retains blocks but never changes the public document or tree', async () => {
  const fixture = documentFixture();
  const input = fixture.input();
  const saved = await fixture.repository.replaceAutosave(tenant, '7', '42', input.revision, input, async () => {}, undefined, async () => input.blocks);
  assert.deepEqual(saved.snapshot.blocks, input.blocks);
  assert.equal(fixture.row().title, 'Title');
  assert.equal(fixture.currentBlocks().blocks[0]?.content.text, 'Before');
  assert.equal(fixture.snapshots.length, 0);
  assert.equal(fixture.calls.some((sql) => /UPDATE post\n|DELETE FROM page_block/u.test(sql)), false);
});

test('stale block autosave cannot overwrite the prior recovery snapshot', async () => {
  const fixture = documentFixture();
  const input = fixture.input(); input.blocks.revision = 'z'.repeat(43);
  await assert.rejects(fixture.repository.replaceAutosave(tenant, '7', '42', input.revision, input, async () => {}, undefined, async () => input.blocks));
  assert.equal(fixture.calls.some((sql) => sql.includes('INSERT INTO post_autosave')), false);
});
