import {
  tenantResolver,
  TenantRegistryUnavailableError,
  UnknownSiteError,
  type TenantContext,
} from '../core/tenancy/resolver.ts';
import { tenantInformation } from '../core/tenancy/info.ts';
import { ThemeAssetService } from '../core/themes/assets-service.ts';
import { builtInThemeRegistry } from '../core/themes/registry.ts';
import { matchImplementedOperation } from './operation-contracts.ts';
import { apiError, jsonResponse } from './response.ts';
import { routeAuthenticationOperation } from './auth-routes.ts';
import type { AuthenticationServiceContract } from '../core/auth/service.ts';
import { publicRuntime } from '../core/public-runtime.ts';
import { routePublicOperation, type PublicRouteServices } from './public-routes.ts';
import { routeAdminOperation } from './admin-routes.ts';
import { randomUUID } from 'node:crypto';
import { routeMarketplaceOperation } from './marketplace-routes.ts';
import { routeManagedChannelConnectionOperation } from './managed-channel-routes.ts';
import { requestCookie, SESSION_COOKIE } from '../core/auth/credentials.ts';
import { apiRequestMetrics } from '../core/observability/metrics.ts';
import { routeTaskManagementOperation, type TaskManagementOperation } from './task-management-routes.ts';
import { routePluginApplicationOperation, type PluginApplicationOperationId } from './plugin-application-routes.ts';
import { routePluginUiAsset } from './plugin-ui-routes.ts';
import { routePluginRecordOperation, PLUGIN_RECORD_OPERATIONS, type PluginRecordOperationId } from './plugin-record-routes.ts';
import { tenancyConfiguration } from '../core/tenancy/configuration.ts';
import { refreshRuntimeEnvironment } from '../core/platform/runtime-environment.ts';

type ResolveTenant = (origin: string, path: string) => Promise<TenantContext>;
type RouteDependencies = {
  resolveTenant?: ResolveTenant;
  authentication?: AuthenticationServiceContract;
  public?: PublicRouteServices;
  themeAssets?: Pick<ThemeAssetService, 'get'>;
};

type ThemeAssetServiceState = typeof globalThis & {
  platformThemeAssetService?: ThemeAssetService;
};

/**
 * Keep one process-scoped asset service so its bounded release cache is shared
 * by requests. Constructing this service per request defeats that cache and
 * re-reads the installed Theme artifacts on every hit.
 */
function defaultThemeAssetService(): ThemeAssetService {
  const state = globalThis as ThemeAssetServiceState;
  state.platformThemeAssetService ??= new ThemeAssetService();
  return state.platformThemeAssetService;
}

