import type { NetworkProfileFieldSchema, ProfileFieldSchema } from '@alumnicommons/api-client';
import { Hooks, type HookScope } from '../../core/extensions/hooks.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import type { ProfileFieldActor } from './fields-service.ts';

export type ProfileFilterDefinitions = {
  'profile.fields.platform.get': {
    value: ProfileFieldSchema;
    args: readonly [tenant: TenantContext, actor: ProfileFieldActor];
  };
  'profile.fields.network.get': {
    value: NetworkProfileFieldSchema;
    args: readonly [tenant: TenantContext, actor: ProfileFieldActor];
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
    ],
  });
  for (const register of registrations) register(hooks);
  registry.freeze();
  return hooks;
}
