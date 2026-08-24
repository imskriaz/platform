import {
  apiRequest,
  type EffectiveMemberType,
  type EndUserMembershipInput,
  type MemberTypeDefinition,
  type NetworkAdminUserPage,
  type NetworkPlan,
  type NetworkSubscription as ApiNetworkSubscription,
  type NetworkSubscriptionCommandInput,
  type NetworkSubscriptionPage,
  type NetworkSubscriptionSummary,
  type SaveMemberTypeInput,
  type SaveUserMembershipPlanInput,
  type StartUserMembershipInput,
  type UserMembershipPage,
  type UserMembershipPlan as ApiUserMembershipPlan,
  type UserMembershipPlanOptions,
  type UserMembershipPlanPage,
  type UserMembershipSummary,
} from '@alumnicommons/api-client';
import type {
  MemberType,
  MemberTypeAdminService,
  MemberTypeDraft,
  MemberTypeScope,
  MembershipEligibility,
  MembershipPage,
  NetworkSubscription,
  NetworkSubscriptionAdminService,
  NetworkSubscriptionChange,
  UserMembership,
  UserMembershipAdminService,
  UserMembershipPlan,
  UserMembershipPlanDraft,
} from './types';

export const memberTypeAdminService: MemberTypeAdminService = {
  async list(scope, request) {
    const values = scope === 'platform'
      ? await apiRequest<MemberTypeDefinition[]>('/api/v1/admin/platform/member-types')
      : await apiRequest<EffectiveMemberType[]>('/api/v1/admin/network/member-types');
    const normalized = values.map((value) => memberType(value, scope));
    const search = request.search.trim().toLocaleLowerCase();
    const filtered = normalized.filter((value) => (
      (!request.status || value.status === request.status)
      && (!search || `${value.name} ${value.pluralName} ${value.description} ${value.key}`.toLocaleLowerCase().includes(search))
    ));
    return page(filtered, request.offset, request.limit);
  },

  async save(scope, draft) {
    const path = scope === 'platform'
      ? '/api/v1/admin/platform/member-types'
      : '/api/v1/admin/network/member-types';
    const saved = await apiRequest<MemberTypeDefinition>(path, jsonRequest('PUT', memberTypeInput(draft)));
    return memberType(saved, scope);
  },

  remove(scope, key, revision) {
    const prefix = scope === 'platform'
      ? '/api/v1/admin/platform/member-types'
      : '/api/v1/admin/network/member-types';
    return apiRequest<void>(
      `${prefix}/${encodeURIComponent(key)}?revision=${encodeURIComponent(revision)}`,
      { method: 'DELETE' },
    );
  },
};

export const networkSubscriptionAdminService: NetworkSubscriptionAdminService = {
  async list(request) {
    const response = await apiRequest<NetworkSubscriptionPage>(
      `/api/v1/admin/platform/network-subscriptions?${listParameters(request)}`,
    );
    return { items: response.items.map(networkSubscription), total: response.page.total };
  },

  async listPlans() {
    const plans = await apiRequest<NetworkPlan[]>('/api/v1/admin/platform/network-plans');
    return plans.map((plan) => ({ id: plan.id, key: plan.plan_key, name: plan.name, summary: plan.description }));
  },

  async update(change) {
    const planChanged = change.planKey !== change.current.planKey;
    const statusChanged = change.status !== change.current.status;
    if (planChanged && statusChanged) {
      throw new Error('Change the plan or the access state, then save before changing the other.');
    }
    if (planChanged && change.current.status !== 'active') {
      throw new Error('Set the access state to Active and save before changing the plan.');
    }
    if (!planChanged && !statusChanged) return change.current;

    const plans = await this.listPlans();
    const plan = plans.find((value) => value.key === change.planKey);
    if (!plan) throw new Error('Select an available Network subscription plan.');
    const action = planChanged ? 'change' : subscriptionAction(change);
    const input: NetworkSubscriptionCommandInput = {
      command_key: change.commandKey,
      action,
      effective_at: new Date().toISOString(),
      ...(action === 'activate' || action === 'change' ? { network_plan_id: plan.id } : {}),
    };
    const saved = await apiRequest<ApiNetworkSubscription>(
      `/api/v1/admin/platform/networks/${encodeURIComponent(change.networkId)}/subscription`,
      jsonRequest('PUT', input),
    );
    return {
      ...change.current,
      status: saved.status,
      renewalAt: saved.current_period_end ?? null,
      planKey: plan.key,
      planName: plan.name,
    };
  },
};

