import type {
  NetworkPlanService,
  NetworkSubscriptionService,
  UserMembershipPlanService,
  UserMembershipService,
} from './service.ts';
import type { MembershipsRegistration } from './types.ts';
import { membershipsManifest, membershipsRoleContribution } from './manifest.ts';

export function registerMemberships(services: {
  networkPlans: NetworkPlanService;
  networkSubscriptions: NetworkSubscriptionService;
  userMembershipPlans: UserMembershipPlanService;
  userMemberships: UserMembershipService;
}): MembershipsRegistration {
  return Object.freeze({
    manifest: membershipsManifest,
    roleContribution: membershipsRoleContribution,
    ...services,
  });
}
