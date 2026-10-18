import type { PoolClient } from 'pg';
import type { Post, PostTypeDefinition } from '@platform/api-client';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { RoleActor } from '../roles/types.ts';
import type { RoleAuthorization, PostTypeCatalog, SitePostTypeProvider } from './types.ts';
import { AdminContentForbiddenError } from './errors.ts';
import { currentSiteRequester } from '../auth/current-requester.ts';

export type PostEffectOwner = Readonly<{ author_user_id: string; post_type: string; status?: string }
  & Partial<Pick<Post, 'title' | 'excerpt' | 'body_markdown' | 'revision'>>>;
export type PostEffectAuthorization = (client: PoolClient, owner: PostEffectOwner) => Promise<void>;

/** The transaction owns requester, signed contribution and role policy fences
 * before acquiring a Post row lock. Never reuse HTTP actor privilege flags. */
export async function authorizeCurrentPostEffect(
  client: PoolClient, tenant: TenantContext, actor: RoleActor, owner: PostEffectOwner,
  action: string, roles: RoleAuthorization, postTypes: PostTypeCatalog,
  sitePostTypes?: SitePostTypeProvider, forbidden: () => Error = () => new AdminContentForbiddenError(),
): Promise<PostTypeDefinition> {
  const { current, context } = await currentSiteRequester(client, tenant, actor, forbidden);
  const definition = (sitePostTypes ? await sitePostTypes.effectiveTypes(tenant, client) : postTypes.types())
    .find((candidate) => candidate.key === owner.post_type);
  if (!definition) throw forbidden();
  const resolvedAction = ['edit', 'delete', 'read'].includes(action)
    ? `${action}_${owner.author_user_id === current.userId ? 'own' : 'others'}` : action;
  if (!await roles.allowed(current, { scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id },
    definition.capability_key, resolvedAction, context, client)) throw forbidden();
  return definition;
}