export const userMembershipAdminService: UserMembershipAdminService = {
  async listPlans(request) {
    const response = await apiRequest<UserMembershipPlanPage>(
      `/api/v1/admin/network/user-membership-plans?${listParameters(request)}`,
    );
    return { items: response.items.map(userMembershipPlan), total: response.page.total };
  },

  async getPlan(key) {
    const response = await apiRequest<ApiUserMembershipPlan>(
      `/api/v1/admin/network/user-membership-plans/${encodeURIComponent(key)}`,
    );
    return userMembershipPlan(response);
  },

  async savePlan(draft) {
    const saved = await apiRequest<ApiUserMembershipPlan>(
      '/api/v1/admin/network/user-membership-plans',
      jsonRequest('PUT', userMembershipPlanInput(draft)),
    );
    return userMembershipPlan(saved);
  },

  removePlan(key, revision) {
    return apiRequest<void>(
      `/api/v1/admin/network/user-membership-plans/${encodeURIComponent(key)}?revision=${encodeURIComponent(revision)}`,
      { method: 'DELETE' },
    );
  },

  async getPlanOptions() {
    const options = await membershipPlanOptions();
    return {
      roles: options.roles.map((role) => ({ key: role.role_key, name: role.name })),
      fields: options.eligibility_fields.map((field) => ({
        key: field.field_key,
        label: field.label,
        source: field.source,
        valueKind: field.value_kind,
        operators: [...field.operators],
        choices: field.choices.map((choice) => ({ ...choice })),
      })),
    };
  },

  async searchUsers(search) {
    const parameters = new URLSearchParams({ scope_type: 'network', search, limit: '10', offset: '0' });
    const response = await apiRequest<NetworkAdminUserPage>(`/api/v1/admin/network/users?${parameters}`);
    return response.items.map((user) => ({ id: user.id, name: user.display_name, email: user.email }));
  },

  async listMemberships(request) {
    const response = await apiRequest<UserMembershipPage>(
      `/api/v1/admin/network/user-memberships?${listParameters(request)}`,
    );
    return { items: response.items.map(userMembership), total: response.page.total };
  },

  async saveMembership(change) {
    const path = `/api/v1/admin/network/users/${encodeURIComponent(change.userId)}/user-membership`;
    if (change.status === 'cancelled' || change.status === 'expired') {
      const input: EndUserMembershipInput = {
        command_key: change.commandKey,
        action: change.status === 'cancelled' ? 'cancel' : 'expire',
        effective_at: new Date().toISOString(),
      };
      return userMembership(await apiRequest<UserMembershipSummary>(`${path}/end`, jsonRequest('PUT', input)));
    }
    if (change.status === 'pending') {
      throw new Error('Pending memberships cannot be changed from this workspace.');
    }
    const input: StartUserMembershipInput = {
      command_key: change.commandKey,
      user_membership_plan_key: change.planKey,
      effective_at: new Date().toISOString(),
    };
    return userMembership(await apiRequest<UserMembershipSummary>(path, jsonRequest('PUT', input)));
  },
};

function memberTypeInput(draft: MemberTypeDraft): SaveMemberTypeInput {
  return {
    member_type_key: draft.key,
    definition_state: 'defined',
    singular_name: draft.name,
    plural_name: draft.pluralName,
    description: draft.description,
    status: draft.status,
    is_default: draft.isDefault,
    allow_self_selection: draft.selfSelectable,
    directory_visibility: draft.directoryVisibility,
    directory_filterable: draft.directoryFilterable,
    sort_order: draft.sortOrder,
    ...(draft.revision ? { revision: draft.revision } : {}),
  };
}

