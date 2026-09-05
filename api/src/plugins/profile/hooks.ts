import type { MemberPage, MemberProfile, NetworkProfileFieldSchema, ProfileConnection, ProfileFieldSchema } from '@platform/api-client';
import { Hooks, type HookScope } from '../../core/extensions/hooks.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import type { MemberDirectoryActor } from './directory-service.ts';
import type { MemberDirectoryInput } from './directory-repository.ts';
import type { ProfileFieldActor } from './fields-service.ts';
import type { MemberProfileActor } from './detail-service.ts';

export type ProfileFilterDefinitions = {
  'profile.fields.platform.get': {
    value: ProfileFieldSchema;
    args: readonly [tenant: TenantContext, actor: ProfileFieldActor];
  };
  'profile.fields.network.get': {
    value: NetworkProfileFieldSchema;
    args: readonly [tenant: TenantContext, actor: ProfileFieldActor];
  };
  'profile.members.list': {
    value: MemberPage;
    args: readonly [tenant: TenantContext, actor: MemberDirectoryActor, input: MemberDirectoryInput];
  };
  'profile.member.get': {
    value: MemberProfile;
    args: readonly [tenant: TenantContext, actor: MemberProfileActor, memberId: string];
  };
};

export type ProfileActionDefinitions = {
  'profile.fields.platform.updated': readonly [
    tenant: TenantContext,
    actor: ProfileFieldActor,
    result: ProfileFieldSchema,
  ];
  'profile.fields.network.updated': readonly [
    tenant: TenantContext,
    actor: ProfileFieldActor,
    result: NetworkProfileFieldSchema,
  ];
  'profile.members.listed': readonly [
    tenant: TenantContext,
    actor: MemberDirectoryActor,
    result: MemberPage,
  ];
  'profile.member.viewed': readonly [
    tenant: TenantContext,
    actor: MemberProfileActor,
    result: MemberProfile,
  ];
  'profile.member.updated': readonly [
    tenant: TenantContext,
    actor: MemberProfileActor,
    result: import('@platform/api-client').ProfileFieldValues,
  ];
  'profile.member.erased': readonly [
    tenant: TenantContext,
    actor: MemberProfileActor,
    result: import('@platform/api-client').ProfilePrivacyErasure,
  ];
  'profile.connection.requested': readonly [tenant: TenantContext, actor: MemberProfileActor, result: ProfileConnection];
  'profile.connection.updated': readonly [tenant: TenantContext, actor: MemberProfileActor, result: ProfileConnection];
  'profile.connection.removed': readonly [tenant: TenantContext, actor: MemberProfileActor, result: ProfileConnection];
};

export type ProfileHooks = HookScope<ProfileActionDefinitions, ProfileFilterDefinitions>;
export type RegisterProfileHooks = (hooks: ProfileHooks) => void;

export function createProfileHooks(
  registrations: readonly RegisterProfileHooks[] = [],
): ProfileHooks {
  const registry = new Hooks<ProfileActionDefinitions, ProfileFilterDefinitions>();
  const hooks = registry.scope({
    owner: 'plugin:profile',
    prefix: 'profile.',
    names: [
      'profile.fields.platform.get',
      'profile.fields.network.get',
      'profile.fields.platform.updated',
      'profile.fields.network.updated',
      'profile.members.list',
      'profile.members.listed',
      'profile.member.get',
      'profile.member.viewed',
      'profile.member.updated',
      'profile.member.erased',
      'profile.connection.requested',
      'profile.connection.updated',
      'profile.connection.removed',
    ],
  });
  for (const register of registrations) register(hooks);
  registry.freeze();
  return hooks;
}
