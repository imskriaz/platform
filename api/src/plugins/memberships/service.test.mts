import assert from 'node:assert/strict';
import test from 'node:test';
import { MembershipEligibilityEvaluator } from './eligibility.ts';
import { MembershipIneligibleError, MembershipNotFoundError } from './errors.ts';
import { UserMembershipService } from './service.ts';
import type {
  MembershipActor,
  MembershipAuthorizer,
  UserMembership,
  UserMembershipLifecycleChange,
  UserMembershipLifecyclePlan,
  UserMembershipPlan,
  UserMembershipRepository,
  UserMembershipSummary,
} from './types.ts';
import { eligibilityCondition, membershipCommandRequestHash } from './validation.ts';

const actor: MembershipActor = { user_id: '3', network_id: '7', site_id: '11', platform_admin: false, network_admin: true };
const effectiveAt = new Date().toISOString();
const activation = { assert_active: async () => undefined };
const authorizer: MembershipAuthorizer = {
  can_manage_network_plans: async () => true,
  can_read_network_subscription: async () => true,
  can_manage_network_subscription: async () => true,
  can_view_user_plans: async () => true,
  can_manage_user_plans: async () => true,
  can_view_user_memberships: async () => true,
  can_manage_user_membership: async () => true,
};
const membershipReads: Pick<UserMembershipRepository, 'list' | 'get'> = {
  list: async (_networkId, query) => ({
    items: [],
    page: { limit: query.limit, offset: query.offset, total: 0, has_more: false },
  }),
  get: async () => undefined,
};
const plan: UserMembershipPlan = {
  plan_key: 'graduate_plus',
  name: 'Graduate Plus',
  description: '',
  status: 'active',
  allow_self_enrollment: true,
  eligibility_conditions: {
    match: 'all',
    rules: [{ field_key: 'member_type', operator: 'equals', value: 'graduate' }],
  },
  duration_days: 365,
  assigned_role_key: 'member',
  assigned_role_name: 'Member',
  exit_role_key: 'user',
  exit_role_name: 'User',
  entitlements: [{ entitlement_key: 'directory.private', value_kind: 'boolean', value: true }],
  active_membership_count: 0,
  revision: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
};
const lifecyclePlan: UserMembershipLifecyclePlan = {
  id: '21',
  network_id: '7',
  plan_key: plan.plan_key,
  status: plan.status,
  allow_self_enrollment: plan.allow_self_enrollment,
  eligibility_conditions: plan.eligibility_conditions,
  duration_days: plan.duration_days,
  assigned_role_id: '31',
  exit_role_id: '32',
  entitlements: plan.entitlements,
};

test('Membership eligibility uses shared field condition semantics', () => {
  const evaluator = new MembershipEligibilityEvaluator();
  assert.equal(evaluator.matches(plan.eligibility_conditions!, { member_type: 'graduate' }), true);
  assert.equal(evaluator.matches(plan.eligibility_conditions!, { member_type: 'student' }), false);
  assert.equal(evaluator.matches(plan.eligibility_conditions!, {}), false);
  assert.throws(() => eligibilityCondition({
    match: 'all',
    rules: [{ field_key: 'membership.plan', operator: 'equals', value: 'graduate_plus' }],
  }));
});

test('Membership reads validate bounded query and identity before repository access', async () => {
  const summary: UserMembershipSummary = {
    id: '41',
    network_id: '7',
    user_id: '9',
    status: 'active',
    started_at: '2026-08-23T00:00:00Z',
    user_display_name: 'Graduate Member',
    user_email: 'member@example.com',
    plan_key: 'graduate_plus',
    plan_name: 'Graduate Plus',
    assigned_role_key: 'member',
    assigned_role_name: 'Member',
    revision: 'a'.repeat(43),
  };
  const calls: unknown[][] = [];
  const repository: UserMembershipRepository = {
    list: async (...args) => {
      calls.push([...args]);
      return {
        items: [summary],
        page: { limit: 25, offset: 50, total: 51, has_more: false },
      };
    },
    get: async (...args) => {
      calls.push([...args]);
      return args[1] === summary.id ? summary : undefined;
    },
    transact: async () => assert.fail('Read operations must not open a lifecycle transaction.'),
  };
  const service = new UserMembershipService(repository, authorizer, activation);

  const page = await service.list(actor, '7', { search: 'Graduate', status: 'active', limit: 25, offset: 50 });
  assert.equal(page.items[0]?.id, summary.id);
  assert.deepEqual(calls[0]?.slice(0, 2), ['7', { search: 'Graduate', status: 'active', limit: 25, offset: 50 }]);
  assert.deepEqual(calls[0]?.[2], {
    userId: '3', networkId: '7', platformAdmin: false, networkAdmin: true,
  });
  assert.equal((await service.get(actor, '7', '41')).id, summary.id);
  await assert.rejects(service.get(actor, '7', '42'), MembershipNotFoundError);
});

