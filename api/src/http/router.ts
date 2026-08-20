import {
  tenantResolver,
  TenantRegistryUnavailableError,
  UnknownSiteError,
  type TenantContext,
} from '../core/tenancy/resolver.ts';
import { tenantInformation } from '../core/tenancy/info.ts';
import { implementedOperationContracts } from './operation-contracts.ts';
import { apiError, jsonResponse } from './response.ts';
import { routeAuthenticationOperation } from './auth-routes.ts';
import { authenticationService, type AuthenticationServiceContract } from '../core/auth/service.ts';

type ResolveTenant = (origin: string, path: string) => Promise<TenantContext>;
type RouteDependencies = {
  resolveTenant?: ResolveTenant;
  authentication?: AuthenticationServiceContract;
};

export async function routeApiRequest(
  request: Request,
  route: readonly string[],
  dependencies: RouteDependencies | ResolveTenant = {},
): Promise<Response> {
  const resolvedDependencies = typeof dependencies === 'function'
    ? { resolveTenant: dependencies }
    : dependencies;
  const operation = implementedOperationContracts.find(
    (candidate) => candidate.method === request.method && candidate.path === routePath(route),
  );
  if (!operation) return apiError(404, 'resource_not_found', 'The requested resource was not found.');

  const resolved = await resolveRequestTenant(request, resolvedDependencies.resolveTenant ?? defaultTenantResolver);
  if (resolved instanceof Response) return resolved;
  if (operation.operationId === 'getApiInfo') return jsonResponse(tenantInformation(resolved.tenant));
  return routeAuthenticationOperation(
    operation.operationId,
    request,
    resolved.tenant,
    resolved.secure,
    resolvedDependencies.authentication ?? authenticationService(),
  );
}

function routePath(route: readonly string[]): string {
  return `/${route.join('/')}`;
}

async function resolveRequestTenant(
  request: Request,
  resolveTenant: ResolveTenant,
): Promise<{ tenant: TenantContext; secure: boolean } | Response> {
  const host = request.headers.get('host');
  if (!host) return unknownSiteResponse();
  const requestURL = new URL(request.url);
  const scheme = trustedRequestScheme(request.headers.get('x-forwarded-proto'), requestURL.protocol);
  if (!scheme) return unknownSiteResponse();
  try {
    return {
      tenant: await resolveTenant(`${scheme}//${host}`, request.headers.get('x-alumnicommons-site-path') ?? '/'),
      secure: scheme === 'https:',
    };
  } catch (error) {
    if (error instanceof UnknownSiteError) return unknownSiteResponse();
    if (error instanceof TenantRegistryUnavailableError) {
      console.error('Tenant resolution failed.', error.cause ?? error);
    } else {
      console.error('Unexpected tenant resolution failure.', error);
    }
    return apiError(503, 'tenant_registry_unavailable', 'Site verification is temporarily unavailable.');
  }
}

function defaultTenantResolver(origin: string, path: string): Promise<TenantContext> {
  return tenantResolver().resolve(origin, path);
}

function trustedRequestScheme(forwarded: string | null, fallback: string): 'http:' | 'https:' | undefined {
  const candidate = forwarded?.split(',', 1)[0]?.trim().toLowerCase();
  if (candidate === 'http' || candidate === 'https') return `${candidate}:`;
  if (fallback === 'http:' || fallback === 'https:') return fallback;
  return undefined;
}

function unknownSiteResponse(): Response {
  return apiError(421, 'unknown_site_url', 'This Site URL is invalid or inactive.');
}
