import { authenticatedAdminContext, AuthenticationRequiredError } from '../core/auth/principal.ts';
import type { AuthenticationServiceContract } from '../core/auth/service.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import { PluginApplicationService } from '../core/plugins/application-service.ts';
import { PluginApplicationConflictError, PluginApplicationUnavailableError, PluginApplicationForbiddenError, PluginSettingCapacityError } from '../core/plugins/application-settings.ts';
import { PluginApplicationRemovalService } from '../core/plugins/application-removal.ts';
import { IsolatedPluginError } from '../core/plugins/supervisor.ts';
import { TaskQueueFullError } from '../core/tasks/repository.ts';
import { PluginTaskAuthorizationRevokedError } from '../core/plugins/application-broker.ts';
import { validPluginCommandIdentity, validExtensionVersion, validPluginActivationGeneration } from '@platform/extensions';
import { isPluginOperationCommandKey } from '@platform/api-client/plugin-operation-command';
import type { InvokePluginApplicationInput, MutatePluginApplicationSettingInput } from '@platform/api-client';
import { assertNoQuery, InvalidQueryError, readKnownQuery } from './query.ts';
import { apiError, jsonResponse } from './response.ts';
import { readPluginBody as readBody } from './plugin-request-body.ts';

export type PluginApplicationOperationId = 'listPluginApplications' | 'getPluginApplication' | 'getPluginApplicationSettings'
  | 'replacePluginApplicationSettings' | 'mutatePluginApplicationSetting' | 'invokePluginApplicationOperation' | 'enqueuePluginTask' | 'removePluginApplication';
export type PluginApplicationRouteServices = Readonly<{
  authentication: Pick<AuthenticationServiceContract, 'session'>;
  applications: Pick<PluginApplicationService, 'list' | 'descriptor' | 'settings' | 'replaceSettings' | 'mutateSetting' | 'invoke' | 'enqueueTask'>;
  removal: Pick<PluginApplicationRemovalService, 'request'>;
}>;

export async function routePluginApplicationOperation(operationId: PluginApplicationOperationId, request: Request,
  tenant: TenantContext, parameters: Readonly<Record<string, string>>, services: PluginApplicationRouteServices): Promise<Response> {
  try {
    const context = await authenticatedAdminContext(request, tenant, services.authentication);
    request.signal.throwIfAborted();
    let locale: string | undefined;
    if (operationId === 'getPluginApplicationSettings') {
      locale = readKnownQuery(request, ['locale']).get('locale') ?? undefined;
      if (locale !== undefined && !/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(locale)) throw new InvalidQueryError('The request query is invalid.');
    } else assertNoQuery(request);
    const key = parameters.pluginKey ?? '';
    let response: Response;
    switch (operationId) {
      case 'listPluginApplications': response = jsonResponse(await services.applications.list(context)); break;
      case 'getPluginApplication': response = jsonResponse(await services.applications.descriptor(context, key)); break;
      case 'getPluginApplicationSettings': response = jsonResponse(await services.applications.settings(context, key, request.signal, locale)); break;
      case 'replacePluginApplicationSettings': {
        const body = await readBody(request, ['revision', 'values']);
        response = jsonResponse(await services.applications.replaceSettings(context, key, body.revision as string, body.values, request.signal));
        break;
      }
      case 'mutatePluginApplicationSetting': {
        const body = await readBody(request, ['revision', 'locale', 'action', 'value']);
        response = jsonResponse(await services.applications.mutateSetting(context, key, parameters.fieldKey ?? '',
          body as MutatePluginApplicationSettingInput, request.signal));
        break;
      }
      case 'invokePluginApplicationOperation': {
        const body = await readBody(request, ['version', 'activation_generation', 'revision', 'input', 'idempotency_key']);
        if (!isPluginOperationCommandKey(body.idempotency_key) || !validExtensionVersion(body.version)
          || !validPluginActivationGeneration(body.activation_generation)) throw new TypeError('The Plugin command identity is invalid.');
        response = jsonResponse(await services.applications.invoke(context, key, parameters.operationKey ?? '',
          body as InvokePluginApplicationInput, request.signal));
        break;
      }
      case 'enqueuePluginTask': {
        const body = await readBody(request, ['payload', 'idempotency_key'], ['delay_ms']);
        if (!validPluginCommandIdentity(body.idempotency_key)) throw new TypeError('The Task command identity is invalid.');
        const version = request.headers.get('x-plugin-version') ?? '';
        const generation = request.headers.get('x-plugin-activation-generation') ?? '';
        response = jsonResponse(await services.applications.enqueueTask(context, key, parameters.taskKey ?? '', version,
          generation, body.payload, body.idempotency_key, body.delay_ms as number | undefined, request.signal), 202);
        break;
      }
      case 'removePluginApplication': response = jsonResponse(await services.removal.request(context, key), 202); break;
    }
    response.headers.set('Cache-Control', 'no-store');
    return response;
  } catch (error) {
    let response: Response;
    if (error instanceof AuthenticationRequiredError) response = apiError(401, 'authentication_required', 'Sign in to continue.');
    else if (error instanceof PluginApplicationForbiddenError || error instanceof PluginTaskAuthorizationRevokedError) response = apiError(403, 'plugin_application_forbidden', 'You cannot use this Plugin.');
    else if (error instanceof PluginApplicationUnavailableError) response = apiError(404, 'plugin_application_not_found', 'This Plugin is unavailable.');
    else if (error instanceof PluginApplicationConflictError) response = apiError(409, 'plugin_application_conflict', 'The Plugin changed. Refresh and try again.');
    else if (error instanceof TypeError || error instanceof InvalidQueryError || error instanceof SyntaxError) response = apiError(400, 'plugin_application_invalid', 'Check the supplied values.');
    else if (error instanceof IsolatedPluginError || error instanceof TaskQueueFullError || error instanceof PluginSettingCapacityError) response = apiError(503, 'plugin_application_unavailable', 'The Plugin is temporarily unavailable.');
    else throw error;
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }
}
