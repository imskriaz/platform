import { authenticatedAdminContext, AuthenticationRequiredError } from '../core/auth/principal.ts';
import type { AuthenticationServiceContract } from '../core/auth/service.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import type { PluginUiAssetService } from '../core/plugins/application-ui-assets.ts';
import { PluginUiAssetUnavailableError } from '../core/plugins/application-ui-assets.ts';
import { PluginApplicationConflictError, PluginApplicationForbiddenError, PluginApplicationUnavailableError } from '../core/plugins/application-settings.ts';
import { assertNoQuery, InvalidQueryError } from './query.ts';
import { apiError } from './response.ts';

export async function routePluginUiAsset(request: Request, tenant: TenantContext,
  parameters: Readonly<Record<string, string>>, services: {
    authentication: Pick<AuthenticationServiceContract, 'session'>; uiAssets: Pick<PluginUiAssetService, 'get'>;
  }): Promise<Response> {
  try {
    const context = await authenticatedAdminContext(request, tenant, services.authentication);
    assertNoQuery(request);
    return await services.uiAssets.get(context, parameters.pluginKey ?? '', parameters.generation ?? '', request.signal);
  } catch (error) {
    const response = error instanceof AuthenticationRequiredError ? apiError(401, 'authentication_required', 'Sign in to continue.')
      : error instanceof PluginApplicationForbiddenError ? apiError(403, 'plugin_ui_forbidden', 'This Plugin is unavailable.')
      : error instanceof PluginApplicationUnavailableError ? apiError(404, 'plugin_ui_not_found', 'This Plugin is unavailable.')
      : error instanceof PluginApplicationConflictError ? apiError(409, 'plugin_ui_changed', 'The Plugin changed. Refresh and try again.')
      : error instanceof TypeError || error instanceof InvalidQueryError ? apiError(400, 'plugin_ui_invalid', 'The request is invalid.')
      : apiError(503, 'plugin_ui_unavailable', 'The Plugin is temporarily unavailable.');
    response.headers.set('Cache-Control', 'private, no-store');
    if (error instanceof PluginUiAssetUnavailableError) response.headers.set('Retry-After', '1');
    return response;
  }
}
