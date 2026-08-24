import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migrationUrl = new URL('../db/migrations/00012_profile_field_hierarchy.sql', import.meta.url);

test('Profile hierarchy migration preserves immutable identity and exact-owner writes', async () => {
  const sql = await readFile(migrationUrl, 'utf8');

  assert.match(sql, /CREATE TABLE field_group_meta/u);
  assert.match(sql, /ALTER TABLE field_group_meta FORCE ROW LEVEL SECURITY/u);
  assert.match(sql, /UNIQUE \(field_group_id, network_id, meta_key\)/u);
  assert.match(sql, /network_ancestor_chain\(/u);
  assert.match(sql, /app_network_matches\(network_id\)/u);
  assert.match(sql, /schema_root\.network_id IN/u);
  assert.doesNotMatch(sql, /field_key[^\n]*network_override/iu);
});
