import type {
  AuthUser,
  AdminPackageListQuery,
  UpdateNetworkSettingsInput,
  UpdateSitePermalinkSettingsInput,
  UpdateSiteSettingsInput,
} from '@alumnicommons/api-client';
import { authenticatedPrincipal, AuthenticationRequiredError, principalTransactionContext } from '../core/auth/principal.ts';
import type { PublicRuntime } from '../core/public-runtime.ts';
import type { AuthenticationServiceContract } from '../core/auth/service.ts';
import { InvalidAdminContentInputError, AdminContentForbiddenError } from '../core/admin-content/index.ts';
import { InvalidSettingsError } from '../core/settings/index.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import { readStrictJSONObject, InvalidRequestError } from './input.ts';
import { assertNoQuery, InvalidQueryError } from './query.ts';
import { readKnownQuery } from './query.ts';
import { apiError, jsonResponse } from './response.ts';
import { adminEnvironment } from '../core/settings/environment.ts';
import { AssetContentUnavailableError, AssetNotFoundError, contentDisposition } from '../core/admin-assets-network/index.ts';
import { AdminPolicyConflictError, AdminPolicyDependencyError, AdminPolicyForbiddenError, AdminPolicyInputError, AdminPolicyNotFoundError, scopeFromSelection } from '../core/admin-roles-packages/index.ts';
import { DatabaseReportForbiddenError } from '../core/admin-platform/database-report.ts';

type AdminOperation =
  | 'getAdminEnvironment' | 'getSiteSettings' | 'updateSiteSettings'
  | 'getSitePermalinkSettings' | 'updateSitePermalinkSettings'
  | 'getNetworkSettings' | 'updateNetworkSettings'
  | 'listAdminPosts' | 'getAdminPostEditorOptions' | 'listAdminPostTypes' | 'listAdminTerms' | 'getAdminPost' | 'getAdminTerm'
  | 'getPlatformDashboard' | 'listAdminAssets' | 'getAssetContent'
  | 'listPlatformNetworks' | 'listPlatformSites' | 'listNetworkSites'
  | 'listAdminRoles' | 'getAdminRole' | 'createAdminRole' | 'updateAdminRole' | 'deleteAdminRole'
  | 'listAdminPackages' | 'getAdminPackage' | 'updateAdminPackageState'
  | 'getPlatformDatabaseReport' | 'listPlatformUsers' | 'listNetworkAdminUsers' | 'listSiteAdminUsers' | 'getNetworkAdminUser' | 'getSiteAdminUser';

