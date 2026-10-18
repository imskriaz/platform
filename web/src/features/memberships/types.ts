import type { MembershipEntitlement } from '@platform/api-client';
import type { ConditionMatch, ConditionOperator, ConditionRule } from '@platform/field';

export type MembershipPage<T> = {
  items: T[];
  total: number;
};

export type ListRequest = {
  search: string;
  offset: number;
  limit: number;
  status?: string;
};

export type NetworkSubscriptionStatus =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'suspended'
  | 'cancelled'
  | 'expired';

export type NetworkSubscriptionPlanOption = {
  id: string;
  key: string;
  name: string;
  summary: string;
};

export type NetworkSubscription = {
  networkId: string;
  networkName: string;
  planKey: string;
  planName: string;
  status: NetworkSubscriptionStatus;
  renewalAt: string | null;
  siteUsage: number;
  userUsage: number;
};

export type NetworkSubscriptionChange = {
  networkId: string;
  planKey: string;
  status: NetworkSubscriptionStatus;
  commandKey: string;
  current: NetworkSubscription;
};

export interface NetworkSubscriptionAdminService {
  list(request: ListRequest, signal?: AbortSignal): Promise<MembershipPage<NetworkSubscription>>;
  listPlans(signal?: AbortSignal): Promise<NetworkSubscriptionPlanOption[]>;
  update(change: NetworkSubscriptionChange): Promise<NetworkSubscription>;
}

export type MembershipEligibility = {
  match: ConditionMatch;
  rules: ConditionRule[];
};

export type EligibilityField = {
  key: string;
  label: string;
  source: 'profile' | 'member_type' | 'base_role';
  valueKind: 'text' | 'integer' | 'decimal' | 'boolean' | 'timestamp';
  operators: ConditionOperator[];
  choices: { value: string; label: string }[];
};

export type MembershipRoleOption = {
  key: string;
  name: string;
};

export type UserMembershipPlanStatus = 'draft' | 'active' | 'archived';

export type UserMembershipPlan = {
  key: string;
  name: string;
  description: string;
  status: UserMembershipPlanStatus;
  allowSelfEnrollment: boolean;
  durationDays: number | null;
  eligibility: MembershipEligibility;
  roleKey: string;
  roleName: string;
  expiryRoleKey: string;
  expiryRoleName: string;
  entitlements: MembershipEntitlement[];
  activeMemberships: number;
  revision: string;
};

export type UserMembershipPlanDraft = Pick<
  UserMembershipPlan,
  | 'key'
  | 'name'
  | 'description'
  | 'status'
  | 'allowSelfEnrollment'
  | 'durationDays'
  | 'eligibility'
  | 'roleKey'
  | 'expiryRoleKey'
  | 'entitlements'
> & { revision?: string };

export type UserMembershipStatus = 'pending' | 'active' | 'expired' | 'cancelled';

export type UserMembership = {
  id: string;
  userId: string;
  userName: string;
  email: string;
  planKey: string;
  planName: string;
  status: UserMembershipStatus;
  roleName: string;
  expiresAt: string | null;
};

export type UserMembershipChange = {
  membershipId?: string;
  userId: string;
  planKey: string;
  status: UserMembershipStatus;
  commandKey: string;
};

export type MembershipUserOption = {
  id: string;
  name: string;
  email: string;
};

export interface UserMembershipAdminService {
  listPlans(request: ListRequest, signal?: AbortSignal): Promise<MembershipPage<UserMembershipPlan>>;
  getPlan(key: string): Promise<UserMembershipPlan>;
  savePlan(draft: UserMembershipPlanDraft): Promise<UserMembershipPlan>;
  removePlan(key: string, revision: string): Promise<void>;
  getPlanOptions(signal?: AbortSignal): Promise<{ roles: MembershipRoleOption[]; fields: EligibilityField[] }>;
  searchUsers(search: string, signal?: AbortSignal): Promise<MembershipUserOption[]>;
  listMemberships(request: ListRequest, signal?: AbortSignal): Promise<MembershipPage<UserMembership>>;
  saveMembership(change: UserMembershipChange): Promise<UserMembership>;
}

export type MembershipServiceError = Error & {
  code?: string;
};
