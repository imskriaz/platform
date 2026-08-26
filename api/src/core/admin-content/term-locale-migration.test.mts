import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migrationPath = new URL('../../../db/migrations/00034_term_locale.sql', import.meta.url);

test('taxonomy terms use one explicit locale authority', async () => {
  const sql = await readFile(migrationPath, 'utf8');

  assert.match(sql, /ALTER TABLE term ADD COLUMN locale VARCHAR\(20\)/u);
  assert.match(sql, /SET locale = network\.default_locale/u);
  assert.match(sql, /UNIQUE \(network_id, taxonomy, locale, slug\)/u);
  assert.match(sql, /term\.locale <> post\.locale/u);
  assert.match(sql, /parent\.locale = NEW\.locale/u);
  assert.match(sql, /a term language is immutable/u);
  assert.match(sql, /DEFERRABLE INITIALLY DEFERRED/u);
});
