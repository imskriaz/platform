import type { RoleAuthorizationService } from '../roles/service.ts';
import { PostgreSQLMemberTypeRepository } from './repository.ts';
import { registerMemberTypes } from './register.ts';
import { MemberTypeService } from './service.ts';
import type { MemberTypeActor, MemberTypeScope } from './types.ts';

export function createMemberTypesRegistration(authorization: RoleAuthorizationService) {
  const service = new MemberTypeService(new PostgreSQLMemberTypeRepository(), {
    can_manage(actor: MemberTypeActor, scope: MemberTypeScope) {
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
        'core.member-types',
        'manage',
        {
          userId: actor.user_id,
          networkId: scope.network_id,
          platformAdmin: actor.platform_admin,
          networkAdmin: actor.network_admin,
        },
      );
    },
  });
  return registerMemberTypes(service);
}
