import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const migration = readFileSync(
  new URL('../db/migrations/00018_hierarchy_runtime_parity.sql', import.meta.url),
  'utf8',
);

test('single-member lookup filters before nearest-ancestor selection', () => {
  const functionBody = migration.match(
    /CREATE OR REPLACE FUNCTION effective_network_membership[\s\S]*?\n\$\$;/u,
  )?.[0] ?? '';
  assert.match(functionBody, /membership\.membership_user_id = target_user_id/u);
  assert.match(functionBody, /ORDER BY ancestor\.depth DESC[\s\S]*LIMIT 1/u);
  assert.doesNotMatch(functionBody, /effective_network_memberships\(/u);
});

test('administrators can see non-active effective members while public reads remain active-only', () => {
  assert.match(migration, /app_is_network_admin\(\)[\s\S]*app_is_site_admin\(\)/u);
  assert.match(migration, /users\.status = 'active'[\s\S]*membership\.membership_status = 'active'/u);
});

test('membership rows are administrator-owned while users retain their global field values', () => {
  const policy = migration.match(
    /CREATE POLICY user_data_write[\s\S]*?\n    \);/u,
  )?.[0] ?? '';
  assert.match(policy, /record_type = 'membership'[\s\S]*app_is_network_admin\(\)/u);
  assert.doesNotMatch(
    policy,
    /record_type = 'membership'\s+AND app_network_matches\(network_id\)\s+AND app_user_matches\(user_id\)/u,
  );
  assert.match(policy, /record_type = 'field'[\s\S]*app_user_matches\(user_id\)/u);
});

test('member slugs retain one global user identity across hierarchy directives', () => {
  const validator = migration.match(
    /CREATE FUNCTION enforce_global_member_slug_identity[\s\S]*?\n\$\$;/u,
  )?.[0] ?? '';
  assert.match(migration, /user_data_member_slug_global_lookup_idx/u);
  assert.match(validator, /SECURITY DEFINER/u);
  assert.match(validator, /hashtextextended\('member-slug:' \|\| NEW\.member_slug/u);
  assert.match(validator, /membership\.user_id <> NEW\.user_id/u);
  assert.doesNotMatch(validator, /membership\.network_id = NEW\.network_id/u);
});

test('notification integrity accepts only the enabled effective channel and effective member', () => {
  assert.match(migration, /notification_channel_is_effective_for_network\(/u);
  assert.match(migration, /effective_network_package_status\(/u);
  assert.match(migration, /effective_network_membership\(NEW\.network_id, NEW\.recipient_user_id\)/u);
});

test('member type integrity bypasses descendant RLS only for bounded keyed checks', () => {
  const validator = migration.match(
    /CREATE OR REPLACE FUNCTION assert_assigned_member_type_scope_valid[\s\S]*?\n\$\$;/u,
  )?.[0] ?? '';
  const counter = migration.match(
    /CREATE FUNCTION member_type_assignment_count[\s\S]*?\n\$\$;/u,
  )?.[0] ?? '';
  assert.match(validator, /SECURITY DEFINER/u);
  assert.match(validator, /network_descendant_chain\(changed_network_id\)/u);
  assert.match(counter, /SECURITY DEFINER/u);
  assert.match(counter, /membership\.member_type_key = definition\.member_type_key/u);
  assert.match(counter, /app_is_platform_admin\(\)[\s\S]*app_is_network_admin\(\)/u);
  assert.match(migration, /CREATE TRIGGER member_types_definition_lock/u);
  assert.match(migration, /CREATE TRIGGER user_data_10_member_type_lock/u);
  assert.match(migration, /pg_advisory_xact_lock\([\s\S]*'member-type:'/u);
  assert.match(migration, /pg_advisory_xact_lock_shared\([\s\S]*'member-type:'/u);
  assert.match(migration, /CREATE CONSTRAINT TRIGGER member_types_effective_default_integrity/u);
  assert.match(migration, /DEFERRABLE INITIALLY DEFERRED/u);
  assert.match(migration, /effective_member_type_default_id\(network\.id\) IS NULL/u);
});
