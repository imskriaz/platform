import type {
  MemberType,
  MemberTypeDraft,
  MembershipEligibility,
  NetworkSubscriptionStatus,
  UserMembershipPlan,
  UserMembershipPlanDraft,
  UserMembershipStatus,
} from './types';

export const MEMBERSHIP_PAGE_SIZE = 25;

export function emptyMemberType(): MemberTypeDraft {
  return {
    key: '',
    name: '',
    pluralName: '',
    description: '',
    status: 'active',
    isDefault: false,
    selfSelectable: false,
    directoryVisibility: 'visible',
    directoryFilterable: true,
    sortOrder: 0,
    existing: false,
  };
}

export function memberTypeDraft(item: MemberType): MemberTypeDraft {
  return {
    key: item.key,
    name: item.name,
    pluralName: item.pluralName,
    description: item.description,
    status: item.status,
    isDefault: item.isDefault,
    selfSelectable: item.selfSelectable,
    directoryVisibility: item.directoryVisibility,
    directoryFilterable: item.directoryFilterable,
    sortOrder: item.sortOrder,
    existing: true,
    revision: item.inherited ? undefined : item.revision,
  };
}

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

export function automaticPlural(value: string): string {
  if (!value) return '';
  const irregular = new Map([
    ['person', 'people'],
    ['alumnus', 'alumni'],
    ['alumna', 'alumnae'],
    ['alumni', 'alumni'],
  ]);
  const replacement = irregular.get(value.toLocaleLowerCase());
  if (replacement) return /^[A-Z]/u.test(value) ? replacement.replace(/^./u, (letter) => letter.toUpperCase()) : replacement;
  if (/[^aeiou]y$/iu.test(value)) return `${value.slice(0, -1)}ies`;
  if (/(?:s|x|z|ch|sh)$/iu.test(value)) return `${value}es`;
  return `${value}s`;
}

export function membershipPlanIsValid(draft: UserMembershipPlanDraft): boolean {
  return Boolean(
    normalizedKey(draft.key)
      && draft.name.trim()
      && draft.roleKey
      && draft.expiryRoleKey,
  );
}

export function memberTypeIsValid(draft: MemberTypeDraft): boolean {
  return Boolean(normalizedKey(draft.key) && draft.name.trim() && draft.pluralName.trim());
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
