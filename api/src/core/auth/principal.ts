import type { AuthUser } from '@platform/api-client';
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
    networkAdmin: principal.network_role === 'network_admin',
    siteAdmin: false,
  };
}

export async function authenticatedAdminContext(request: Request, tenant: TenantContext,
  authentication: Pick<AuthenticationServiceContract, 'session'>) {
  const principal = await authenticatedPrincipal(request, tenant, authentication);
  const transactionContext = principalTransactionContext(tenant, principal);
  return { tenant, transactionContext, actor: {
    userId: principal.id, networkId: tenant.network_id, platformAdmin: principal.platform_admin,
    networkAdmin: transactionContext.networkAdmin, siteAdmin: transactionContext.siteAdmin,
  } };
}
