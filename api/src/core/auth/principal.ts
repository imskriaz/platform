import type { AuthUser } from '@alumnicommons/api-client';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { AuthenticationServiceContract } from './service.ts';
import { sessionCredential } from './credentials.ts';

export class AuthenticationRequiredError extends Error {}

export async function authenticatedPrincipal(
  request: Request,
  tenant: TenantContext,
  service: Pick<AuthenticationServiceContract, 'session'>,
): Promise<AuthUser> {
  const session = await service.session(tenant, sessionCredential(request));
  if (!session.authenticated || !session.user) throw new AuthenticationRequiredError();
  return session.user;
}

export function principalTransactionContext(tenant: TenantContext, principal: AuthUser) {
  return {
    networkId: tenant.network_id,
    siteId: tenant.site_id,
    userId: principal.id,
    platformAdmin: principal.platform_admin,
    networkAdmin: principal.network_role === 'administrator',
    siteAdmin: false,
  };
}
