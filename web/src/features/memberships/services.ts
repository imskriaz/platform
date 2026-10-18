import {
  apiRequest,
  type EndUserMembershipInput,
  type NetworkAdminUserPage,
  type NetworkPlan,
  type NetworkSubscription as ApiNetworkSubscription,
  type NetworkSubscriptionCommandInput,
  type NetworkSubscriptionPage,
  type NetworkSubscriptionSummary,
  type SaveUserMembershipPlanInput,
  type StartUserMembershipInput,
  type UserMembershipPage,
  type UserMembershipPlan as ApiUserMembershipPlan,
  type UserMembershipPlanOptions,
  type UserMembershipPlanPage,
  type UserMembershipSummary,
} from '@platform/api-client';
import type {
  MembershipEligibility,
  NetworkSubscription,
  NetworkSubscriptionAdminService,
  NetworkSubscriptionChange,
  UserMembership,
  UserMembershipAdminService,
  UserMembershipPlan,
  UserMembershipPlanDraft,
} from './types';

export const networkSubscriptionAdminService: NetworkSubscriptionAdminService = {
  async list(request, signal) {
    const response = await apiRequest<NetworkSubscriptionPage>(
      `/api/v1/admin/platform/network-subscriptions?${listParameters(request)}`,
      { signal },
    );
    return { items: response.items.map(networkSubscription), total: response.page.total };
  },

  async listPlans(signal) {
    const plans = await apiRequest<NetworkPlan[]>('/api/v1/admin/platform/network-plans', { signal });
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
  async listPlans(request, signal) {
    const response = await apiRequest<UserMembershipPlanPage>(
      `/api/v1/admin/network/user-membership-plans?${listParameters(request)}`,
      { signal },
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

  async getPlanOptions(signal) {
    const options = await membershipPlanOptions(signal);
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

  async searchUsers(search, signal) {
    const parameters = new URLSearchParams({ scope_type: 'network', search, limit: '10', offset: '0' });
    const response = await apiRequest<NetworkAdminUserPage>(`/api/v1/admin/network/users?${parameters}`, { signal });
    return response.items.map((user) => ({ id: user.id, name: user.display_name, email: user.email }));
  },

  async listMemberships(request, signal) {
    const response = await apiRequest<UserMembershipPage>(
      `/api/v1/admin/network/user-memberships?${listParameters(request)}`,
      { signal },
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

function membershipPlanOptions(signal?: AbortSignal) {
  return apiRequest<UserMembershipPlanOptions>('/api/v1/admin/network/user-membership-plans/options', { signal });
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

function jsonRequest(method: 'PUT', input: unknown): RequestInit {
  return { method, body: JSON.stringify(input) };
}
