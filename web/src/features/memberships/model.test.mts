import assert from 'node:assert/strict';
import test from 'node:test';
import {
  emptyUserMembershipPlan,
  membershipPlanIsValid,
  normalizedKey,
  statusLabel,
} from './model.ts';

test('normalizes immutable membership keys consistently', () => {
  assert.equal(normalizedKey('  Alumni Plus / 2026 '), 'alumni_plus_2026');
  assert.equal(normalizedKey('___Mentor___'), 'mentor');
});

test('requires membership role effects before a plan can be saved', () => {
  const draft = emptyUserMembershipPlan();
  draft.key = 'alumni_plus';
  draft.name = 'Alumni Plus';
  assert.equal(membershipPlanIsValid(draft), false);

  draft.roleKey = 'member_plus';
  draft.expiryRoleKey = 'user';
  assert.equal(membershipPlanIsValid(draft), true);
});

test('formats Network subscription states', () => {
  assert.equal(statusLabel('past_due'), 'Payment due');
});
