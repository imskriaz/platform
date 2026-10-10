import type { AuthUser } from '@platform/api-client';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { AuthenticationServiceContract } from './service.ts';
import { sessionCredential } from './credentials.ts';
import type { RequestLifetime } from '../platform/request-lifetime.ts';

export class AuthenticationRequiredError extends Error {}

export async function authenticatedPrincipal(
  request: Request,
  tenant: TenantContext,
  service: Pick<AuthenticationServiceContract, 'session'>,
  lifetime?: RequestLifetime,
): Promise<AuthUser> {
  lifetime?.assertActive();
  request.signal.throwIfAborted();
  const session = await service.session(tenant, sessionCredential(request));
  lifetime?.assertActive();
  request.signal.throwIfAborted();
  if (!session.authenticated || !session.user) throw new AuthenticationRequiredError();
  if (session.expires_at !== undefined) {
    const expiry = Date.parse(session.expires_at);
    if (!Number.isFinite(expiry) || expiry <= Date.now()) throw new AuthenticationRequiredError();
    lifetime?.expireAt(expiry);
    lifetime?.assertActive();
  }
  return session.user;
}

export function principalTransactionContext(tenant: TenantContext, principal: AuthUser, lifetime?: RequestLifetime) {
  return {
    networkId: tenant.network_id,
    siteId: tenant.site_id,
    userId: principal.id,
    platformAdmin: principal.platform_admin,
    networkAdmin: principal.network_role === 'network_admin',
    siteAdmin: false,
    ...(lifetime ? { signal: lifetime.signal, assertActive: lifetime.assertActive } : {}),
  };
}

export async function authenticatedAdminContext(request: Request, tenant: TenantContext,
  authentication: Pick<AuthenticationServiceContract, 'session'>, lifetime?: RequestLifetime) {
  const principal = await authenticatedPrincipal(request, tenant, authentication, lifetime);
  const transactionContext = principalTransactionContext(tenant, principal, lifetime);
  return { tenant, transactionContext, ...(lifetime ? { requestId: lifetime.requestId,
    deadlineAt: lifetime.deadlineAt, signal: lifetime.signal, diagnostics: lifetime.diagnostics } : {}), actor: {
    userId: principal.id, networkId: tenant.network_id, platformAdmin: principal.platform_admin,
    networkAdmin: transactionContext.networkAdmin, siteAdmin: transactionContext.siteAdmin,
  } };
}
