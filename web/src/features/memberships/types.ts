import type { MembershipEntitlement } from '@alumnicommons/api-client';
import type { ConditionMatch, ConditionOperator, ConditionRule } from '@alumnicommons/field';

export type AdminAccess = {
  canView: boolean;
  canManage: boolean;
};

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

export type MemberTypeScope = 'platform' | 'network';
export type MemberTypeStatus = 'active' | 'inactive';

export type MemberType = {
  key: string;
  name: string;
  pluralName: string;
  description: string;
  status: MemberTypeStatus;
  source: MemberTypeScope;
  inherited: boolean;
  isDefault: boolean;
  selfSelectable: boolean;
  directoryVisibility: 'visible' | 'hidden';
  directoryFilterable: boolean;
  sortOrder: number;
  assignedUsers: number;
  revision: string;
};

export type MemberTypeDraft = Pick<
  MemberType,
  | 'key'
  | 'name'
  | 'pluralName'
  | 'description'
  | 'status'
  | 'isDefault'
  | 'selfSelectable'
  | 'directoryVisibility'
  | 'directoryFilterable'
  | 'sortOrder'
> & { existing: boolean; revision?: string };

export interface MemberTypeAdminService {
  list(scope: MemberTypeScope, request: ListRequest): Promise<MembershipPage<MemberType>>;
  save(scope: MemberTypeScope, draft: MemberTypeDraft): Promise<MemberType>;
  remove(scope: MemberTypeScope, key: string, revision: string): Promise<void>;
}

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
  list(request: ListRequest): Promise<MembershipPage<NetworkSubscription>>;
  listPlans(): Promise<NetworkSubscriptionPlanOption[]>;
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
  listPlans(request: ListRequest): Promise<MembershipPage<UserMembershipPlan>>;
  getPlan(key: string): Promise<UserMembershipPlan>;
  savePlan(draft: UserMembershipPlanDraft): Promise<UserMembershipPlan>;
  removePlan(key: string, revision: string): Promise<void>;
  getPlanOptions(): Promise<{ roles: MembershipRoleOption[]; fields: EligibilityField[] }>;
  searchUsers(search: string): Promise<MembershipUserOption[]>;
  listMemberships(request: ListRequest): Promise<MembershipPage<UserMembership>>;
  saveMembership(change: UserMembershipChange): Promise<UserMembership>;
}

export type MembershipServiceError = Error & {
  code?: string;
};
