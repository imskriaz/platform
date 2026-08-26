import type { ConditionGroup, FieldValueMap } from '@alumnicommons/field';
import type { TransactionContext } from '../../database/pool.ts';

export type MembershipActor = {
  user_id: string;
  network_id?: string;
  site_id?: string;
  platform_admin: boolean;
  network_admin: boolean;
};

export type MembershipEligibilityCondition = ConditionGroup;

export type MembershipEntitlement = {
  entitlement_key: string;
  value_kind: 'text' | 'integer' | 'decimal' | 'boolean';
  value: string | boolean;
};

export type NetworkPlan = {
  id: string;
  plan_key: string;
  name: string;
  description: string;
  status: 'draft' | 'active' | 'archived';
  entitlements: readonly MembershipEntitlement[];
};

export type SaveNetworkPlanInput = Omit<NetworkPlan, 'id'>;

export type NetworkSubscription = {
  id: string;
  network_id: string;
  network_plan_id: string;
  status: 'trialing' | 'active' | 'past_due' | 'suspended' | 'cancelled' | 'expired';
  started_at: string;
  current_period_start: string;
  current_period_end?: string;
  cancel_at_period_end: boolean;
  cancelled_at?: string;
  ended_at?: string;
};

export type NetworkSubscriptionSummary = NetworkSubscription & {
  network_name: string;
  network_plan_key: string;
  network_plan_name: string;
  site_count: number;
  user_count: number;
  revision: string;
};

export type NetworkSubscriptionListQuery = {
  search: string;
  status?: NetworkSubscription['status'];
  limit: number;
  offset: number;
};

export type NetworkSubscriptionCommand = {
  command_key: string;
  network_id: string;
  network_plan_id?: string;
  action: 'activate' | 'change' | 'mark_past_due' | 'suspend' | 'cancel' | 'expire';
  effective_at: string;
};

export type UserMembershipPlan = {
  plan_key: string;
  name: string;
  description: string;
  status: 'draft' | 'active' | 'archived';
  allow_self_enrollment: boolean;
  eligibility_conditions: MembershipEligibilityCondition | null;
  duration_days: number | null;
  assigned_role_key: string;
  assigned_role_name: string;
  exit_role_key: string;
  exit_role_name: string;
  entitlements: readonly MembershipEntitlement[];
  active_membership_count: number;
  revision: string;
};

export type SaveUserMembershipPlanInput = Pick<
  UserMembershipPlan,
  | 'plan_key'
  | 'name'
  | 'description'
  | 'status'
  | 'allow_self_enrollment'
  | 'eligibility_conditions'
  | 'duration_days'
  | 'assigned_role_key'
  | 'exit_role_key'
  | 'entitlements'
> & { revision?: string };

export type MembershipListQuery = {
  search: string;
  status?: UserMembershipPlan['status'] | UserMembership['status'];
  limit: number;
  offset: number;
};

export type MembershipPage<T> = {
  items: readonly T[];
  page: { limit: number; offset: number; total: number; has_more: boolean };
};

export type MembershipRoleOption = { role_key: string; name: string };
export type MembershipEligibilityField = {
  field_key: string;
  label: string;
  source: 'profile' | 'member_type' | 'base_role';
  value_kind: 'text' | 'integer' | 'decimal' | 'boolean' | 'timestamp';
  operators: readonly import('@alumnicommons/field').ConditionOperator[];
  choices: readonly { value: string; label: string }[];
};
export type UserMembershipPlanOptions = {
  roles: readonly MembershipRoleOption[];
  eligibility_fields: readonly MembershipEligibilityField[];
};

export type UserMembership = {
  id: string;
  network_id: string;
  user_id: string;
  user_membership_plan_id: string;
  idempotency_key: string;
  status: 'pending' | 'active' | 'cancelled' | 'expired';
  started_at?: string;
  expires_at?: string;
  cancelled_at?: string;
  ended_at?: string;
};

export type UserMembershipSummary = Omit<
  UserMembership,
  'user_membership_plan_id' | 'idempotency_key'
> & {
  user_display_name: string;
  user_email: string;
  plan_key: string;
  plan_name: string;
  assigned_role_key: string;
  assigned_role_name: string;
  revision: string;
};

export type UserMembershipLifecyclePlan = Pick<
  UserMembershipPlan,
  | 'plan_key'
  | 'status'
  | 'allow_self_enrollment'
  | 'eligibility_conditions'
  | 'duration_days'
  | 'entitlements'
> & {
  id: string;
  network_id: string;
  assigned_role_id: string;
  exit_role_id: string;
};

export type StartUserMembershipCommand = {
  command_key: string;
  network_id: string;
  user_id: string;
  user_membership_plan_key: string;
  effective_at: string;
};

export type EndUserMembershipCommand = {
  command_key: string;
  network_id: string;
  user_id: string;
  action: 'cancel' | 'expire';
  effective_at: string;
};

