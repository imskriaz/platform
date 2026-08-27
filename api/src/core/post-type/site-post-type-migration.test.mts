import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

test('stores Site post types and Post Field values as forced-RLS relational authorities', async () => {
  const source = await readFile(new URL('../../../db/migrations/00043_site_post_types.sql', import.meta.url), 'utf8');
  assert.match(source, /CREATE TABLE site_post_type/u);
  assert.match(source, /PRIMARY KEY \(network_id, site_id, post_type\)/u);
  assert.match(source, /editor_features VARCHAR\(80\)\[\]/u);
  assert.match(source, /CREATE TABLE post_field_value/u);
  assert.match(source, /FOREIGN KEY \(post_id, network_id, site_id\)[\s\S]*REFERENCES post/u);
  assert.match(source, /post_field_value_definition_is_valid/u);
  assert.match(source, /root\.context_key = 'post'/u);
  assert.match(source, /ALTER TABLE site_post_type FORCE ROW LEVEL SECURITY/u);
  assert.match(source, /ALTER TABLE post_field_value FORCE ROW LEVEL SECURITY/u);
});
