import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const schema = await readFile(
  new URL('../db/migrations/00008_membership_authorities.sql', import.meta.url),
  'utf8',
);

test('keeps Network subscriptions and User memberships as separate authorities', () => {
  assert.match(schema, /CREATE TABLE network_plans \(/u);
  assert.match(schema, /CREATE TABLE network_plan_entitlements \(/u);
  assert.match(schema, /CREATE TABLE network_subscriptions \(/u);
  assert.match(schema, /CREATE TABLE user_membership_plans \(/u);
  assert.match(schema, /CREATE TABLE user_membership_plan_entitlements \(/u);
  assert.match(schema, /CREATE TABLE user_memberships \(/u);
  assert.doesNotMatch(schema, /CREATE TABLE memberships \(/u);
  assert.doesNotMatch(schema, /owner_scope/u);
});

test('models sparse Platform to Network Member Type resolution on Network members', () => {
  assert.match(schema, /CREATE TABLE member_types \([\s\S]*scope_type IN \('platform', 'network'\)/u);
  assert.match(schema, /definition_state IN \('inherit', 'defined', 'deleted'\)/u);
  assert.match(schema, /CREATE FUNCTION effective_member_type_id\(target_network_id BIGINT, target_member_type_key TEXT\)/u);
  assert.match(schema, /ALTER TABLE user_data[\s\S]*ADD COLUMN member_type_key VARCHAR\(100\)/u);
  assert.match(schema, /CREATE INDEX user_data_network_member_type_idx[\s\S]*network_id, member_type_key, status, user_id/u);
  assert.match(schema, /member type change would invalidate an existing assignment/u);
});

test('enforces one current Network subscription and one active User membership', () => {
  assert.match(schema, /CREATE UNIQUE INDEX network_subscriptions_one_current_idx[\s\S]*status IN \('trialing', 'active', 'past_due', 'suspended'\)/u);
  assert.match(schema, /CREATE UNIQUE INDEX user_memberships_one_active_idx[\s\S]*WHERE status = 'active'/u);
  assert.match(schema, /idempotency_key UUID NOT NULL/u);
  assert.match(schema, /CREATE UNIQUE INDEX user_memberships_idempotency_key_unique_idx[\s\S]*network_id, idempotency_key/u);
  assert.match(schema, /user_memberships_network_member_fk[\s\S]*REFERENCES user_data\(network_id, membership_user_id\)/u);
  assert.match(schema, /user_memberships_plan_fk[\s\S]*REFERENCES user_membership_plans\(id, network_id\)/u);
});

test('forces tenant-bounded row-level security on every new authority', () => {
  for (const table of [
    'member_types',
    'network_plans',
    'network_plan_entitlements',
    'network_subscriptions',
    'user_membership_plans',
    'user_membership_plan_entitlements',
    'user_memberships',
    'user_membership_commands',
  ]) {
    assert.match(schema, new RegExp(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`, 'u'));
    assert.match(schema, new RegExp(`ALTER TABLE ${table} FORCE ROW LEVEL SECURITY`, 'u'));
  }
  assert.match(schema, /CREATE POLICY network_subscriptions_write[\s\S]*app_is_platform_admin\(\)/u);
  assert.match(schema, /CREATE POLICY user_membership_plans_write[\s\S]*app_is_network_admin\(\)[\s\S]*app_network_matches\(network_id\)/u);
});