test('Starting a user membership atomically selects its mapped role and entitlements', async () => {
  let applied: UserMembershipLifecycleChange | undefined;
  let planLookup: readonly [string, string] | undefined;
  const result: UserMembership = {
    id: '41', network_id: '7', user_id: '9', user_membership_plan_id: '21',
    idempotency_key: 'b01d6f54-e067-4c59-8f5e-890af02c0f81',
    status: 'active', started_at: '2026-08-23T00:00:00Z',
  };
  const repository: UserMembershipRepository = {
    ...membershipReads,
    transact: async (_context, operation) => operation({
      lock_network_member: async () => undefined,
      get_command_replay_for_update: async () => undefined,
      get_plan_by_key_for_update: async (networkId, planKey) => {
        planLookup = [networkId, planKey];
        return lifecyclePlan;
      },
      get_plan_by_id_for_update: async () => lifecyclePlan,
      get_current_for_update: async () => undefined,
      get_eligibility_values: async () => ({ member_type: 'graduate' }),
      apply_lifecycle: async (change) => {
        applied = change;
        return result;
      },
    }),
  };
  const service = new UserMembershipService(repository, authorizer, activation);
  assert.equal((await service.start(actor, startCommand())).id, '41');
  assert.deepEqual(planLookup, ['7', 'graduate_plus']);
  assert.deepEqual(applied, {
    action: 'activate',
    command_key: 'b01d6f54-e067-4c59-8f5e-890af02c0f81',
    request_hash: membershipCommandRequestHash(startCommand()),
    network_id: '7',
    user_id: '9',
    user_membership_plan_id: '21',
    assigned_role_id: '31',
    exit_role_id: '32',
    duration_days: 365,
    entitlements: [{ entitlement_key: 'directory.private', value_kind: 'boolean', value: true }],
    effective_at: effectiveAt,
    role_assignment_source: 'user_membership',
  });
});

test('Membership lifecycle rejects an ineligible user before any write', async () => {
  const repository: UserMembershipRepository = {
    ...membershipReads,
    transact: async (_context, operation) => operation({
      lock_network_member: async () => undefined,
      get_command_replay_for_update: async () => undefined,
      get_plan_by_key_for_update: async () => lifecyclePlan,
      get_plan_by_id_for_update: async () => lifecyclePlan,
      get_current_for_update: async () => undefined,
      get_eligibility_values: async () => ({ member_type: 'student' }),
      apply_lifecycle: async () => assert.fail('write must not run'),
    }),
  };
  await assert.rejects(
    new UserMembershipService(repository, authorizer, activation).start(actor, startCommand()),
    MembershipIneligibleError,
  );
});

test('A completed command replays before eligibility and lifecycle writes', async () => {
  const replay: UserMembership = {
    id: '41', network_id: '7', user_id: '9', user_membership_plan_id: '21',
    idempotency_key: 'b01d6f54-e067-4c59-8f5e-890af02c0f81', status: 'active',
    started_at: '2026-08-23T00:00:00Z',
  };
  const repository: UserMembershipRepository = {
    ...membershipReads,
    transact: async (_context, operation) => operation({
      lock_network_member: async () => undefined,
      get_command_replay_for_update: async () => replay,
      get_plan_by_key_for_update: async () => assert.fail('plan lookup must not run for a replay'),
      get_plan_by_id_for_update: async () => assert.fail('plan lookup must not run for a replay'),
      get_current_for_update: async () => assert.fail('current lookup must not run for a replay'),
      get_eligibility_values: async () => assert.fail('eligibility must not run for a replay'),
      apply_lifecycle: async () => assert.fail('write must not run for a replay'),
    }),
  };
  assert.equal(
    (await new UserMembershipService(repository, authorizer, activation).start(actor, startCommand())).id,
    '41',
  );
});

test('Ending membership selects its declared exit role and removes entitlements', async () => {
  let applied: UserMembershipLifecycleChange | undefined;
  let planIdLookup: readonly [string, string] | undefined;
  const current: UserMembership = {
    id: '41', network_id: '7', user_id: '9', user_membership_plan_id: '21',
    idempotency_key: 'b01d6f54-e067-4c59-8f5e-890af02c0f81',
    status: 'active', started_at: '2026-08-23T00:00:00Z',
  };
  const repository: UserMembershipRepository = {
    ...membershipReads,
    transact: async (_context, operation) => operation({
      lock_network_member: async () => undefined,
      get_command_replay_for_update: async () => undefined,
      get_plan_by_key_for_update: async () => lifecyclePlan,
      get_plan_by_id_for_update: async (networkId, planId) => {
        planIdLookup = [networkId, planId];
        return lifecyclePlan;
      },
      get_current_for_update: async () => current,
      get_eligibility_values: async () => ({}),
      apply_lifecycle: async (change) => {
        applied = change;
        return { ...current, status: 'cancelled', ended_at: change.effective_at };
      },
    }),
  };
  await new UserMembershipService(repository, authorizer, activation).end(actor, {
    command_key: 'b01d6f54-e067-4c59-8f5e-890af02c0f81',
    network_id: '7', user_id: '9', action: 'cancel', effective_at: effectiveAt,
  });
  assert.deepEqual(planIdLookup, ['7', '21']);
  assert.deepEqual(applied, {
    action: 'cancel',
    command_key: 'b01d6f54-e067-4c59-8f5e-890af02c0f81',
    request_hash: membershipCommandRequestHash({
      command_key: 'b01d6f54-e067-4c59-8f5e-890af02c0f81',
      network_id: '7', user_id: '9', action: 'cancel', effective_at: effectiveAt,
    }),
    network_id: '7', user_id: '9', expected_current_membership_id: '41',
    exit_role_id: '32', entitlements: [], effective_at: effectiveAt,
    role_assignment_source: 'manual',
  });
});

function startCommand() {
  return {
    command_key: 'b01d6f54-e067-4c59-8f5e-890af02c0f81',
    network_id: '7',
    user_id: '9',
    user_membership_plan_key: 'graduate_plus',
    effective_at: effectiveAt,
  };
}
