import { authenticatedPrincipal, AuthenticationRequiredError } from '../core/auth/principal.ts';
import type { AuthenticationServiceContract } from '../core/auth/service.ts';
import {
  MarketplaceClientInputError,
  MarketplaceClientIntegrityError,
  MarketplaceClientUnavailableError,
  MarketplaceInstallationConflictError,
  MarketplaceInstallBusyError,
  type PluginMarketplaceClientService,
  type ThemeMarketplaceClientService,
  type LanguageMarketplaceClientService,
} from '../core/extension-installation/runtime.ts';
import { configuredPlatformURL } from '../core/platform/readiness.ts';
import { isPlatformSite } from '../core/settings/environment.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import { InvalidRequestError, readStrictJSONObject } from './input.ts';
import { MAXIMUM_OFFSET, readKnownQuery } from './query.ts';
import { apiError, jsonResponse } from './response.ts';

export type MarketplaceClientRuntime = {
  authentication: Pick<AuthenticationServiceContract, 'session'>;
  pluginMarketplace: PluginMarketplaceClientService;
  themeMarketplace: ThemeMarketplaceClientService;
  languageMarketplace: LanguageMarketplaceClientService;
};

export async function routeMarketplaceOperation(
  operationId: string,
  request: Request,
  tenant: TenantContext,
  pathParameters: Readonly<Record<string, string>>,
  runtime: MarketplaceClientRuntime,
): Promise<Response> {
  try {
    if (!isPlatformSite(tenant, configuredPlatformURL())) return apiError(404, 'resource_not_found', 'The requested resource was not found.');
    const principal = await authenticatedPrincipal(request, tenant, runtime.authentication);
    if (!principal.platform_admin) return apiError(403, 'capability_required', 'You do not have access to this extension action.');
    const query = searchQuery(request);
    if (operationId === 'searchPluginMarketplace') return jsonResponse(await runtime.pluginMarketplace.search(principal.id, query));
    if (operationId === 'searchThemeMarketplace') return jsonResponse(await runtime.themeMarketplace.search(principal.id, query));
    if (operationId === 'searchLanguageMarketplace') return jsonResponse(await runtime.languageMarketplace.search(principal.id, query));
    if (operationId.endsWith('UpdatePolicy')) {
      const input = await readStrictJSONObject(request, ['auto_update', 'update_channel', 'revision'], ['auto_update', 'update_channel', 'revision']) as import('@platform/api-client').ExtensionUpdatePolicyInput;
      if (operationId === 'updatePluginUpdatePolicy') return jsonResponse(await runtime.pluginMarketplace.updatePolicy(principal.id, pathParameters.pluginKey ?? '', input));
      if (operationId === 'updateThemeUpdatePolicy') return jsonResponse(await runtime.themeMarketplace.updatePolicy(principal.id, pathParameters.themeKey ?? '', input));
      if (operationId === 'updateLanguageUpdatePolicy') return jsonResponse(await runtime.languageMarketplace.updatePolicy(principal.id, pathParameters.languageKey ?? '', input));
    }
    const input = await readStrictJSONObject(request, ['release_id'], ['release_id']) as { release_id: string };
    const slug = pathParameters.slug ?? '';
    if (operationId === 'installPluginMarketplaceRelease') return jsonResponse(await runtime.pluginMarketplace.install(principal.id, slug, input.release_id));
    if (operationId === 'installThemeMarketplaceRelease') return jsonResponse(await runtime.themeMarketplace.install(principal.id, slug, input.release_id));
    if (operationId === 'installLanguageMarketplaceRelease') return jsonResponse(await runtime.languageMarketplace.install(principal.id, slug, input.release_id));
    return apiError(404, 'resource_not_found', 'The requested resource was not found.');
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return apiError(401, 'authentication_required', 'Sign in to continue.');
    if (error instanceof MarketplaceClientInputError || error instanceof InvalidRequestError) return apiError(400, 'invalid_extension_request', 'Check the extension details and try again.');
    if (error instanceof MarketplaceInstallationConflictError) return apiError(409, 'extension_installation_changed', 'The installed extension changed. Refresh and try again.');
    if (error instanceof MarketplaceClientIntegrityError) return apiError(409, 'extension_release_invalid', 'The selected release could not be verified.');
    if (error instanceof MarketplaceInstallBusyError || error instanceof MarketplaceClientUnavailableError) return apiError(503, 'marketplace_unavailable', 'The Marketplace is temporarily unavailable.');
    console.error('Marketplace operation failed.', { operation: operationId, code: 'marketplace_operation_failed' });
    return apiError(503, 'marketplace_unavailable', 'The Marketplace is temporarily unavailable.');
  }
}

function searchQuery(request: Request) {
  const query = readKnownQuery(request, ['search', 'limit', 'offset']);
  return {
    ...(query.has('search') ? { search: query.get('search') ?? '' } : {}),
    limit: integer(query.get('limit'), 20, 1, 100),
    offset: integer(query.get('offset'), 0, 0, MAXIMUM_OFFSET),
  };
}
function integer(raw: string | null, fallback: number, minimum: number, maximum: number): number {
  if (raw === null) return fallback;
  if (!/^(?:0|[1-9][0-9]*)$/u.test(raw)) throw new MarketplaceClientInputError();
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) throw new MarketplaceClientInputError();
  return value;
}
