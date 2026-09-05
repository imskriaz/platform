import type { ProfileFieldsService } from './fields-service.ts';
import type { ProfileHooks } from './hooks.ts';
import type { MemberTypeService } from './member-type-service.ts';
import type { profileManifest, profileRoleContribution } from './manifest.ts';
import type { ProfileActivation } from './activation.ts';
import type { ProfileEligibilityReader } from './eligibility.ts';
import type { MemberDirectoryService } from './directory-service.ts';
import type { MemberProfileService } from './detail-service.ts';
import type { ProfileValuesService } from './values-service.ts';
import type { ProfileConnectionService } from './connection-service.ts';

export type ProfileRegistration = {
  manifest: typeof profileManifest;
  roleContribution: typeof profileRoleContribution;
  hooks: ProfileHooks;
  activation: ProfileActivation;
  profileFields: ProfileFieldsService;
  directory: MemberDirectoryService;
  memberProfile: MemberProfileService;
  profileValues: ProfileValuesService;
  connections: ProfileConnectionService;
  memberTypes: MemberTypeService;
  eligibility: ProfileEligibilityReader;
};

export type ProfileServices = Pick<
  ProfileRegistration,
  'activation' | 'profileFields' | 'directory' | 'memberProfile' | 'profileValues' | 'connections' | 'memberTypes' | 'eligibility'
>;

export type ProfileServiceFactory = (hooks: ProfileHooks) => ProfileServices;