export async function routeAdminOperation(
  operationId: string,
  request: Request,
  tenant: TenantContext,
  pathParameters: Readonly<Record<string, string>> = {},
  runtime: PublicRuntime & { authentication: Pick<AuthenticationServiceContract, 'session'> },
): Promise<Response> {
  try {
    if (operationId === 'getAssetContent') {
      assertNoQuery(request);
      return assetResponse(await runtime.assets.content(tenant, pathParameters.assetId ?? ''));
    }
    const principal = await authenticatedPrincipal(request, tenant, runtime.authentication);
    const actor = actorFor(principal, tenant);
    switch (operationId as AdminOperation) {
      case 'getAdminEnvironment':
        assertNoQuery(request);
        return jsonResponse(adminEnvironment({
          tenant,
          user: principal,
          platformUrl: principal.platform_admin ? (process.env.PLATFORM_URL ?? null) : null,
          siteAdmin: await runtime.authorization.allowed(actor, siteScope(tenant), 'core.settings', 'view', principalTransactionContext(tenant, principal)),
        }));
      case 'getSiteSettings':
        await requireCapability(runtime, actor, tenant, 'site', 'view', principal);
        return jsonResponse(await runtime.settings.getSite(settingsTenant(tenant, principal, true)));
      case 'updateSiteSettings':
        await requireCapability(runtime, actor, tenant, 'site', 'manage', principal);
        return jsonResponse(await runtime.settings.updateSite(
          settingsTenant(tenant, principal, true),
          await readBody<UpdateSiteSettingsInput>(request, ['site_title', 'tagline', 'administration_email', 'primary_locale', 'timezone', 'date_format', 'icon_asset_id']),
        ));
      case 'getSitePermalinkSettings':
        await requireCapability(runtime, actor, tenant, 'site', 'view', principal);
        return jsonResponse(await runtime.settings.getPermalinks(settingsTenant(tenant, principal, true)));
      case 'updateSitePermalinkSettings':
        await requireCapability(runtime, actor, tenant, 'site', 'manage', principal);
        return jsonResponse(await runtime.settings.updatePermalinks(
          settingsTenant(tenant, principal, true),
          await readBody<UpdateSitePermalinkSettingsInput>(request, ['structure', 'category_base', 'tag_base', 'revision']),
        ));
      case 'getNetworkSettings':
        await requireCapability(runtime, actor, tenant, 'network', 'view', principal);
        return jsonResponse(await runtime.settings.getNetwork(settingsTenant(tenant, principal)));
      case 'updateNetworkSettings':
        await requireCapability(runtime, actor, tenant, 'network', 'manage', principal);
        return jsonResponse(await runtime.settings.updateNetwork(
          settingsTenant(tenant, principal, true),
          await readBody<UpdateNetworkSettingsInput>(request, ['network_name', 'locale', 'timezone']),
        ));
      case 'listAdminPosts':
        return jsonResponse(await runtime.adminPosts.list(tenant, actor, adminPostQuery(request)));
      case 'getAdminPostEditorOptions':
        return jsonResponse(await runtime.adminPosts.editorOptions(tenant, actor, editorOptionsQuery(request)));
      case 'listAdminPostTypes':
        assertNoQuery(request);
        return jsonResponse(await runtime.adminPosts.listTypes(tenant, actor));
      case 'listAdminTerms':
        return jsonResponse(await runtime.adminTerms.list(tenant, actor, adminTermQuery(request)));
      case 'getAdminPost':
        assertNoQuery(request);
        return jsonResponse(await runtime.adminPosts.get(tenant, actor, pathParameters.postId ?? ''));
      case 'getAdminTerm':
        assertNoQuery(request);
        return jsonResponse(await runtime.adminTerms.get(tenant, actor, pathParameters.termId ?? ''));
      case 'getPlatformDashboard':
        assertNoQuery(request);
        return jsonResponse(await runtime.dashboard.read(tenant, {
          userId: principal.id,
          platformAdmin: principal.platform_admin,
        }));
      case 'getPlatformDatabaseReport':
        assertNoQuery(request);
        return jsonResponse(await runtime.databaseReport.read(tenant, { userId: principal.id, platformAdmin: principal.platform_admin }));
      case 'listPlatformUsers':
        return jsonResponse(await runtime.platformUsers.list(tenant, { userId: principal.id, platformAdmin: principal.platform_admin }, platformUserQuery(request)));
      case 'listNetworkAdminUsers':
        return jsonResponse(await runtime.platformUsers.listNetwork(tenant, networkActor(principal), platformUserQuery(request)));
      case 'listSiteAdminUsers':
        await requireCapability(runtime, actor, tenant, 'site', 'view', principal, 'core.directory');
        return jsonResponse(await runtime.platformUsers.listSite(tenant, { ...networkActor(principal), siteAdmin: true }, platformUserQuery(request)));
      case 'getNetworkAdminUser':
        assertNoQuery(request);
        return jsonResponse(await runtime.platformUsers.getNetwork(tenant, networkActor(principal), pathParameters.userId ?? ''));
      case 'getSiteAdminUser':
        assertNoQuery(request);
        await requireCapability(runtime, actor, tenant, 'site', 'view', principal, 'core.directory');
        return jsonResponse(await runtime.platformUsers.getSite(tenant, { ...networkActor(principal), siteAdmin: true }, pathParameters.userId ?? ''));
      case 'listAdminAssets':
        await requireCapability(runtime, actor, tenant, 'site', 'view', principal, 'core.assets');
        return jsonResponse(await runtime.assets.list(tenant, { ...assetActor(principal), siteAdmin: true }, assetQuery(request)));
      case 'listPlatformNetworks':
        return jsonResponse(await runtime.networkSites.listPlatformNetworks(tenant, networkActor(principal), networkQuery(request)));
      case 'listPlatformSites':
        return jsonResponse(await runtime.networkSites.listPlatformSites(tenant, networkActor(principal), networkQuery(request, true)));
      case 'listNetworkSites':
        return jsonResponse(await runtime.networkSites.listNetworkSites(tenant, networkActor(principal), networkQuery(request)));
      case 'listAdminRoles': {
        const scope = selectedScope(request, tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'view');
        return jsonResponse(await runtime.adminRoles.list(context, scope));
      }
      case 'getAdminRole': {
        const scope = selectedScope(request, tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'view');
        return jsonResponse(await runtime.adminRoles.get(context, scope, pathParameters.roleKey ?? ''));
      }
      case 'createAdminRole': {
        const input = await readBody<import('@alumnicommons/api-client').CreateAdminRoleInput>(request, ['scope_type', 'key', 'name', 'description', 'base_role_key', 'is_default']);
        const scope = scopeFromSelection(requireScopeType(input.scope_type), tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'manage');
        return jsonResponse(await runtime.adminRoles.create(context, scope, input), 201);
      }
      case 'updateAdminRole': {
        const input = await readBody<import('@alumnicommons/api-client').UpdateAdminRoleInput>(request, ['scope_type', 'revision', 'name', 'description', 'base_role_key', 'is_default', 'capabilities']);
        const scope = scopeFromSelection(requireScopeType(input.scope_type), tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'manage');
        return jsonResponse(await runtime.adminRoles.update(context, scope, pathParameters.roleKey ?? '', input));
      }
      case 'deleteAdminRole': {
        const scope = selectedScope(request, tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'manage');
        await runtime.adminRoles.delete(context, scope, pathParameters.roleKey ?? '');
        return new Response(null, { status: 204 });
      }
      case 'listAdminPackages': {
        const scope = selectedScope(request, tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'view');
        return jsonResponse(await runtime.adminPackages.list(context, scope, packageQuery(request)));
      }
      case 'getAdminPackage': {
        const scope = selectedScope(request, tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'view');
        return jsonResponse(await runtime.adminPackages.get(context, scope, pathParameters.packageKey ?? ''));
      }
      case 'updateAdminPackageState': {
        const input = await readBody<import('@alumnicommons/api-client').UpdateAdminPackageStateInput>(request, ['scope', 'desired_state', 'revision']);
        const scope = scopeFromSelection(requireScopeType(input.scope?.scope_type), tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'manage');
        return jsonResponse(await runtime.adminPackages.updateState(context, scope, pathParameters.packageKey ?? '', input));
      }
      default:
        return apiError(404, 'resource_not_found', 'The requested resource was not found.');
    }
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return apiError(401, 'authentication_required', 'Sign in to continue.');
    if (error instanceof InvalidRequestError || error instanceof InvalidQueryError || error instanceof InvalidSettingsError || error instanceof InvalidAdminContentInputError) {
      return apiError(400, 'invalid_request', 'Check the request and try again.');
    }
    if (error instanceof AdminContentForbiddenError || error instanceof ForbiddenAdminError || error instanceof AdminPolicyForbiddenError) {
      return apiError(403, 'capability_required', 'You do not have access to this feature.');
    }
    if (error instanceof AdminPolicyInputError) return apiError(400, 'invalid_request', 'Check the request and try again.');
    if (error instanceof AdminPolicyNotFoundError) return apiError(404, 'not_found', 'The requested item was not found.');
    if (error instanceof AdminPolicyConflictError || error instanceof AdminPolicyDependencyError) return apiError(409, 'conflict', 'The requested change could not be applied.');
    if (error instanceof DatabaseReportForbiddenError) return apiError(403, 'capability_required', 'You do not have access to this feature.');
    if (error instanceof AssetNotFoundError) return apiError(404, 'not_found', 'The requested asset was not found.');
    if (error instanceof AssetContentUnavailableError) return apiError(503, 'asset_unavailable', 'The asset is temporarily unavailable.');
    console.error(`Admin API operation ${operationId} failed.`, error);
    return apiError(503, 'admin_unavailable', 'Administration is temporarily unavailable.');
  }
}

