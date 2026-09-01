import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('marketplace migration declares three independent authorities', async () => {
  const migration = await readFile(new URL('../db/migrations/00009_plugin_theme_marketplace.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE TABLE plugin_marketplace_entries/u);
  assert.match(migration, /CREATE TABLE theme_marketplace_entries/u);
  assert.match(migration, /CREATE TABLE language_marketplace_entries/u);
  assert.match(migration, /language_marketplace_releases_review_shape/u);
  assert.match(migration, /language_marketplace_releases_one_submitted_idx/u);
  assert.match(migration, /validate_language_marketplace_release/u);
  assert.doesNotMatch(migration, /CREATE TABLE\s+marketplace_entries\s*\(/u);
});

test('signed-release cutover quarantines unsigned releases across every authority', async () => {
  const migration = await readFile(new URL('../db/migrations/00010_signed_release_attestations.sql', import.meta.url), 'utf8');
  assert.match(migration, /ARRAY\['plugin', 'theme', 'language'\]/u);
  assert.match(migration, /ADD COLUMN attestation_key_id VARCHAR\(64\)/u);
  assert.match(migration, /ADD COLUMN attestation_signature VARCHAR\(86\)/u);
  assert.match(migration, /status = ''quarantined''[\s\S]+status IN \(''submitted'', ''approved''\)/u);
  assert.match(migration, /attestation_signature ~ ''\^\[A-Za-z0-9_-\]\{86\}\$''/u);
  assert.match(migration, /irreversible trust cutover/u);
  assert.doesNotMatch(migration, /unsigned fallback/iu);
});

test('Marketplace directory indexes match full-text, ordering, and channel reads', async () => {
  const migration = await readFile(new URL('../db/migrations/00011_marketplace_directory_indexes.sql', import.meta.url), 'utf8');
  assert.match(migration, /ARRAY\['plugin', 'theme', 'language'\]/u);
  assert.match(migration, /DROP INDEX %I/u);
  assert.match(migration, /status, updated_at DESC, id DESC/u);
  assert.match(migration, /entries_updated_idx/u);
  assert.match(migration, /USING GIN \(to_tsvector\(''simple'', name \|\| '' '' \|\| summary\)\)/u);
  assert.match(migration, /POSITION\(''-'' IN version\) > 0/u);
  assert.match(migration, /WHERE status = ''approved''/u);
  assert.match(migration, /irreversible current-state performance cutover/u);
});
