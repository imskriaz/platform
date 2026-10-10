import type { PoolClient } from 'pg';
import type { TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { RoleActor } from '../roles/types.ts';
import type { RoleAuthorization } from './types.ts';
import { currentSiteRequester } from '../auth/current-requester.ts';
import { AdminContentForbiddenError } from './errors.ts';

/** Taxonomy policy stays with content; trusted identity and RLS stay shared. */
export async function requireTaxonomyCapability(roles: RoleAuthorization, tenant: TenantContext,
  actor: RoleActor, action: 'view' | 'manage', context?: TransactionContext, client?: PoolClient): Promise<void> {
  context?.assertActive?.();
  context?.signal?.throwIfAborted();
  const current = client ? await currentSiteRequester(client, tenant, actor, () => new AdminContentForbiddenError()) : undefined;
  if (!await roles.allowed(current?.current ?? actor, { scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id },
    'core.taxonomy', action, current?.context ?? context, client)) throw new AdminContentForbiddenError();
  context?.assertActive?.();
  context?.signal?.throwIfAborted();
}
