import assert from 'node:assert/strict';
import test from 'node:test';
import { NetworkSiteRepositoryImpl } from './network-sites.ts';

test('network enrichment pages networks before correlated counts', async () => {
  const queries: string[] = [];
  const client = { query: async (sql: string) => {
    queries.push(sql);
    return { rows: queries.length === 1 ? [{ total: '0' }] : [] };
  } };
  await new NetworkSiteRepositoryImpl().networks(client as never, { limit: 20, offset: 40, search: '' });
  assert.match(queries[1] ?? '', /WITH page AS MATERIALIZED/u);
  assert.match(queries[1] ?? '', /LIMIT \$2 OFFSET \$3/u);
  assert.match(queries[1] ?? '', /FROM page AS network/u);
  assert.ok((queries[1] ?? '').indexOf('LIMIT $2 OFFSET $3') < (queries[1] ?? '').indexOf('COUNT(*)'));
});

test('site settings aggregate only the bounded site page', async () => {
  const queries: string[] = [];
  const client = { query: async (sql: string) => {
    queries.push(sql);
    return { rows: queries.length === 1 ? [{ total: '0' }] : [] };
  } };
  await new NetworkSiteRepositoryImpl().sites(client as never, { limit: 20, offset: 40, search: '' });
  assert.match(queries[1] ?? '', /WITH page AS MATERIALIZED/u);
  assert.match(queries[1] ?? '', /FROM page AS site/u);
  assert.match(queries[1] ?? '', /LEFT JOIN LATERAL/u);
  assert.match(queries[1] ?? '', /setting\.network_id=site\.network_id/u);
  assert.ok(!(queries[1] ?? '').includes('GROUP BY site.id'));
});
