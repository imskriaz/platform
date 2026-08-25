import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('./', import.meta.url);

async function source(file: string) {
  return readFile(new URL(file, root), 'utf8');
}

test('all membership lists reuse the canonical admin workspace and list primitives', async () => {
  for (const file of [
    'NetworkSubscriptionsWorkspace.tsx',
    'UserMembershipPlansWorkspace.tsx',
    'UserMembershipsWorkspace.tsx',
  ]) {
    const contents = await source(file);
    assert.match(contents, /<AdminWorkspace/);
    assert.match(contents, /<AdminListTable/);
    assert.match(contents, /listId=/);
    assert.match(contents, /items=/);
    assert.match(contents, /getRowKey=/);
    assert.match(contents, /columns=\{columns\}/);
    assert.match(contents, /AdminListBottomControls/);
    assert.match(contents, /<AdminListPagination[\s\S]*?embedded/);
    assert.match(contents, /AdminListPrimaryButton/);
    assert.match(contents, /AdminListRowActions/);
    assert.doesNotMatch(contents, /AdminListTable(?:Head|Foot|Row)/);
    assert.doesNotMatch(contents, /header: ['"]Action/);
    assert.match(contents, /<AdminListEmpty/);
    assert.match(contents, /MembershipPermissionState/);
    assert.match(contents, /MembershipErrorState/);
  }
});

test('plan editor expresses the directional eligibility and role contract', async () => {
  const contents = await source('UserMembershipPlansWorkspace.tsx');
  assert.match(contents, /<AdminEditor/);
  assert.match(contents, /title="Plans"/);
  assert.match(contents, />Add Plan</);
  assert.match(contents, /No Plans yet/);
  assert.doesNotMatch(contents, /title="User Membership Plans"/);
  assert.match(contents, /MembershipEligibilityEditor/);
  assert.match(contents, /Eligible user → active membership → assigned role/);
  assert.match(contents, /Role while active/);
  assert.match(contents, /Role after membership ends/);
  assert.match(contents, /Existing typed entitlements are preserved/);
});

test('eligibility editor uses the shared field condition contract', async () => {
  const contents = await source('MembershipEligibilityEditor.tsx');
  assert.match(contents, /type ConditionRule/);
  assert.match(contents, /same Profile field condition contract/);
  assert.match(contents, /field\.operators/);
  assert.match(contents, /field\.choices/);
  assert.match(contents, /field\.valueKind/);
  assert.doesNotMatch(contents, /network: 'Network'/);
});

test('membership mutations preserve retries and prevent unsupported pending edits', async () => {
  const subscriptions = await source('NetworkSubscriptionsWorkspace.tsx');
  const memberships = await source('UserMembershipsWorkspace.tsx');
  assert.match(subscriptions, /commandKey/);
  assert.match(subscriptions, /disabled=\{planChanged\}/);
  assert.match(memberships, /window\.setTimeout\(\(\) => setUserQuery\(next\), 300\)/);
  assert.match(memberships, /source\?\.status === 'pending'/);
  assert.match(memberships, /Search active membership plans/);
});

test('Platform subscriptions and Network user memberships stay separate', async () => {
  const platform = await source('NetworkSubscriptionsWorkspace.tsx');
  const users = await source('UserMembershipsWorkspace.tsx');
  assert.match(platform, /organization running a Network/);
  assert.doesNotMatch(platform, /MembershipEligibilityEditor/);
  assert.match(users, /separate from belonging to the Network/);
  assert.match(users, /Set by membership/);
});
