import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migrationURL = new URL('../../../db/migrations/00037_term_translation_identity.sql', import.meta.url);

test('taxonomy translations have one stable locale-scoped identity authority', async () => {
  const sql = await readFile(migrationURL, 'utf8');
  assert.match(sql, /ADD COLUMN translation_group_id BIGINT/u);
  assert.match(sql, /UPDATE term SET translation_group_id = origin_term_id/u);
  assert.match(sql, /SET CONSTRAINTS term_origin_fk IMMEDIATE/u);
  assert.match(sql, /SET CONSTRAINTS term_origin_fk DEFERRED/u);
  assert.match(sql, /UNIQUE \(network_id, taxonomy, translation_group_id, locale\)/u);
  assert.match(sql, /term_translation_lookup_idx/u);
  assert.match(sql, /GRANT USAGE, SELECT, UPDATE ON SEQUENCE term_translation_group_id_seq TO app_runtime/u);
});
