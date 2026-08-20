import type {
  AuthUser,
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

type AdminOperation =
  | 'getAdminEnvironment' | 'getSiteSettings' | 'updateSiteSettings'
  | 'getSitePermalinkSettings' | 'updateSitePermalinkSettings'
  | 'getNetworkSettings' | 'updateNetworkSettings'
  | 'listAdminPosts' | 'getAdminPostEditorOptions' | 'listAdminPostTypes' | 'listAdminTerms'
  | 'getPlatformDashboard';

export async function routeAdminOperation(
  operationId: string,
  request: Request,
  tenant: TenantContext,
  runtime: PublicRuntime & { authentication: Pick<AuthenticationServiceContract, 'session'> },
): Promise<Response> {
  try {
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
      case 'getPlatformDashboard':
        assertNoQuery(request);
        return jsonResponse(await runtime.dashboard.read(tenant, {
          userId: principal.id,
          platformAdmin: principal.platform_admin,
        }));
      default:
        return apiError(404, 'resource_not_found', 'The requested resource was not found.');
    }
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return apiError(401, 'authentication_required', 'Sign in to continue.');
    if (error instanceof InvalidRequestError || error instanceof InvalidQueryError || error instanceof InvalidSettingsError || error instanceof InvalidAdminContentInputError) {
      return apiError(400, 'invalid_request', 'Check the request and try again.');
    }
    if (error instanceof AdminContentForbiddenError || error instanceof ForbiddenAdminError) {
      return apiError(403, 'capability_required', 'You do not have access to this feature.');
    }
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
): Promise<void> {
  const scope = scopeType === 'site' ? siteScope(tenant) : { scopeType: 'network' as const, networkId: tenant.network_id };
  const allowed = await runtime.authorization.allowed(actor, scope, 'core.settings', action, principalTransactionContext(tenant, principal));
  if (!allowed) throw new ForbiddenAdminError();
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

async function readBody<T>(
  request: Request,
  keys: readonly string[],
): Promise<T> {
  return await readStrictJSONObject(request, keys, []) as T;
}
