import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./services.ts', import.meta.url);

test('uses only generated membership transports and canonical administration routes', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /type UserMembershipPlanPage/);
  assert.match(source, /type NetworkSubscriptionPage/);
  assert.match(source, /\/api\/v1\/admin\/platform\/network-subscriptions/);
  assert.match(source, /\/api\/v1\/admin\/network\/user-membership-plans\/options/);
  assert.match(source, /\/api\/v1\/admin\/network\/user-memberships/);
  assert.doesNotMatch(source, /assigned_role_id|exit_role_id|listFeatures/);
});

test('preserves typed entitlements and uses public role keys for plan writes', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /assigned_role_key: draft\.roleKey/);
  assert.match(source, /exit_role_key: draft\.expiryRoleKey/);
  assert.match(source, /entitlements: structuredClone\(draft\.entitlements\)/);
});

test('reuses the draft command key for retry-safe subscription and membership lifecycle writes', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.equal((source.match(/command_key: change\.commandKey/g) ?? []).length, 3);
  assert.doesNotMatch(source, /command_key: crypto\.randomUUID\(\)/);
  assert.match(source, /Change the plan or the access state/);
  assert.match(source, /Pending memberships cannot be changed/);
});