export async function routeApiRequest(
  request: Request,
  route: readonly string[],
  dependencies: RouteDependencies | ResolveTenant = {},
): Promise<Response> {
  refreshRuntimeEnvironment();
  const requestId = randomUUID();
  const started = performance.now();
  let operationId: string | undefined;
  try {
    const response = await routeRequest(request, route, dependencies, (value) => { operationId = value; });
    response.headers.set('X-Request-Id', requestId);
    apiRequestMetrics().record(operationId, response.status, performance.now() - started);
    if (response.status >= 500) logRequestFailure(requestId, request, route, response.status, started);
    return response;
  } catch (error) {
    apiRequestMetrics().record(operationId, 503, performance.now() - started);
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
  onOperation?: (operationId: string) => void,
): Promise<Response> {
  const resolvedDependencies = typeof dependencies === 'function'
    ? { resolveTenant: dependencies }
    : dependencies;
  const operation = matchImplementedOperation(request.method, route);
  if (!operation) return apiError(404, 'resource_not_found', 'The requested resource was not found.');
  if (!tenancyConfiguration().multisite && route[0] === 'admin' && route[1] === 'network') {
    return apiError(404, 'resource_not_found', 'Network administration is unavailable in single-site mode.');
  }
  onOperation?.(operation.contract.operationId);

  const resolved = await resolveRequestTenant(request, resolvedDependencies.resolveTenant ?? defaultTenantResolver);
  if (resolved instanceof Response) return resolved;
  if (!validCookieRequestOrigin(request, resolved.tenant)) {
    return apiError(403, 'request_origin_invalid', 'The request could not be verified.');
  }
  if (operation.contract.operationId === 'getApiInfo') return jsonResponse(tenantInformation(resolved.tenant));
  if (resolved.tenant.address_type === 'redirect') {
    const destination = new URL(resolved.tenant.url);
    const source = new URL(request.url);
    destination.pathname = source.pathname;
    destination.search = source.search;
    return new Response(null, { status: 307, headers: { Location: destination.href, 'Cache-Control': 'no-store' } });
  }
  if ((PLUGIN_RECORD_OPERATIONS as readonly string[]).includes(operation.contract.operationId)) {
    const runtime = await publicRuntime();
    return routePluginRecordOperation(operation.contract.operationId as PluginRecordOperationId, request, resolved.tenant,
      operation.pathParameters, { authentication: resolvedDependencies.authentication ?? runtime.authentication,
        applications: runtime.pluginApplications });
  }
  if (operation.contract.operationId === 'getPluginUiAsset') {
    const runtime = await publicRuntime();
    return routePluginUiAsset(request, resolved.tenant, operation.pathParameters,
      { authentication: resolvedDependencies.authentication ?? runtime.authentication, uiAssets: runtime.pluginUiAssets });
  }
  if (isPluginApplicationOperation(operation.contract.operationId)) {
    const runtime = await publicRuntime();
    return routePluginApplicationOperation(operation.contract.operationId, request, resolved.tenant,
      operation.pathParameters, { authentication: resolvedDependencies.authentication ?? runtime.authentication,
        applications: runtime.pluginApplications, removal: runtime.pluginApplicationRemoval });
  }
  if (operation.contract.operationId === 'getActiveThemeAssets') {
    const themeKey = resolved.tenant.theme_key ?? builtInThemeRegistry().defaultTheme().key;
    const active = await (resolvedDependencies.themeAssets ?? defaultThemeAssetService()).get(themeKey);
    if (!active) return apiError(404, 'theme_assets_unavailable', 'The active Theme does not provide declarative assets.');
    const headers = new Headers({
      'Cache-Control': 'public, max-age=60, stale-while-revalidate=300',
      ETag: active.etag,
    });
    if (request.headers.get('if-none-match') === active.etag) return new Response(null, { status: 304, headers });
    const response = jsonResponse(active.snapshot, 200, headers);
    response.headers.set('Cache-Control', headers.get('Cache-Control')!);
    return response;
  }
  if (isMarketplaceOperation(operation.contract.operationId)) {
    const defaultRuntime = await publicRuntime();
    const authentication = resolvedDependencies.authentication ?? defaultRuntime.authentication;
    return routeMarketplaceOperation(
      operation.contract.operationId,
      request,
      resolved.tenant,
      operation.pathParameters,
      { ...defaultRuntime, authentication },
    );
  }
  if (isPublicOperation(operation.contract.operationId)) {
    const defaultRuntime = resolvedDependencies.public && resolvedDependencies.authentication
      ? undefined
      : await publicRuntime();
    const runtime = resolvedDependencies.public ?? defaultRuntime!;
    const authentication = resolvedDependencies.authentication ?? defaultRuntime!.authentication;
    return routePublicOperation(operation.contract.operationId, request, resolved.tenant, {
      ...runtime,
      authentication,
    }, operation.pathParameters);
  }
  if (isManagedChannelConnectionOperation(operation.contract.operationId)) {
    const defaultRuntime = await publicRuntime();
    const authentication = resolvedDependencies.authentication ?? defaultRuntime.authentication;
    return routeManagedChannelConnectionOperation(
      operation.contract.operationId,
      request,
      resolved.tenant,
      operation.pathParameters,
      { ...defaultRuntime, authentication },
    );
  }
  if (isTaskManagementOperation(operation.contract.operationId)) {
    const defaultRuntime = await publicRuntime();
    const authentication = resolvedDependencies.authentication ?? defaultRuntime.authentication;
    return routeTaskManagementOperation(
      operation.contract.operationId,
      request,
      resolved.tenant,
      operation.pathParameters,
      { authentication },
    );
  }
  if (isAdminOperation(operation.contract.operationId)) {
    const defaultRuntime = await publicRuntime();
    const authentication = resolvedDependencies.authentication ?? defaultRuntime.authentication;
    return routeAdminOperation(
      operation.contract.operationId,
      request,
      resolved.tenant,
      operation.pathParameters,
      { ...defaultRuntime, authentication },
    );
  }
  const authentication = resolvedDependencies.authentication ?? (await publicRuntime()).authentication;
  return routeAuthenticationOperation(
    operation.contract.operationId,
    request,
    resolved.tenant,
    resolved.secure,
    authentication,
  );
}

function isTaskManagementOperation(operationId: string): operationId is TaskManagementOperation {
  return ['listAdminTasks', 'getAdminQueueHealth', 'getAdminPlatformHealth', 'shutdownAdminTaskWorker', 'getAdminTask', 'retryAdminTask', 'replayAdminTask'].includes(operationId);
}

function isPluginApplicationOperation(operationId: string): operationId is PluginApplicationOperationId {
  return ["listPluginApplications","getPluginApplication","getPluginApplicationSettings","replacePluginApplicationSettings","mutatePluginApplicationSetting","invokePluginApplicationOperation","enqueuePluginTask","removePluginApplication"].includes(operationId);
}

function validCookieRequestOrigin(request: Request, tenant: TenantContext): boolean {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase())) return true;
  if (/^Bearer\s+\S+/iu.test(request.headers.get('authorization')?.trim() ?? '')) return true;
  if (!requestCookie(request, SESSION_COOKIE)) return true;
  return request.headers.get('origin') === tenant.origin;
}