class ForbiddenAdminError extends Error {}

async function requireCapability(
  runtime: PublicRuntime,
  actor: ReturnType<typeof actorFor>,
  tenant: TenantContext,
  scopeType: 'site' | 'network',
  action: 'view' | 'manage',
  principal: AuthUser,
  capabilityKey: 'core.settings' | 'core.assets' | 'core.directory' = 'core.settings',
): Promise<void> {
  const scope = scopeType === 'site' ? siteScope(tenant) : { scopeType: 'network' as const, networkId: tenant.network_id };
  const allowed = await runtime.authorization.allowed(actor, scope, capabilityKey, action, principalTransactionContext(tenant, principal));
  if (!allowed) throw new ForbiddenAdminError();
}

async function policyContext(
  runtime: PublicRuntime,
  actor: ReturnType<typeof actorFor>,
  tenant: TenantContext,
  principal: AuthUser,
  scope: ReturnType<typeof selectedScope>,
  action: 'view' | 'manage',
) {
  const allowed = await runtime.authorization.allowed(actor, scope, 'core.roles', action, principalTransactionContext(tenant, principal));
  if (!allowed) throw new ForbiddenAdminError();
  return { tenant, actor: { ...actor, siteAdmin: scope.scopeType === 'site' }, transactionContext: principalTransactionContext(tenant, principal) };
}

