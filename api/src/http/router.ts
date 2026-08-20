import {
  tenantResolver,
  TenantRegistryUnavailableError,
  UnknownSiteError,
  type TenantContext,
} from '../core/tenancy/resolver.ts';
import { tenantInformation } from '../core/tenancy/info.ts';
import { getApiInfoOperation } from './operation-contracts.ts';
import { apiError, jsonResponse } from './response.ts';

type ResolveTenant = (origin: string, path: string) => Promise<TenantContext>;

export async function routeApiRequest(
  request: Request,
  route: readonly string[],
  resolveTenant: ResolveTenant = defaultTenantResolver,
): Promise<Response> {
  if (
    request.method === getApiInfoOperation.method
    && routePath(route) === getApiInfoOperation.path
  ) {
    return information(request, resolveTenant);
  }
  return apiError(404, 'resource_not_found', 'The requested resource was not found.');
}

function routePath(route: readonly string[]): string {
  return `/${route.join('/')}`;
}

async function information(request: Request, resolveTenant: ResolveTenant): Promise<Response> {
  const host = request.headers.get('host');
  if (!host) return unknownSiteResponse();

  const requestURL = new URL(request.url);
  const scheme = trustedRequestScheme(request.headers.get('x-forwarded-proto'), requestURL.protocol);
  if (!scheme) return unknownSiteResponse();

  const sitePath = request.headers.get('x-alumnicommons-site-path') ?? '/';
  try {
    const tenant = await resolveTenant(`${scheme}//${host}`, sitePath);
    return jsonResponse(tenantInformation(tenant));
  } catch (error) {
    if (error instanceof UnknownSiteError) return unknownSiteResponse();
    if (error instanceof TenantRegistryUnavailableError) {
      console.error('Tenant resolution failed.', error.cause ?? error);
    } else {
      console.error('Unexpected tenant resolution failure.', error);
    }
    return apiError(
      503,
      'tenant_registry_unavailable',
      'Site verification is temporarily unavailable.',
    );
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
