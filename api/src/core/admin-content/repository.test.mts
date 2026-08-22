import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient, QueryResult } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import { PostgresAdminPostRepository, PostgresAdminTermRepository } from './repository.ts';

const tenant: TenantContext = { network_id: '2', network_name: 'Network', site_id: '21', site_name: 'Site', site_icon_url: null, url: 'http://site.test', scope: 'site', surface: 'website', access_mode: 'public', origin: 'http://site.test', path_prefix: '/' };

test('admin post repository carries authenticated RLS context and deterministic bounds', async () => {
  const calls: Array<{ text: string; values?: readonly unknown[] }> = [];
  const responses = [
    { rows: [{ total: '1' }] },
    { rows: [{ id: '42', network_id: '2', site_id: '21', author_user_id: '7', post_type: 'post', locale: 'en', translation_group_id: '42', title: 'Title', slug: 'title', excerpt: '', body_markdown: '', translations: [], category_term_ids: [], tag_term_ids: [], distribution_site_ids: [], status: 'draft', visibility: 'public', published_at: null, created_at: new Date('2026-08-14T10:00:00Z'), updated_at: new Date('2026-08-14T11:00:00Z') }] },
  ];
  const client = { query: async (text: string, values?: readonly unknown[]) => { calls.push({ text, values }); return responses.shift() as QueryResult<never>; } } as unknown as PoolClient;
  const repository = new PostgresAdminPostRepository(async (context, operation) => { assert.deepEqual(context, { networkId: '2', siteId: '21', userId: '7' }); return operation(client); });
  const result = await repository.list(tenant, { post_type: 'post', limit: 50, offset: 0 }, { userId: '7', readOwn: true, readOthers: false, readPrivate: false });
  assert.equal(calls.length, 2);
  assert.match(calls[1]?.text ?? '', /ORDER BY updated_at DESC, id DESC/u);
  assert.deepEqual(calls[1]?.values?.slice(-2), [50, 0]);
  assert.equal(result.items[0]?.translations.length, 0);
});

test('admin term repository maps counted rows under Network RLS', async () => {
  let call = 0;
  const client = { query: async () => ({ rows: call++ === 0 ? [{ total: '0' }] : [] }) } as unknown as PoolClient;
  const repository = new PostgresAdminTermRepository(async (context, operation) => { assert.deepEqual(context, { networkId: '2', siteId: '21' }); return operation(client); });
  const result = await repository.list(tenant, { taxonomy: 'category', limit: 50, offset: 0 });
  assert.deepEqual(result, { items: [], page: { limit: 50, offset: 0, total: 0 } });
});

test('admin post creation is one RLS transaction with atomic related writes', async () => {
  const calls: Array<{ text: string; values?: readonly unknown[] }> = [];
  const row = {
    id: '42', network_id: '2', site_id: '21', author_user_id: '7', post_type: 'post', locale: 'en',
    translation_group_id: '42', title: 'Title', slug: 'title', excerpt: '', body_markdown: '',
    translations: [], category_term_ids: [], tag_term_ids: [], distribution_site_ids: [], status: 'draft',
    visibility: 'public', published_at: null, created_at: new Date('2026-08-14T10:00:00Z'),
    updated_at: new Date('2026-08-14T11:00:00Z'),
  };
  const responses = [
    { rows: [{ id: '9' }] }, // translation-group sequence
    { rows: [{ id: '42' }] }, // inserted post
    { rows: [] }, // category replacement
    { rows: [] }, // tag replacement
    { rows: [] }, // distribution replacement
    { rows: [row] }, // authoritative response
  ];
  const client = {
    query: async (text: string, values?: readonly unknown[]) => {
      calls.push({ text, values });
      return responses.shift() as QueryResult<never>;
    },
  } as unknown as PoolClient;
  const repository = new PostgresAdminPostRepository(async (context, operation) => {
    assert.deepEqual(context, { networkId: '2', siteId: '21', userId: '7' });
    return operation(client);
  });
  const result = await repository.create(tenant, '7', {
    post_type: 'post', locale: 'en', translation_post_id: null, visibility: 'public',
    title: 'Title', slug: 'title', excerpt: '', body_markdown: '', category_term_ids: [],
    tag_term_ids: [], distribution_site_ids: [],
  });
  assert.equal(result.id, '42');
  assert.equal(calls.length, 6);
  assert.match(calls[2]?.text ?? '', /DELETE FROM term_relationship/u);
  assert.match(calls[4]?.text ?? '', /DELETE FROM post_distribution/u);
});

test('admin term creation returns the counted generated term contract', async () => {
  const row = {
    id: '5', network_id: '2', parent_term_id: null, taxonomy: 'category', name: 'News', slug: 'news',
    description: '', sort_order: 0, status: 'active', post_count: '0',
    created_at: new Date('2026-08-14T10:00:00Z'), updated_at: new Date('2026-08-14T11:00:00Z'),
  };
  const responses = [{ rows: [{ id: '5' }] }, { rows: [row] }];
  const client = { query: async () => responses.shift() as QueryResult<never> } as unknown as PoolClient;
  const repository = new PostgresAdminTermRepository(async (context, operation) => {
    assert.deepEqual(context, { networkId: '2', siteId: '21' });
    return operation(client);
  });
  const result = await repository.create(tenant, {
    taxonomy: 'category', parent_term_id: null, name: 'News', slug: 'news', description: '', sort_order: 0,
  });
  assert.equal(result.taxonomy, 'category');
  assert.equal(result.post_count, 0);
});
