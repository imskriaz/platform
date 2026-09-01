import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PostgreSQLPluginMarketplaceRepository } from './repository.ts';
import type { MarketplaceDatabaseClient } from './types.ts';

test('Marketplace count and page reads share the indexed full-text predicate', async () => {
  const queries: { sql: string; values: readonly unknown[] }[] = [];
  const repository = new PostgreSQLPluginMarketplaceRepository(async (_context, operation) => operation({
    async query(sql: string, values: readonly unknown[] = []) {
      queries.push({ sql, values });
      return /COUNT\(\*\)/u.test(sql) ? { rows: [{ total: '0' }] } : { rows: [] };
    },
  } as unknown as MarketplaceDatabaseClient));

  const result = await repository.public_list({ search: 'release notes', limit: 20, offset: 0 });

  assert.deepEqual(result, { items: [], page: { limit: 20, offset: 0, total: 0 } });
  assert.equal(queries.length, 2);
  for (const query of queries) {
    assert.match(query.sql, /entry\.status = \$1/u);
    assert.match(query.sql, /to_tsvector\('simple', entry\.name \|\| ' ' \|\| entry\.summary\) @@ websearch_to_tsquery\('simple', \$2\)/u);
    assert.deepEqual(query.values.slice(0, 2), ['published', 'release notes']);
  }
  assert.match(queries[1]!.sql, /ORDER BY entry\.updated_at DESC, entry\.id DESC LIMIT \$3 OFFSET \$4/u);
  assert.deepEqual(queries[1]!.values, ['published', 'release notes', 20, 0]);
});

test('exact release reads use the release primary key without a nullable planner branch', async () => {
  let query: { sql: string; values: readonly unknown[] } | undefined;
  const repository = new PostgreSQLPluginMarketplaceRepository(async (_context, operation) => operation({
    async query(sql: string, values: readonly unknown[] = []) { query = { sql, values }; return { rows: [] }; },
  } as unknown as MarketplaceDatabaseClient));

  await repository.public_release('sample', '42');

  assert.match(query!.sql, /candidate\.plugin_marketplace_entry_id = entry\.id AND candidate\.id = \$2::BIGINT/u);
  assert.doesNotMatch(query!.sql, /\$2::BIGINT IS NULL/u);
  assert.doesNotMatch(query!.sql, /ORDER BY candidate\.reviewed_at/u);
  assert.deepEqual(query!.values, ['sample', '42']);
});

test('unfiltered and publisher-owned directories keep valid deterministic pagination SQL', async () => {
  const queries: { sql: string; values: readonly unknown[] }[] = [];
  const repository = new PostgreSQLPluginMarketplaceRepository(async (_context, operation) => operation({
    async query(sql: string, values: readonly unknown[] = []) {
      queries.push({ sql, values: [...values] });
      return /COUNT\(\*\)/u.test(sql) ? { rows: [{ total: '0' }] } : { rows: [] };
    },
  } as unknown as MarketplaceDatabaseClient));

  await repository.admin_list({ limit: 10, offset: 20 }, {});
  assert.doesNotMatch(queries[0]!.sql, /WHERE\s*$/u);
  assert.deepEqual(queries[0]!.values, []);
  assert.match(queries[1]!.sql, /pending ON TRUE ORDER BY entry\.updated_at DESC, entry\.id DESC LIMIT \$1 OFFSET \$2/u);
  assert.deepEqual(queries[1]!.values, [10, 20]);

  queries.length = 0;
  await repository.admin_list({ owner_user_id: '7', limit: 10, offset: 0 }, {});
  assert.match(queries[0]!.sql, /WHERE entry\.owner_user_id = \$1::BIGINT/u);
  assert.deepEqual(queries[0]!.values, ['7']);
  assert.match(queries[1]!.sql, /LIMIT \$2 OFFSET \$3/u);
  assert.deepEqual(queries[1]!.values, ['7', 10, 0]);
});

test('latest release reads keep the reviewed-channel access path without an unused parameter', async () => {
  let query: { sql: string; values: readonly unknown[] } | undefined;
  const repository = new PostgreSQLPluginMarketplaceRepository(async (_context, operation) => operation({
    async query(sql: string, values: readonly unknown[] = []) { query = { sql, values }; return { rows: [] }; },
  } as unknown as MarketplaceDatabaseClient));

  await repository.public_release('sample');

  assert.match(query!.sql, /candidate\.plugin_marketplace_entry_id = entry\.id AND candidate\.status = 'approved' ORDER BY candidate\.reviewed_at DESC/u);
  assert.deepEqual(query!.values, ['sample']);
});

test('dependency release lookup uses canonical key and exact approved version', async () => {
  let query: { sql: string; values: readonly unknown[] } | undefined;
  const repository = new PostgreSQLPluginMarketplaceRepository(async (_context, operation) => operation({
    async query(sql: string, values: readonly unknown[] = []) { query = { sql, values }; return { rows: [] }; },
  } as unknown as MarketplaceDatabaseClient));
  await repository.public_dependency('provider', '2.0.0');
  assert.match(query!.sql, /entry\.plugin_key = \$1 AND release\.version = \$2/u);
  assert.match(query!.sql, /entry\.slug AS marketplace_slug/u);
  assert.match(query!.sql, /release\.status = 'approved'/u);
  assert.deepEqual(query!.values, ['provider', '2.0.0']);
});

test('Marketplace service normalizes search once before repository access', async () => {
  const source = await readFile(new URL('./service.ts', import.meta.url), 'utf8');
  assert.match(source, /search\?\.trim\(\) \? \{ search: search\.trim\(\) \} : \{\}/u);
});
