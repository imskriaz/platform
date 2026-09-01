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
  const calls: Array<{ text: string; values?: readonly unknown[] }> = [];
  const responses = [
    { rows: [{
      total: '1', permalink_structure: '/%postname%/', archive_template: 'category', archive_label: 'Platform news', id: '42', author_user_id: '7', author_slug: 'editor', post_type: 'post',
      source_site_id: '22', locale: 'en', primary_locale: 'en', title: 'Title', slug: 'title',
      excerpt: '', body_markdown: 'Body', category_term_ids: ['3'], tag_term_ids: ['4'],
      primary_category_slug: 'news', published_at: new Date('2026-08-14T10:00:00Z'),
      created_at: new Date('2026-08-13T10:00:00Z'), updated_at: new Date('2026-08-14T11:00:00Z'),
    }] },
  ];
  const client = {
    query: async (text: string, values?: readonly unknown[]) => {
      calls.push({ text, values });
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
  assert.match(calls[0]?.text ?? '', /effective_published_site_posts/u);
  assert.match(calls[0]?.text ?? '', /ORDER BY COALESCE\(published_at, created_at\) DESC,id DESC/u);
  assert.match(calls[0]?.text ?? '', /DISTINCT ON \(post\.translation_group_id\)/u);
  assert.match(calls[0]?.text ?? '', /to_tsvector/u);
  assert.match(calls[0]?.text ?? '', /term\.taxonomy = 'category'/u);
  assert.deepEqual(calls[0]?.values, ['2', '21', ['post', 'events.item'], 25, 10, 'bn', '', 'platform-news', '', '']);
  assert.equal(result.total, 1);
  assert.equal(result.items[0]?.sourceSiteId, '22');
  assert.equal(result.permalinkStructure, '/%postname%/');
  assert.deepEqual(result.archiveContext, { template: 'category', label: 'Platform news' });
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
