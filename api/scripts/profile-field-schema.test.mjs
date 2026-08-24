import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const schema = await readFile(new URL('../db/migrations/00001_schema.sql', import.meta.url), 'utf8');

test('stores Profile values globally while memberships remain Network-scoped', () => {
  assert.match(schema, /record_type = 'membership'\s+AND network_id IS NOT NULL/u);
  assert.match(schema, /record_type = 'field'\s+AND network_id IS NULL/u);
  assert.match(schema, /CREATE UNIQUE INDEX user_data_user_field_unique\s+ON user_data \(user_id, field_id, occurrence_path\)\s+WHERE record_type = 'field'/u);
  assert.match(schema, /user_data_field_fk FOREIGN KEY \(field_id\)\s+REFERENCES fields\(id\)/u);
});

test('enforces field group, schema root, and form answer boundaries', () => {
  assert.match(schema, /field_groups_parent_fk FOREIGN KEY \(\s+parent_group_id, network_scope_id, site_scope_id, context_key, schema_key/u);
  assert.match(schema, /CREATE TRIGGER fields_schema_membership_check/u);
  assert.match(schema, /form_group_fk FOREIGN KEY \(field_group_id, network_id, site_id\)/u);
  assert.match(schema, /CREATE TRIGGER form_field_group_check/u);
  assert.match(schema, /CREATE TRIGGER form_data_field_check/u);
});

test('limits definition writes to the matching administration authority', () => {
  assert.match(schema, /CREATE POLICY field_groups_write[\s\S]*app_is_network_admin\(\)[\s\S]*app_is_site_admin\(\)/u);
  assert.match(schema, /CREATE POLICY field_meta_write[\s\S]*app_is_network_admin\(\)[\s\S]*app_network_matches\(network_id\)/u);
  assert.doesNotMatch(schema, /record_type = 'membership'[\s\S]{0,100}OR app_user_matches\(user_id\)/u);
});
