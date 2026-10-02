import type { PoolClient } from 'pg';
import type { PostTypeDefinition } from '@platform/api-client';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { RoleActor } from '../roles/types.ts';
import type { RoleAuthorization, PostTypeCatalog, SitePostTypeProvider } from './types.ts';
import { AdminContentForbiddenError } from './errors.ts';

export type PostEffectOwner = Readonly<{ author_user_id: string; post_type: string; status?: string }>;
export type PostEffectAuthorization = (client: PoolClient, owner: PostEffectOwner) => Promise<void>;

/** The transaction owns requester, signed contribution and role policy fences
 * before acquiring a Post row lock. Never reuse HTTP actor privilege flags. */
export async function authorizeCurrentPostEffect(
  client: PoolClient, tenant: TenantContext, actor: RoleActor, owner: PostEffectOwner,
  action: string, roles: RoleAuthorization, postTypes: PostTypeCatalog,
  sitePostTypes?: SitePostTypeProvider, forbidden: () => Error = () => new AdminContentForbiddenError(),
): Promise<PostTypeDefinition> {
  const { current, context } = await currentPostRequester(client, tenant, actor, forbidden);
  const definition = (sitePostTypes ? await sitePostTypes.effectiveTypes(tenant, client) : postTypes.types())
    .find((candidate) => candidate.key === owner.post_type);
  if (!definition) throw forbidden();
  const resolvedAction = ['edit', 'delete', 'read'].includes(action)
    ? `${action}_${owner.author_user_id === current.userId ? 'own' : 'others'}` : action;
  if (!await roles.allowed(current, { scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id },
    definition.capability_key, resolvedAction, context, client)) throw forbidden();
  return definition;
}


/** Trusted current identity and privilege flags for Site effects. The caller
 * must enter its transaction with this user's exact Network/Site context. */
export async function currentPostRequester(client: PoolClient, tenant: TenantContext, actor: RoleActor,
  forbidden: () => Error = () => new AdminContentForbiddenError()) {
  const rows = (await client.query<{ platform_admin: boolean; network_admin: boolean }>(
    'SELECT * FROM lock_current_requester($1::BIGINT,$2::BIGINT,$3::BIGINT)',
    [actor.userId, tenant.network_id, tenant.site_id],
  )).rows;
  const flags = rows[0];
  if (rows.length !== 1 || typeof flags?.platform_admin !== 'boolean' || typeof flags.network_admin !== 'boolean') throw forbidden();
  const current: RoleActor = { userId: actor.userId, networkId: tenant.network_id,
    platformAdmin: flags.platform_admin, networkAdmin: flags.network_admin };
  const context = { networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId,
    platformAdmin: current.platformAdmin, networkAdmin: current.networkAdmin, siteAdmin: false };
  await client.query("SELECT set_config('app.is_platform_admin',$1,true),set_config('app.is_network_admin',$2,true),set_config('app.is_site_admin','false',true)",
    [String(current.platformAdmin), String(current.networkAdmin)]);
  return { current, context };
}
