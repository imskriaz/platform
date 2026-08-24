import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const schema = await readFile(
  new URL('../db/migrations/00008_membership_authorities.sql', import.meta.url),
  'utf8',
);

test('stores the shared typed condition group as the only User plan document', () => {
  assert.match(schema, /eligibility_conditions JSONB/u);
  assert.match(schema, /CREATE FUNCTION condition_group_is_valid\(candidate JSONB\)/u);
  assert.match(schema, /candidate->>'match' NOT IN \('all', 'any'\)/u);
  assert.match(schema, /JSONB_ARRAY_LENGTH\(candidate->'rules'\) NOT BETWEEN 1 AND 20/u);
  assert.match(schema, /'equals', 'not_equals', 'contains', 'not_contains'/u);
  assert.match(schema, /user_membership_plans_condition_valid CHECK \([\s\S]*condition_group_is_valid\(eligibility_conditions\)/u);
  assert.doesNotMatch(schema, /CREATE TABLE [\s\S]*metadata JSONB/u);
});

test('maps each User membership plan to exact assigned and exit Role rows', () => {
  assert.match(schema, /duration_days INTEGER CHECK \(duration_days BETWEEN 1 AND 36500\)/u);
  assert.match(schema, /assigned_role_id BIGINT NOT NULL REFERENCES roles\(id\) ON DELETE RESTRICT/u);
  assert.match(schema, /exit_role_id BIGINT NOT NULL REFERENCES roles\(id\) ON DELETE RESTRICT/u);
  assert.match(schema, /CREATE TRIGGER user_membership_plans_roles_validate/u);
  assert.match(schema, /candidate_role\.role_key IN \('guest', 'admin'\)/u);
  assert.match(schema, /candidate_role\.scope_type NOT IN \('platform', 'network'\)/u);
});

test('records membership-controlled Role provenance and validates its exact owner and plan', () => {
  assert.match(schema, /ADD COLUMN assignment_source VARCHAR\(30\) NOT NULL DEFAULT 'manual'/u);
  assert.match(schema, /ADD COLUMN source_user_membership_id BIGINT/u);
  assert.match(schema, /role_assignments_user_membership_fk[\s\S]*FOREIGN KEY \(source_user_membership_id, network_id, user_id\)[\s\S]*REFERENCES user_memberships\(id, network_id, user_id\)/u);
  assert.match(schema, /plan\.assigned_role_id = NEW\.role_id/u);
  assert.match(schema, /membership-controlled role assignment does not match its active membership plan/u);
});

test('defers active membership and effective Role consistency until transaction commit', () => {
  assert.match(schema, /CREATE CONSTRAINT TRIGGER role_assignments_membership_consistency[\s\S]*DEFERRABLE INITIALLY DEFERRED/u);
  assert.match(schema, /CREATE CONSTRAINT TRIGGER user_memberships_role_consistency[\s\S]*DEFERRABLE INITIALLY DEFERRED/u);
  assert.match(schema, /active user membership requires its membership-controlled role assignment/u);
  assert.match(schema, /membership\.status IN \('cancelled', 'expired'\)[\s\S]*assignment\.source_user_membership_id = membership\.id/u);
  assert.match(schema, /OLD\.status = 'active'[\s\S]*NEW\.status IN \('cancelled', 'expired'\)[\s\S]*replacement\.status = 'active'[\s\S]*assignment\.role_id = plan\.exit_role_id/u);
  assert.match(schema, /ending user membership requires its exit role or an active replacement membership/u);
  assert.match(schema, /CREATE CONSTRAINT TRIGGER user_membership_plans_assignment_consistency[\s\S]*DEFERRABLE INITIALLY DEFERRED/u);
});

test('binds every state-change command to one immutable request and typed result', () => {
  assert.match(schema, /CREATE TABLE user_membership_commands \(/u);
  assert.match(schema, /command_type IN \('activate', 'change', 'cancel', 'expire'\)/u);
  assert.match(schema, /request_hash CHAR\(64\) NOT NULL CHECK \(request_hash ~ '\^\[a-f0-9\]\{64\}\$'\)/u);
  assert.match(schema, /user_membership_commands_subject_fk[\s\S]*FOREIGN KEY \(user_membership_id, network_id, user_id\)[\s\S]*REFERENCES user_memberships\(id, network_id, user_id\)/u);
  assert.match(schema, /user_membership_commands_result_fk[\s\S]*FOREIGN KEY \(result_user_membership_id, network_id, user_id\)[\s\S]*REFERENCES user_memberships\(id, network_id, user_id\)/u);
  assert.match(schema, /user_membership_commands_network_key_unique UNIQUE \(network_id, command_key\)/u);
  assert.match(schema, /user membership command binding is immutable/u);
  assert.match(schema, /completed user membership command result is immutable/u);
  assert.match(schema, /user membership command result does not match its membership/u);
});

test('bounds command retention and provides replay, pending-recovery, and cleanup paths', () => {
  assert.match(schema, /expires_at <= created_at \+ INTERVAL '30 days'/u);
  assert.match(schema, /CREATE INDEX user_membership_commands_cleanup_idx[\s\S]*expires_at, id/u);
  assert.match(schema, /CREATE INDEX user_membership_commands_pending_idx[\s\S]*outcome, created_at, id[\s\S]*WHERE outcome = 'pending'/u);
  assert.match(schema, /ALTER TABLE user_membership_commands ENABLE ROW LEVEL SECURITY/u);
  assert.match(schema, /ALTER TABLE user_membership_commands FORCE ROW LEVEL SECURITY/u);
});
