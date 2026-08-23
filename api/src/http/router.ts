import {
  tenantResolver,
  TenantRegistryUnavailableError,
  UnknownSiteError,
  type TenantContext,
} from '../core/tenancy/resolver.ts';
import { tenantInformation } from '../core/tenancy/info.ts';
import { matchImplementedOperation } from './operation-contracts.ts';
import { apiError, jsonResponse } from './response.ts';
import { routeAuthenticationOperation } from './auth-routes.ts';
import { authenticationService, type AuthenticationServiceContract } from '../core/auth/service.ts';
import { publicRuntime } from '../core/public-runtime.ts';
import { routePublicOperation, type PublicRouteServices } from './public-routes.ts';
import { routeAdminOperation } from './admin-routes.ts';
import { randomUUID } from 'node:crypto';

type ResolveTenant = (origin: string, path: string) => Promise<TenantContext>;
type RouteDependencies = {
  resolveTenant?: ResolveTenant;
  authentication?: AuthenticationServiceContract;
  public?: PublicRouteServices;
};

export async function routeApiRequest(
  request: Request,
  route: readonly string[],
  dependencies: RouteDependencies | ResolveTenant = {},
): Promise<Response> {
  const requestId = randomUUID();
  const started = performance.now();
  try {
    const response = await routeRequest(request, route, dependencies);
    response.headers.set('X-Request-Id', requestId);
    if (response.status >= 500) logRequestFailure(requestId, request, route, response.status, started);
    return response;
  } catch (error) {
    logRequestFailure(requestId, request, route, 503, started, error);
    const response = apiError(503, 'api_unavailable', 'The service is temporarily unavailable.');
    response.headers.set('X-Request-Id', requestId);
    return response;
  }
}

async function routeRequest(
  request: Request,
  route: readonly string[],
  dependencies: RouteDependencies | ResolveTenant,
): Promise<Response> {
  const resolvedDependencies = typeof dependencies === 'function'
    ? { resolveTenant: dependencies }
    : dependencies;
  const operation = matchImplementedOperation(request.method, route);
  if (!operation) return apiError(404, 'resource_not_found', 'The requested resource was not found.');

  const resolved = await resolveRequestTenant(request, resolvedDependencies.resolveTenant ?? defaultTenantResolver);
  if (resolved instanceof Response) return resolved;
  if (operation.contract.operationId === 'getApiInfo') return jsonResponse(tenantInformation(resolved.tenant));
  if (isPublicOperation(operation.contract.operationId)) {
    const runtime = resolvedDependencies.public ?? publicRuntime();
    return routePublicOperation(operation.contract.operationId, request, resolved.tenant, {
      ...runtime,
      authentication: resolvedDependencies.authentication ?? authenticationService(),
    }, operation.pathParameters);
  }
  if (isAdminOperation(operation.contract.operationId)) {
    return routeAdminOperation(
      operation.contract.operationId,
      request,
      resolved.tenant,
      operation.pathParameters,
      { ...publicRuntime(), authentication: resolvedDependencies.authentication ?? authenticationService() },
    );
  }
  return routeAuthenticationOperation(
    operation.contract.operationId,
    request,
    resolved.tenant,
    resolved.secure,
    resolvedDependencies.authentication ?? authenticationService(),
  );
}

function logRequestFailure(
  requestId: string,
  request: Request,
  route: readonly string[],
  status: number,
  started: number,
  error?: unknown,
): void {
  const cause = error instanceof Error ? { error_name: error.name, error_message: error.message } : {};
  console.error(JSON.stringify({
    level: 'error',
    event: 'api_request_failed',
    request_id: requestId,
    method: request.method,
    route: `/api/v1/${route.join('/')}`,
    status,
    duration_ms: Math.max(0, Math.round(performance.now() - started)),
    ...cause,
  }));
}

export function isAdminOperation(operationId: string): boolean {
  return operationId.startsWith('getAdmin')
    || operationId.startsWith('listAdmin')
    || operationId.startsWith('listPlatform')
    || operationId.startsWith('listNetwork')
    || operationId.startsWith('listSite')
    || operationId.startsWith('getPlatform')
    || operationId === 'getAssetContent'
    || operationId.startsWith('getSite')
    || operationId.startsWith('updateSite')
    || operationId.startsWith('getNetwork')
    || operationId.startsWith('updateNetwork')
    || operationId.startsWith('replaceAdmin')
    || operationId.startsWith('createPlatform')
    || operationId.startsWith('updatePlatform')
    || operationId.startsWith('deletePlatform')
    || operationId.startsWith('createNetwork')
    || operationId.startsWith('deleteNetwork')
    || operationId.startsWith('createAdmin')
    || operationId.startsWith('updateAdmin')
    || operationId.startsWith('deleteAdmin')
    || operationId.startsWith('regeneratePlatform')
    || operationId.startsWith('assignPlatform')
    || operationId.startsWith('regenerateNetwork')
    || operationId.startsWith('assignNetwork')
    || operationId.startsWith('assignSite');
}

function isPublicOperation(operationId: string): operationId is
  'listUsers'
  | 'listAccessibleNetworks'
  | 'listFieldGroups'
  | 'listPosts'
  | 'listBlockTypes'
  | 'getPublicPostBlocks'
  | 'listActiveLanguages'
  | 'listNotifications'
  | 'getPublishedForm'
  | 'submitForm'
  | 'updateNotificationState'
  | 'markAllNotificationsRead' {
  return [
    'listUsers',
    'listAccessibleNetworks',
    'listFieldGroups',
    'listPosts',
    'listBlockTypes',
    'getPublicPostBlocks',
    'listActiveLanguages',
    'listNotifications',
    'getPublishedForm',
    'submitForm',
    'updateNotificationState',
    'markAllNotificationsRead',
  ].includes(operationId);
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