export type UserMembershipLifecycleChange =
  | {
      action: 'activate' | 'change';
      command_key: string;
      request_hash: string;
      network_id: string;
      user_id: string;
      expected_current_membership_id?: string;
      user_membership_plan_id: string;
      assigned_role_id: string;
      exit_role_id: string;
      duration_days: number | null;
      entitlements: readonly MembershipEntitlement[];
      effective_at: string;
      role_assignment_source: 'user_membership';
    }
  | {
      action: 'cancel' | 'expire';
      command_key: string;
      request_hash: string;
      network_id: string;
      user_id: string;
      expected_current_membership_id: string;
      exit_role_id: string;
      entitlements: readonly [];
      effective_at: string;
      role_assignment_source: 'manual';
    };

export interface MembershipAuthorizer {
  can_manage_network_plans(actor: MembershipActor): Promise<boolean>;
  can_read_network_subscription(actor: MembershipActor, networkId: string): Promise<boolean>;
  can_manage_network_subscription(actor: MembershipActor, networkId: string): Promise<boolean>;
  can_view_user_plans(actor: MembershipActor, networkId: string): Promise<boolean>;
  can_manage_user_plans(actor: MembershipActor, networkId: string): Promise<boolean>;
  can_view_user_memberships(actor: MembershipActor, networkId: string): Promise<boolean>;
  can_manage_user_membership(actor: MembershipActor, networkId: string, userId: string): Promise<boolean>;
}

export interface MembershipActivation {
  assert_active(actor: MembershipActor, networkId: string): Promise<void>;
}

export interface NetworkPlanRepository {
  list(context: TransactionContext): Promise<readonly NetworkPlan[]>;
  get(planId: string, context: TransactionContext): Promise<NetworkPlan | undefined>;
  save(input: SaveNetworkPlanInput, context: TransactionContext): Promise<NetworkPlan>;
}

export interface NetworkSubscriptionRepository {
  list(
    query: NetworkSubscriptionListQuery,
    context: TransactionContext,
  ): Promise<MembershipPage<NetworkSubscriptionSummary>>;
  get(networkId: string, context: TransactionContext): Promise<NetworkSubscription | undefined>;
  apply(command: NetworkSubscriptionCommand, context: TransactionContext): Promise<NetworkSubscription>;
}

export interface UserMembershipPlanRepository {
  list(networkId: string, query: MembershipListQuery, context: TransactionContext): Promise<MembershipPage<UserMembershipPlan>>;
  getByKey(networkId: string, planKey: string, context: TransactionContext): Promise<UserMembershipPlan | undefined>;
  options(networkId: string, context: TransactionContext): Promise<UserMembershipPlanOptions>;
  save(networkId: string, input: SaveUserMembershipPlanInput, context: TransactionContext): Promise<UserMembershipPlan>;
  delete(networkId: string, planKey: string, revision: string, context: TransactionContext): Promise<void>;
}

/** All methods are executed under the same database transaction and row locks. */
export interface UserMembershipTransaction {
  lock_network_member(networkId: string, userId: string): Promise<void>;
  get_command_replay_for_update(request: {
    network_id: string;
    user_id: string;
    command_key: string;
    request_hash: string;
    allowed_actions: readonly UserMembershipLifecycleChange['action'][];
  }): Promise<UserMembership | undefined>;
  get_plan_by_key_for_update(networkId: string, planKey: string): Promise<UserMembershipLifecyclePlan | undefined>;
  get_plan_by_id_for_update(networkId: string, planId: string): Promise<UserMembershipLifecyclePlan | undefined>;
  get_current_for_update(networkId: string, userId: string): Promise<UserMembership | undefined>;
  get_eligibility_values(networkId: string, userId: string): Promise<FieldValueMap>;
  apply_lifecycle(change: UserMembershipLifecycleChange): Promise<UserMembership>;
}

export interface UserMembershipRepository {
  list(
    networkId: string,
    query: MembershipListQuery,
    context: TransactionContext,
  ): Promise<MembershipPage<UserMembershipSummary>>;
  get(
    networkId: string,
    membershipId: string,
    context: TransactionContext,
  ): Promise<UserMembershipSummary | undefined>;
  transact<T>(
    context: TransactionContext,
    operation: (transaction: UserMembershipTransaction) => Promise<T>,
  ): Promise<T>;
}

export type MembershipsRegistration = {
  manifest: typeof import('./manifest.ts').membershipsManifest;
  roleContribution: typeof import('./manifest.ts').membershipsRoleContribution;
  networkPlans: import('./service.ts').NetworkPlanService;
  networkSubscriptions: import('./service.ts').NetworkSubscriptionService;
  userMembershipPlans: import('./service.ts').UserMembershipPlanService;
  userMemberships: import('./service.ts').UserMembershipService;
};
