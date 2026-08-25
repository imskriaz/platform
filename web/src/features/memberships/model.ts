import type {
  MembershipEligibility,
  NetworkSubscriptionStatus,
  UserMembershipPlan,
  UserMembershipPlanDraft,
  UserMembershipStatus,
} from './types';

export const MEMBERSHIP_PAGE_SIZE = 25;

export function emptyEligibility(): MembershipEligibility {
  return { match: 'all', rules: [] };
}

export function emptyUserMembershipPlan(): UserMembershipPlanDraft {
  return {
    key: '',
    name: '',
    description: '',
    status: 'draft',
    allowSelfEnrollment: false,
    durationDays: null,
    eligibility: emptyEligibility(),
    roleKey: '',
    expiryRoleKey: '',
    entitlements: [],
  };
}

export function userMembershipPlanDraft(item: UserMembershipPlan): UserMembershipPlanDraft {
  return {
    key: item.key,
    name: item.name,
    description: item.description,
    status: item.status,
    allowSelfEnrollment: item.allowSelfEnrollment,
    durationDays: item.durationDays,
    eligibility: structuredClone(item.eligibility),
    roleKey: item.roleKey,
    expiryRoleKey: item.expiryRoleKey,
    entitlements: structuredClone(item.entitlements),
    revision: item.revision,
  };
}

export function normalizedKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function membershipPlanIsValid(draft: UserMembershipPlanDraft): boolean {
  return Boolean(
    normalizedKey(draft.key)
      && draft.name.trim()
      && draft.roleKey
      && draft.expiryRoleKey,
  );
}

export function statusLabel(status: NetworkSubscriptionStatus | UserMembershipStatus): string {
  return {
    trialing: 'Trial',
    active: 'Active',
    past_due: 'Payment due',
    suspended: 'Suspended',
    cancelled: 'Cancelled',
    pending: 'Pending',
    expired: 'Expired',
  }[status];
}
