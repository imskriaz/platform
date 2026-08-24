import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(
  new URL('../db/migrations/00013_user_policy_hierarchy.sql', import.meta.url),
  'utf8',
);

test('effective memberships choose one nearest ancestor row per global user id', () => {
  assert.match(migration, /CREATE FUNCTION effective_network_memberships\(target_network_id BIGINT\)/u);
  assert.match(migration, /DISTINCT ON \(membership\.user_id\)/u);
  assert.match(migration, /ORDER BY membership\.user_id, ancestor\.depth DESC/u);
});

test('Member Types resolve Platform then root-to-child directives by stable key', () => {
  assert.match(migration, /CREATE OR REPLACE FUNCTION effective_member_type_id/u);
  assert.match(migration, /definition\.member_type_key = target_member_type_key/u);
  assert.match(migration, /ORDER BY candidates\.depth DESC/u);
  assert.match(migration, /nearest\.definition_state = 'defined'/u);
});

test('Member Type definition writes validate only the affected identity and branch', () => {
  assert.match(migration, /CREATE INDEX user_data_member_type_integrity_idx[\s\S]*\(member_type_key, network_id\)/u);
  assert.match(migration, /CREATE FUNCTION assert_assigned_member_type_scope_valid/u);
  assert.match(migration, /network_descendant_chain\(changed_network_id\)/u);
  assert.match(migration, /membership\.member_type_key = changed_member_type_key/u);
  assert.match(migration, /FOR EACH ROW EXECUTE FUNCTION ensure_assigned_member_types_remain_valid/u);
  assert.doesNotMatch(migration, /FOR EACH STATEMENT EXECUTE FUNCTION ensure_assigned_member_types_remain_valid/u);
});

test('hierarchy reads are widened without widening exact-scope writes', () => {
  assert.match(migration, /app_network_ancestor_matches\(member_types\.network_id\)/u);
  assert.match(migration, /app_network_ancestor_matches\(roles\.network_id\)/u);
  assert.doesNotMatch(migration, /DROP POLICY (?:user_data_write|member_types_write|roles_write|role_assignments_write)/u);
});