function actorFor(principal: AuthUser, tenant: TenantContext) {
  return {
    userId: principal.id,
    networkId: tenant.network_id,
    platformAdmin: principal.platform_admin,
    networkAdmin: principal.network_role === 'administrator',
    siteAdmin: false,
  };
}

function siteScope(tenant: TenantContext) {
  return { scopeType: 'site' as const, networkId: tenant.network_id, siteId: tenant.site_id };
}

function settingsTenant(tenant: TenantContext, principal: AuthUser, siteAdmin = false) {
  return {
    network_id: tenant.network_id,
    site_id: tenant.site_id,
    platform_admin: principal.platform_admin,
    network_admin: principal.network_role === 'administrator',
    site_admin: siteAdmin,
  };
}

function adminPostQuery(request: Request) {
  const query = readKnownQuery(request, ['post_type', 'status', 'search', 'limit', 'offset']);
  const postType = query.get('post_type');
  if (!postType) throw new InvalidQueryError('post_type is required.');
  const status = query.get('status') ?? undefined;
  if (status !== undefined && !['draft', 'published', 'archived'].includes(status)) throw new InvalidQueryError('status is invalid.');
  return {
    post_type: postType,
    ...(status ? { status: status as 'draft' | 'published' | 'archived' } : {}),
    ...(query.has('search') ? { search: query.get('search') ?? '' } : {}),
    limit: integerQuery(query, 'limit', 50, 1, 50),
    offset: integerQuery(query, 'offset', 0, 0, Number.MAX_SAFE_INTEGER),
  };
}

function editorOptionsQuery(request: Request) {
  const query = readKnownQuery(request, ['post_type', 'locale', 'search', 'exclude_post_id', 'limit']);
  const postType = query.get('post_type');
  if (!postType) throw new InvalidQueryError('post_type is required.');
  return {
    post_type: postType,
    ...(query.has('locale') ? { locale: query.get('locale') ?? '' } : {}),
    ...(query.has('search') ? { search: query.get('search') ?? '' } : {}),
    ...(query.has('exclude_post_id') ? { exclude_post_id: query.get('exclude_post_id') ?? '' } : {}),
    limit: integerQuery(query, 'limit', 20, 1, 50),
  };
}

function adminTermQuery(request: Request) {
  const query = readKnownQuery(request, ['taxonomy', 'status', 'search', 'limit', 'offset']);
  const taxonomy = query.get('taxonomy');
  if (!taxonomy || !['category', 'tag'].includes(taxonomy)) throw new InvalidQueryError('taxonomy is invalid.');
  const status = query.get('status') ?? undefined;
  if (status !== undefined && !['active', 'inactive'].includes(status)) throw new InvalidQueryError('status is invalid.');
  return {
    taxonomy: taxonomy as 'category' | 'tag',
    ...(status ? { status: status as 'active' | 'inactive' } : {}),
    ...(query.has('search') ? { search: query.get('search') ?? '' } : {}),
    limit: integerQuery(query, 'limit', 50, 1, 50),
    offset: integerQuery(query, 'offset', 0, 0, Number.MAX_SAFE_INTEGER),
  };
}

function integerQuery(query: URLSearchParams, name: string, fallback: number, minimum: number, maximum: number): number {
  const raw = query.get(name);
  if (raw === null) return fallback;
  if (!/^(?:0|[1-9][0-9]*)$/u.test(raw)) throw new InvalidQueryError('The request query is invalid.');
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) throw new InvalidQueryError('The request query is invalid.');
  return value;
}

function assetActor(principal: AuthUser) {
  return {
    userId: principal.id,
    platformAdmin: principal.platform_admin,
    networkAdmin: principal.network_role === 'administrator',
    siteAdmin: false,
  };
}

function networkActor(principal: AuthUser) {
  return {
    userId: principal.id,
    platformAdmin: principal.platform_admin,
    networkAdmin: principal.network_role === 'administrator',
  };
}

