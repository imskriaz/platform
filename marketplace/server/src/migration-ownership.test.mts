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
