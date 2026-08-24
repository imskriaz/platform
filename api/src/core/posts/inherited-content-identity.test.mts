import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = new URL('../../../db/migrations/00021_inherited_content_identity.sql', import.meta.url);
const repository = new URL('../admin-content/repository.ts', import.meta.url);

test('inherited taxonomy terms use one immutable nearest-ancestor identity', async () => {
  const sql = await readFile(migration, 'utf8');

  assert.match(sql, /origin_term_id BIGINT/u);
  assert.match(sql, /UNIQUE \(network_id, origin_term_id\)/u);
  assert.match(sql, /NEW\.origin_term_id IS DISTINCT FROM OLD\.origin_term_id/u);
  assert.match(sql, /network_ancestor_chain\(NEW\.network_id\)/u);
  assert.match(sql, /CREATE FUNCTION effective_network_terms/u);
  assert.match(sql, /DISTINCT ON \(candidate\.origin_term_id\)/u);
  assert.match(sql, /candidate\.inheritance_depth DESC/u);
  assert.match(sql, /app_network_ancestor_matches\(network_id\)/u);
  assert.match(sql, /term_lock_network_hierarchy/u);
  assert.match(sql, /Network reparent would invalidate inherited data: term_origin/u);
});

test('post overrides materialize exact-child terms and resolve effective translations', async () => {
  const source = await readFile(repository, 'utf8');

  assert.match(source, /effective_network_terms\(\$1::BIGINT\)[\s\S]*term\.id = ANY\(\$3::BIGINT\[\]\)/u);
  assert.match(source, /INSERT INTO term \([\s\S]*origin_term_id/u);
  assert.match(source, /INSERT INTO term_relationship[\s\S]*localTermIDs/u);
  assert.match(source, /WITH effective AS \(\$\{EFFECTIVE_ADMIN_POSTS\}\)[\s\S]*WHERE post\.id = \$3::BIGINT/u);
  assert.match(source, /source\.translation_group_id/u);
  assert.match(source, /withEffectiveTranslations/u);
});
