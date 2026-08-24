import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migrationPath = new URL('../../../db/migrations/00014_content_hierarchy.sql', import.meta.url);

test('content hierarchy preserves immutable origin identity and exact-Network writes', async () => {
  const sql = await readFile(migrationPath, 'utf8');
  const hardening = await readFile(
    new URL('../../../db/migrations/00004_backend_hardening.sql', import.meta.url),
    'utf8',
  );

  assert.match(sql, /origin_post_id BIGINT/u);
  assert.match(sql, /UNIQUE \(network_id, site_id, origin_post_id\)/u);
  assert.match(sql, /NEW\.origin_post_id IS DISTINCT FROM OLD\.origin_post_id/u);
  assert.match(sql, /root_post\.surface IS DISTINCT FROM target_surface/u);
  assert.match(sql, /network_ancestor_chain\(NEW\.network_id\)/u);
  assert.match(hardening, /post_site_insert[\s\S]*app_network_matches\(network_id\)[\s\S]*app_site_matches\(site_id\)/u);
  assert.doesNotMatch(sql, /DROP POLICY IF EXISTS post_site_(?:insert|update|delete)/u);
});

test('effective content is nearest-row, surface-mapped, and public-only', async () => {
  const sql = await readFile(migrationPath, 'utf8');
  const functionBody = sql.slice(sql.indexOf('CREATE FUNCTION effective_published_site_posts'));

  assert.match(functionBody, /source_site\.surface = target\.surface/u);
  assert.match(functionBody, /candidate\.status = 'published'/u);
  assert.match(functionBody, /candidate\.visibility = 'public'/u);
  assert.match(functionBody, /candidate\.published_at <= NOW\(\)/u);
  assert.match(functionBody, /DISTINCT ON \(ranked\.origin_post_id\)/u);
  assert.match(functionBody, /ranked\.inheritance_depth DESC/u);
  assert.match(functionBody, /FROM selected[\s\S]*selected\.status = 'published'/u);
  assert.match(functionBody, /JOIN post_distribution AS distribution/u);
});

test('ancestor draft and private rows are not broadly exposed by RLS', async () => {
  const sql = await readFile(migrationPath, 'utf8');
  const policy = sql.slice(sql.indexOf('CREATE POLICY post_site_read'), sql.indexOf('DROP POLICY IF EXISTS page_block_site_read'));

  assert.match(policy, /status = 'published'/u);
  assert.match(policy, /visibility = 'public'/u);
  assert.match(policy, /published_at <= NOW\(\)/u);
  assert.doesNotMatch(policy, /app_network_matches\(post\.network_id\)/u);
});
