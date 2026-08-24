import { authenticatedPrincipal, AuthenticationRequiredError } from '../core/auth/principal.ts';
import type { AuthenticationServiceContract } from '../core/auth/service.ts';
import {
  MarketplaceClientInputError,
  MarketplaceClientIntegrityError,
  MarketplaceInstallationConflictError,
  MarketplaceClientService,
  MarketplaceClientUnavailableError,
} from '../core/package-marketplace/index.ts';
import { configuredPlatformURL } from '../core/platform/readiness.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import { InvalidRequestError, readStrictJSONObject } from './input.ts';
import { MAXIMUM_OFFSET, readKnownQuery } from './query.ts';
import { apiError, jsonResponse } from './response.ts';

type MarketplaceClientRuntime = {
  authentication: Pick<AuthenticationServiceContract, 'session'>;
  marketplace: MarketplaceClientService;
};

export async function routeMarketplaceOperation(
  operationId: string,
  request: Request,
  tenant: TenantContext,
  pathParameters: Readonly<Record<string, string>>,
  runtime: MarketplaceClientRuntime,
): Promise<Response> {
  try {
    if (tenant.url !== configuredPlatformURL()) return apiError(404, 'resource_not_found', 'The requested resource was not found.');
    const principal = await authenticatedPrincipal(request, tenant, runtime.authentication);
    if (!principal.platform_admin) return apiError(403, 'capability_required', 'You do not have access to this package action.');
    if (operationId === 'searchPackageMarketplace') {
      return jsonResponse(await runtime.marketplace.search(searchQuery(request)));
    }
    if (operationId === 'installPackageMarketplaceRelease') {
      const input = await readStrictJSONObject(request, ['release_id'], ['release_id']) as { release_id: string };
      return jsonResponse(await runtime.marketplace.install(principal.id, pathParameters.slug ?? '', input.release_id));
    }
    return apiError(404, 'resource_not_found', 'The requested resource was not found.');
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) return apiError(401, 'authentication_required', 'Sign in to continue.');
    if (error instanceof MarketplaceClientInputError || error instanceof InvalidRequestError) {
      return apiError(400, 'invalid_marketplace_request', 'Check the package details and try again.');
    }
    if (error instanceof MarketplaceInstallationConflictError) {
      return apiError(409, 'marketplace_installation_changed', 'The installed package changed. Refresh and try again.');
    }
    if (error instanceof MarketplaceClientIntegrityError) {
      return apiError(409, 'marketplace_release_invalid', 'The selected release could not be verified.');
    }
    if (error instanceof MarketplaceClientUnavailableError) {
      return apiError(503, 'marketplace_unavailable', 'The Marketplace is temporarily unavailable.');
    }
    console.error(`Marketplace client operation ${operationId} failed.`, error);
    return apiError(503, 'marketplace_unavailable', 'The Marketplace is temporarily unavailable.');
  }
}

function searchQuery(request: Request) {
  const query = readKnownQuery(request, ['type', 'search', 'limit', 'offset']);
  const type = query.get('type');
  if (type !== null && type !== 'module' && type !== 'theme') throw new MarketplaceClientInputError();
  return {
    ...(type ? { type: type as 'module' | 'theme' } : {}),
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
