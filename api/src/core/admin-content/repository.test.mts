import { createPostCommandKey } from '@platform/api-client/post-creation-command';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import type { PoolClient, QueryResult } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import { PostgresAdminPostRepository, PostgresAdminTermRepository } from './repository.ts';
import type { TransactionContext } from '../../database/pool.ts';
import { AdminContentForbiddenError } from './errors.ts';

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
      if (text.includes('FROM page_block AS block')) return { rows: [] };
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
