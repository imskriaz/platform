import type { RoleAuthorizationService } from '../../core/roles/service.ts';
import type { PackageManifest } from '../../core/admin-roles-packages/types.ts';
import { PostgreSQLPackageActivationRepository } from '../../core/packages/activation.ts';
import { MembershipsInactiveError } from './errors.ts';
import {
  PostgreSQLNetworkPlanRepository,
  PostgreSQLNetworkSubscriptionRepository,
  PostgreSQLUserMembershipPlanRepository,
} from './admin-repositories.ts';
import { PostgreSQLUserMembershipRepository } from './repository.ts';
import { registerMemberships } from './register.ts';
import { membershipsManifest } from './manifest.ts';
import {
  NetworkPlanService,
  NetworkSubscriptionService,
  UserMembershipPlanService,
  UserMembershipService,
} from './service.ts';
import type { MembershipActor, MembershipAuthorizer } from './types.ts';
import type { ProfileEligibilityReader } from '../profile/eligibility.ts';

export function createMembershipsRegistration(
  authorization: RoleAuthorizationService,
  manifests: readonly PackageManifest[],
  profileEligibility: ProfileEligibilityReader,
) {
  const authorizer = new RoleMembershipAuthorizer(authorization);
  const packages = new PostgreSQLPackageActivationRepository(manifests);
  const activation = {
    async assert_active(actor: MembershipActor, networkId: string) {
      if (!actor.site_id || actor.network_id !== networkId || !await packages.enabled(
        { scopeType: 'network', networkId },
        membershipsManifest,
      )) throw new MembershipsInactiveError();
    },
  };
  return registerMemberships({
    networkPlans: new NetworkPlanService(new PostgreSQLNetworkPlanRepository(), authorizer),
    networkSubscriptions: new NetworkSubscriptionService(new PostgreSQLNetworkSubscriptionRepository(), authorizer),
    userMembershipPlans: new UserMembershipPlanService(
      new PostgreSQLUserMembershipPlanRepository(profileEligibility),
      authorizer,
      activation,
    ),
    userMemberships: new UserMembershipService(
      new PostgreSQLUserMembershipRepository(profileEligibility),
      authorizer,
      activation,
    ),
  });
}

class RoleMembershipAuthorizer implements MembershipAuthorizer {
  readonly #authorization: RoleAuthorizationService;

  constructor(authorization: RoleAuthorizationService) {
    this.#authorization = authorization;
  }

  async can_manage_network_plans(actor: MembershipActor): Promise<boolean> {
    return actor.platform_admin;
  }

  async can_read_network_subscription(actor: MembershipActor, networkId: string): Promise<boolean> {
    return actor.platform_admin || (actor.network_admin && actor.network_id === networkId);
  }

  async can_manage_network_subscription(actor: MembershipActor, _networkId: string): Promise<boolean> {
    return actor.platform_admin;
  }

  can_view_user_plans(actor: MembershipActor, networkId: string): Promise<boolean> {
    return this.allowed(actor, networkId, 'view');
  }

  can_manage_user_plans(actor: MembershipActor, networkId: string): Promise<boolean> {
    return this.allowed(actor, networkId, 'manage_plans');
  }

  can_view_user_memberships(actor: MembershipActor, networkId: string): Promise<boolean> {
    return this.allowed(actor, networkId, 'view');
  }

  can_manage_user_membership(actor: MembershipActor, networkId: string, userId: string): Promise<boolean> {
    if (actor.user_id === userId && actor.network_id === networkId) return Promise.resolve(true);
    return this.allowed(actor, networkId, 'manage_memberships');
  }

  private allowed(actor: MembershipActor, networkId: string, action: 'view' | 'manage_plans' | 'manage_memberships') {
    if (!actor.platform_admin && actor.network_id !== networkId) return Promise.resolve(false);
    return this.#authorization.allowed(
      {
        userId: actor.user_id,
        networkId: actor.network_id,
        platformAdmin: actor.platform_admin,
        networkAdmin: actor.network_admin,
        siteAdmin: false,
      },
      { scopeType: 'network', networkId },
      'memberships.management',
      action,
      {
        userId: actor.user_id,
        networkId,
        platformAdmin: actor.platform_admin,
        networkAdmin: actor.network_admin,
      },
    );
  }
}
