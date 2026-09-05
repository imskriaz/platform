import type { FieldRuntime } from '../../core/field/runtime.ts';
import { PostgreSQLPluginActivationRepository } from '../../core/plugins/activation.ts';
import type { RoleAuthorizationService } from '../../core/roles/service.ts';
import type { PluginManifest } from '../../core/plugins/types.ts';
import { ProfileFieldsService } from './fields-service.ts';
import type { RegisterProfileHooks } from './hooks.ts';
import { ProfileInactiveError } from './errors.ts';
import { PostgreSQLMemberTypeRepository } from './member-type-repository.ts';
import { MemberTypeService } from './member-type-service.ts';
import type { MemberTypeActor, MemberTypeScope } from './member-type-types.ts';
import { registerProfile } from './register.ts';
import { profileManifest } from './manifest.ts';
import { PostgreSQLProfileEligibilityReader } from './eligibility.ts';
import { MemberDirectoryService } from './directory-service.ts';
import { MemberProfileService } from './detail-service.ts';
import { FieldAudienceResolver } from '../../core/field/audience.ts';
import { ProfileValuesService } from './values-service.ts';
import { ProfileConnectionService } from './connection-service.ts';

export function createProfileRegistration(
  authorization: RoleAuthorizationService,
  fieldRuntime: FieldRuntime,
  manifests: readonly PluginManifest[],
  hookRegistrations: readonly RegisterProfileHooks[] = [],
) {
  const plugins = new PostgreSQLPluginActivationRepository(manifests);
  const activation = {
    async assertActive(scope: { scopeType: 'platform' } | { scopeType: 'network'; networkId: string }) {
      if (!await plugins.enabled(scope, profileManifest)) throw new ProfileInactiveError();
    },
  };
  function typeAllowed(
    actor: MemberTypeActor,
    scope: MemberTypeScope,
    action: 'view' | 'manage' | 'assign',
  ): Promise<boolean> {
      if (!actor.platform_admin && scope.network_id !== actor.network_id) return Promise.resolve(false);
      return authorization.allowed(
        {
          userId: actor.user_id,
          networkId: actor.network_id,
          platformAdmin: actor.platform_admin,
          networkAdmin: actor.network_admin,
          siteAdmin: false,
        },
        scope.scope_type === 'platform'
          ? { scopeType: 'platform' }
          : { scopeType: 'network', networkId: scope.network_id! },
        'profile.types',
        action,
        {
          userId: actor.user_id,
          networkId: scope.network_id,
          platformAdmin: actor.platform_admin,
          networkAdmin: actor.network_admin,
        },
      );
  }
  return registerProfile((hooks) => {
    const profileFields = new ProfileFieldsService(undefined, undefined, hooks, fieldRuntime);
    return {
      activation,
      eligibility: new PostgreSQLProfileEligibilityReader((client, networkId) =>
        plugins.enabled({ scopeType: 'network', networkId }, profileManifest, client)),
      profileFields,
      directory: new MemberDirectoryService(undefined, undefined, hooks),
      memberProfile: new MemberProfileService(
        profileFields,
        new FieldAudienceResolver(authorization),
        fieldRuntime,
        undefined,
        undefined,
        hooks,
      ),
      profileValues: new ProfileValuesService(
        profileFields,
        fieldRuntime,
        new FieldAudienceResolver(authorization),
        undefined,
        undefined,
        hooks,
      ),
      connections: new ProfileConnectionService(undefined, undefined, undefined, hooks),
      memberTypes: new MemberTypeService(new PostgreSQLMemberTypeRepository(), {
      can_view: (actor, scope) => typeAllowed(actor, scope, 'view'),
      can_manage: (actor, scope) => typeAllowed(actor, scope, 'manage'),
      can_assign: (actor, scope) => typeAllowed(actor, scope, 'assign'),
      }),
    };
  }, hookRegistrations);
}