function assetQuery(request: Request) {
  const query = readKnownQuery(request, ['kind', 'status', 'search', 'limit', 'offset']);
  const kind = query.get('kind') ?? undefined;
  const status = query.get('status') ?? undefined;
  if (kind !== undefined && !['all', 'image', 'file'].includes(kind)) throw new InvalidQueryError('kind is invalid.');
  if (status !== undefined && !['active', 'deleted'].includes(status)) throw new InvalidQueryError('status is invalid.');
  return {
    ...(kind ? { kind: kind as 'all' | 'image' | 'file' } : {}),
    ...(status ? { status: status as 'active' | 'deleted' } : {}),
    ...(query.has('search') ? { search: query.get('search') ?? '' } : {}),
    limit: integerQuery(query, 'limit', 50, 1, 100),
    offset: integerQuery(query, 'offset', 0, 0, Number.MAX_SAFE_INTEGER),
  };
}

function networkQuery(request: Request, allowNetwork = false) {
  const names = allowNetwork ? ['limit', 'offset', 'search', 'network_id'] : ['limit', 'offset', 'search'];
  const query = readKnownQuery(request, names);
  const networkId = query.get('network_id') ?? undefined;
  if (networkId !== undefined && !/^[1-9][0-9]*$/u.test(networkId)) throw new InvalidQueryError('network_id is invalid.');
  return {
    ...(networkId ? { network_id: networkId } : {}),
    ...(query.has('search') ? { search: query.get('search') ?? '' } : {}),
    limit: integerQuery(query, 'limit', 100, 1, 200),
    offset: integerQuery(query, 'offset', 0, 0, Number.MAX_SAFE_INTEGER),
  };
}

function selectedScope(request: Request, tenant: TenantContext) {
  const query = readKnownQuery(request, ['scope_type']);
  const value = query.get('scope_type');
  if (value !== 'platform' && value !== 'network' && value !== 'site') throw new InvalidQueryError('scope_type is required.');
  return scopeFromSelection(value, tenant);
}

function requireScopeType(value: unknown): 'platform' | 'network' | 'site' {
  if (value !== 'platform' && value !== 'network' && value !== 'site') throw new InvalidRequestError('scope_type is required.');
  return value;
}

function packageQuery(request: Request): AdminPackageListQuery {
  const query = readKnownQuery(request, ['scope_type', 'type', 'state', 'availability', 'search', 'limit', 'offset']);
  const type = query.get('type') ?? undefined;
  const state = query.get('state') ?? undefined;
  const availability = query.get('availability') ?? undefined;
  if (type !== undefined && !['module', 'theme', 'language'].includes(type)) throw new InvalidQueryError('type is invalid.');
  if (state !== undefined && !['enabled', 'disabled'].includes(state)) throw new InvalidQueryError('state is invalid.');
  if (availability !== undefined && !['available', 'unavailable'].includes(availability)) throw new InvalidQueryError('availability is invalid.');
  return {
    scope_type: query.get('scope_type') as 'platform' | 'network' | 'site',
    ...(type ? { type: type as 'module' | 'theme' | 'language' } : {}),
    ...(state ? { state: state as 'enabled' | 'disabled' } : {}),
    ...(availability ? { availability: availability as 'available' | 'unavailable' } : {}),
    ...(query.has('search') ? { search: query.get('search') ?? '' } : {}),
    limit: integerQuery(query, 'limit', 50, 1, 100),
    offset: integerQuery(query, 'offset', 0, 0, Number.MAX_SAFE_INTEGER),
  } as AdminPackageListQuery;
}

function platformUserQuery(request: Request) {
  const query = readKnownQuery(request, ['search', 'status', 'limit', 'offset']);
  const status = query.get('status') ?? undefined;
  if (status !== undefined && !['active', 'inactive', 'blocked'].includes(status)) throw new InvalidQueryError('status is invalid.');
  return { ...(query.has('search') ? { search: query.get('search') ?? '' } : {}), ...(status ? { status: status as 'active' | 'inactive' | 'blocked' } : {}), limit: integerQuery(query, 'limit', 100, 1, 200), offset: integerQuery(query, 'offset', 0, 0, Number.MAX_SAFE_INTEGER) };
}

async function assetResponse(value: Awaited<ReturnType<PublicRuntime['assets']['content']>>): Promise<Response> {
  const headers = new Headers({
    'Content-Type': value.asset.mime_type,
    'Content-Disposition': contentDisposition(value.asset),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  return new Response(new Uint8Array(value.body), { status: 200, headers });
}

async function readBody<T>(
  request: Request,
  keys: readonly string[],
): Promise<T> {
  return await readStrictJSONObject(request, keys, []) as T;
}