function isManagedChannelConnectionOperation(operationId: string): boolean {
  return operationId.endsWith('ManagedChannelConnection');
}

export function isMarketplaceOperation(operationId: string): boolean {
  return [
    'searchPluginMarketplace',
    'installPluginMarketplaceRelease',
    'updatePluginUpdatePolicy',
    'searchThemeMarketplace',
    'installThemeMarketplaceRelease',
    'updateThemeUpdatePolicy',
    'searchLanguageMarketplace',
    'installLanguageMarketplaceRelease',
    'updateLanguageUpdatePolicy',
  ].includes(operationId);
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
    || operationId.startsWith('uploadAdmin')
    || operationId.startsWith('duplicateAdmin')
    || operationId.startsWith('updateAdmin')
    || operationId.startsWith('deleteAdmin')
    || operationId.startsWith('editAdmin')
    || operationId.startsWith('moderateAdmin')
    || operationId.startsWith('setAdmin')
    || operationId.startsWith('regeneratePlatform')
    || operationId.startsWith('assignPlatform')
    || operationId.startsWith('regenerateNetwork')
    || operationId.startsWith('assignNetwork')
    || operationId.startsWith('endNetwork')
    || operationId.startsWith('assignSite');
}

function isPublicOperation(operationId: string): operationId is
  'listMembers'
  | 'getMemberProfile'
  | 'getMyProfileFields'
  | 'updateMyProfileFields'
  | 'exportMyProfileData'
  | 'eraseMyProfileData'
  | 'listMyConnections'
  | 'requestMemberConnection'
  | 'updateMemberConnection'
  | 'removeMemberConnection'
  | 'listAccessibleNetworks'
  | 'listFieldGroups'
  | 'listPosts'
  | 'listPostComments'
  | 'submitPostComment'
  | 'listPostCommentUpdates'
  | 'editOwnComment'
  | 'setCommentReaction'
  | 'setCommentSubscription'
  | 'listBlockTypes'
  | 'getPublicPostBlocks'
  | 'listActiveLanguages'
  | 'getLanguageCatalog'
  | 'getSitePresentation'
  | 'listNotifications'
  | 'uploadFormAttachment'
  | 'getFormAttachment'
  | 'discardFormAttachment'
  | 'getFormAttachmentContent'
  | 'getPublishedForm'
  | 'submitForm'
  | 'saveFormDraft'
  | 'getFormDraft'
  | 'getFormReceipt'
  | 'updateNotificationState'
  | 'markAllNotificationsRead' {
  return [
    'listMembers',
    'getMemberProfile',
    'getMyProfileFields',
    'updateMyProfileFields',
    'exportMyProfileData',
    'eraseMyProfileData',
    'listMyConnections',
    'requestMemberConnection',
    'updateMemberConnection',
    'removeMemberConnection',
    'listAccessibleNetworks',
    'listFieldGroups',
    'listPosts',
    'listPostComments',
    'submitPostComment',
    'listPostCommentUpdates',
    'editOwnComment',
    'setCommentReaction',
    'setCommentSubscription',
    'listBlockTypes',
    'getPublicPostBlocks',
    'listActiveLanguages',
    'getLanguageCatalog',
    'getSitePresentation',
    'listNotifications',
    'uploadFormAttachment',
    'getFormAttachment',
    'discardFormAttachment',
    'getFormAttachmentContent',
    'getPublishedForm',
    'submitForm',
    'saveFormDraft',
    'getFormDraft',
    'getFormReceipt',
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
  const scheme = trustedRequestScheme(
    request.headers.get('x-forwarded-proto'),
    requestURL,
  );
  if (!scheme) return unknownSiteResponse();
  try {
    return {
      tenant: await resolveTenant(`${scheme}//${host}`, request.headers.get('x-platform-site-path') ?? '/'),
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

function trustedRequestScheme(forwarded: string | null, requestURL: URL): 'http:' | 'https:' | undefined {
  // The API is called internally by the web server using a loopback URL. A
  // browser-facing request must never be able to choose the tenant scheme by
  // supplying X-Forwarded-Proto; only a configured trusted proxy host may do so.
  const trustedHosts = new Set(
    (process.env.TRUSTED_PROXY_HOSTS ?? 'localhost,127.0.0.1,[::1]')
      .split(',')
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean),
  );
  const hostTrusted = trustedHosts.has(requestURL.hostname.toLowerCase());
  if (hostTrusted && forwarded !== null) {
    const values = forwarded.split(',').map((value) => value.trim().toLowerCase());
    if (values.length !== 1) return undefined;
    const candidate = values[0];
    if (candidate === 'http' || candidate === 'https') return `${candidate}:`;
    return undefined;
  }
  if (requestURL.protocol === 'http:' || requestURL.protocol === 'https:') return requestURL.protocol;
  return undefined;
}

function unknownSiteResponse(): Response {
  return apiError(421, 'unknown_site_url', 'This Site URL is invalid or inactive.');
}