function memberType(value: MemberTypeDefinition | EffectiveMemberType, scope: MemberTypeScope): MemberType {
  if (value.definition_state !== 'defined'
    || value.singular_name === undefined
    || value.plural_name === undefined
    || value.description === undefined
    || value.status === undefined
    || value.is_default === undefined
    || value.allow_self_selection === undefined
    || value.directory_visibility === undefined
    || value.directory_filterable === undefined
    || value.sort_order === undefined) {
    throw new Error('A Member Type response is incomplete.');
  }
  const effective = 'source_scope' in value;
  return {
    key: value.member_type_key,
    name: value.singular_name,
    pluralName: value.plural_name,
    description: value.description,
    status: value.status,
    source: effective ? value.source_scope : scope,
    inherited: effective ? value.inherited : false,
    isDefault: value.is_default,
    selfSelectable: value.allow_self_selection,
    directoryVisibility: value.directory_visibility,
    directoryFilterable: value.directory_filterable,
    sortOrder: value.sort_order,
    assignedUsers: value.assignment_count,
    revision: value.revision,
  };
}

function networkSubscription(value: NetworkSubscriptionSummary): NetworkSubscription {
  return {
    networkId: value.network_id,
    networkName: value.network_name,
    planKey: value.network_plan_key,
    planName: value.network_plan_name,
    status: value.status,
    renewalAt: value.current_period_end ?? null,
    siteUsage: value.site_count,
    userUsage: value.user_count,
  };
}

function subscriptionAction(change: NetworkSubscriptionChange): NetworkSubscriptionCommandInput['action'] {
  switch (change.status) {
    case 'active': return ['cancelled', 'expired'].includes(change.current.status) ? 'activate' : 'change';
    case 'past_due': return 'mark_past_due';
    case 'suspended': return 'suspend';
    case 'cancelled': return 'cancel';
    case 'expired': return 'expire';
    case 'trialing': throw new Error('A subscription cannot be returned to trial status.');
  }
}

function userMembershipPlan(value: ApiUserMembershipPlan): UserMembershipPlan {
  return {
    key: value.plan_key,
    name: value.name,
    description: value.description,
    status: value.status,
    allowSelfEnrollment: value.allow_self_enrollment,
    durationDays: value.duration_days,
    eligibility: eligibility(value.eligibility_conditions),
    roleKey: value.assigned_role_key,
    roleName: value.assigned_role_name,
    expiryRoleKey: value.exit_role_key,
    expiryRoleName: value.exit_role_name,
    entitlements: structuredClone(value.entitlements),
    activeMemberships: value.active_membership_count,
    revision: value.revision,
  };
}

function userMembershipPlanInput(draft: UserMembershipPlanDraft): SaveUserMembershipPlanInput {
  return {
    plan_key: draft.key,
    name: draft.name,
    description: draft.description,
    status: draft.status,
    allow_self_enrollment: draft.allowSelfEnrollment,
    eligibility_conditions: draft.eligibility.rules.length ? structuredClone(draft.eligibility) : null,
    duration_days: draft.durationDays,
    assigned_role_key: draft.roleKey,
    exit_role_key: draft.expiryRoleKey,
    entitlements: structuredClone(draft.entitlements),
    ...(draft.revision ? { revision: draft.revision } : {}),
  };
}

function eligibility(value: ApiUserMembershipPlan['eligibility_conditions']): MembershipEligibility {
  return value ? structuredClone(value) as MembershipEligibility : { match: 'all', rules: [] };
}

function userMembership(value: UserMembershipSummary): UserMembership {
  return {
    id: value.id,
    userId: value.user_id,
    userName: value.user_display_name,
    email: value.user_email,
    planKey: value.plan_key,
    planName: value.plan_name,
    status: value.status,
    roleName: value.assigned_role_name,
    expiresAt: value.expires_at ?? null,
  };
}

function membershipPlanOptions() {
  return apiRequest<UserMembershipPlanOptions>('/api/v1/admin/network/user-membership-plans/options');
}

function listParameters(request: { search: string; status?: string; limit: number; offset: number }): URLSearchParams {
  const parameters = new URLSearchParams({
    search: request.search,
    limit: String(request.limit),
    offset: String(request.offset),
  });
  if (request.status) parameters.set('status', request.status);
  return parameters;
}

function page<T>(items: T[], offset: number, limit: number): MembershipPage<T> {
  return { items: items.slice(offset, offset + limit), total: items.length };
}

function jsonRequest(method: 'PUT', input: unknown): RequestInit {
  return { method, body: JSON.stringify(input) };
}
