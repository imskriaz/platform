import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient, QueryResult } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import { PublishedPostRepository, type TransactionRunner } from './repository.ts';

const tenant: TenantContext = {
  network_id: '2', network_name: 'Network', site_id: '21', site_name: 'Site',
  site_icon_url: null, url: 'http://www.example.localhost:3000', scope: 'site',
  status: 'public', origin: 'http://www.example.localhost:3000', path_prefix: '/',
};

test('runs the public list under resolved tenant RLS context with bounded deterministic SQL', async () => {
  const calls: Array<{ name?: string; text: string; values?: readonly unknown[] }> = [];
  const responses = [
    { rows: [{
      total: '1', permalink_structure: '/%postname%/', archive_template: 'category', archive_label: 'Platform news', id: '42', author_user_id: '7', author_slug: 'editor', post_type: 'post', template_key: 'page',
      source_site_id: '22', locale: 'en', primary_locale: 'en', title: 'Title', slug: 'title',
      excerpt: '', body_markdown: 'Body', category_term_ids: ['3'], tag_term_ids: ['4'],
      primary_category_slug: 'news', published_at: new Date('2026-08-14T10:00:00Z'),
      created_at: new Date('2026-08-13T10:00:00Z'), updated_at: new Date('2026-08-14T11:00:00Z'),
    }] },
  ];
  const client = {
    query: async (query: { name?: string; text: string; values?: readonly unknown[] }) => {
      calls.push(query);
      return responses.shift() as QueryResult<never>;
    },
  } as unknown as PoolClient;
  const transaction: TransactionRunner = async (context, operation) => {
    assert.deepEqual(context, { networkId: '2', siteId: '21' });
    return operation(client);
  };

  const result = await new PublishedPostRepository(transaction).listPublished(
    tenant,
    { limit: 25, offset: 10, locale: 'bn', category: 'platform-news' },
    ['post', 'events.item'],
  );

  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.name, 'platform-published-posts-v4');
  assert.match(calls[0]?.text ?? '', /post\.template_key/u);
  assert.match(calls[0]?.text ?? '', /effective_published_site_posts/u);
  assert.match(calls[0]?.text ?? '', /ORDER BY COALESCE\(published_at, created_at\) DESC,id DESC/u);
  assert.match(calls[0]?.text ?? '', /DISTINCT ON \(post\.translation_group_id\)/u);
  assert.match(calls[0]?.text ?? '', /to_tsvector/u);
  assert.match(calls[0]?.text ?? '', /term\.taxonomy = 'category'/u);
  assert.deepEqual(calls[0]?.values, ['2', '21', ['post', 'events.item'], 25, 10, 'bn', '', 'platform-news', '', '', null]);
  assert.equal(result.total, 1);
  assert.equal(result.items[0]?.sourceSiteId, '22');
  assert.equal(result.items[0]?.templateKey, 'page');
  assert.equal(result.permalinkStructure, '/%postname%/');
  assert.deepEqual(result.archiveContext, { template: 'category', label: 'Platform news' });
});

test('exact lookup binds the ID within effective published public content instead of scanning a client page', async () => {
  let captured: { text: string; values: unknown[] } | undefined;
  const client = { query: async (query: typeof captured) => { captured = query; return { rows: [{ total: '0', permalink_structure: '', id: null }] }; } } as unknown as PoolClient;
  const repository = new PublishedPostRepository(async (_context, operation) => operation(client));
  const result = await repository.listPublished(tenant, { limit: 1, offset: 0, post_id: '9223372036854775807' }, ['page']);
  assert.deepEqual(result.items, []);
  assert.match(captured!.text, /\(\$11::BIGINT IS NULL OR post\.id = \$11::BIGINT\)/u);
  assert.equal(captured!.values[10], '9223372036854775807');
});

test('rejects an unsafe PostgreSQL count instead of losing precision', async () => {
  const client = {
    query: async () => ({ rows: [{ total: '9007199254740992', permalink_structure: '', id: null }] }),
  } as unknown as PoolClient;
  const transaction: TransactionRunner = async (_context, operation) => operation(client);
  await assert.rejects(
    new PublishedPostRepository(transaction).listPublished(
      tenant,
      { limit: 50, offset: 0 },
      ['post'],
    ),
    /supported range/u,
  );
});

test('reference SQL projects four scalar fields and shares the public visibility, locale and filter authority', async () => {
  const calls: { name?: string; text: string; values: unknown[] }[] = [];
  const client = { query: async (query: typeof calls[number]) => {
    calls.push(query);
    return { rows: query.name === 'platform-published-references-v1'
      ? [{ id: '42', title: 'Title', slug: 'title', post_type: 'page' }]
      : [{ total: '0', permalink_structure: '', id: null }] };
  } } as unknown as PoolClient;
  const repository = new PublishedPostRepository(async (context, operation) => {
    assert.deepEqual(context, { networkId: tenant.network_id, siteId: tenant.site_id }); return operation(client);
  });
  const input = { limit: 200, post_id: '42', search: 'body words', locale: 'bn' };
  const references = await repository.listPublishedReferences(tenant, input, ['page']);
  await repository.listPublished(tenant, { ...input, offset: 0 }, ['page']);
  assert.deepEqual(references, [{ id: '42', title: 'Title', slug: 'title', post_type: 'page' }]);
  const query = calls[0]!; const full = calls[1]!;
  assert.deepEqual(query.values, full.values);
  assert.match(query.text, /SELECT id,title,slug,post_type FROM locale_posts/u);
  const projection = query.text.slice(query.text.indexOf('SELECT DISTINCT ON'), query.text.indexOf('FROM effective_posts'));
  assert.doesNotMatch(projection, /body_markdown|excerpt|term_relationship|author_slug|template_key/u);
  const commonFilter = full.text.slice(full.text.indexOf('FROM effective_posts'), full.text.indexOf('          visible_count AS')).trim().replace(/,$/u, '');
  assert.ok(query.text.includes(commonFilter));
  assert.match(query.text, /COALESCE\(post\.body_markdown, ''\)/u, 'Reference search preserves full public-content search semantics inside PostgreSQL.');
  assert.doesNotMatch(query.text, /visible_count|archive_context|permalink_structure/u);
});
