import { authenticatedAdminContext, AuthenticationRequiredError } from '../core/auth/principal.ts';
import type { AuthenticationServiceContract } from '../core/auth/service.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import type { PluginApplicationService } from '../core/plugins/application-service.ts';
import { PluginApplicationConflictError, PluginApplicationUnavailableError, PluginApplicationForbiddenError } from '../core/plugins/application-settings.ts';
import { PluginRecordCapacityError, pluginRecordInput } from '../core/plugins/application-persistence.ts';
import { IsolatedPluginError } from '../core/plugins/supervisor.ts';
import { validPluginCommandIdentity, validExtensionVersion, validPluginActivationGeneration, PLUGIN_PERSISTENCE_LIMITS } from '@platform/extensions';
import { assertNoQuery, readKnownQuery, readIntegerQuery, InvalidQueryError } from './query.ts';
import { apiError, jsonResponse } from './response.ts';
import { readPluginBody } from './plugin-request-body.ts';

export const PLUGIN_RECORD_OPERATIONS = Object.freeze(['getPluginRecordDescriptor', 'listPluginRecords', 'getPluginRecord', 'createPluginRecord',
  'replacePluginRecord', 'deletePluginRecord', 'translatePluginRecord', 'resetPluginRecordTranslation'] as const);
export type PluginRecordOperationId = typeof PLUGIN_RECORD_OPERATIONS[number];
export async function routePluginRecordOperation(operation: PluginRecordOperationId, request: Request, tenant: TenantContext,
  parameters: Readonly<Record<string, string>>, services: Readonly<{
    authentication: Pick<AuthenticationServiceContract, 'session'>;
    applications: Pick<PluginApplicationService, 'record' | 'recordDescriptor'>;
  }>): Promise<Response> {
  try {
    const context = await authenticatedAdminContext(request, tenant, services.authentication);
    request.signal.throwIfAborted();
    if (operation === 'getPluginRecordDescriptor') {
      assertNoQuery(request);
      const response = jsonResponse(await services.applications.recordDescriptor(context, parameters.pluginKey ?? '', parameters.tableKey ?? '', request.signal));
      response.headers.set('Cache-Control', 'private, no-store'); return response;
    }
    const version = request.headers.get('x-plugin-version');
    if (!version || !validExtensionVersion(version)) throw new TypeError('The Plugin version is invalid.');
    const generation = request.headers.get('x-plugin-activation-generation');
    if (!validPluginActivationGeneration(generation)) throw new TypeError('The Plugin activation generation is invalid.');
    const key = parameters.pluginKey ?? '';
    const tableKey = parameters.tableKey ?? '';
    const id = parameters.recordId ?? '';
    const run = (service: Parameters<PluginApplicationService['record']>[4], input: unknown, command?: string) => {
      pluginRecordInput(service, input, command);
      return services.applications.record(context, key, version, generation, service, input, command, request.signal);
    };
    let result: unknown;
    switch (operation) {
      case 'listPluginRecords': {
        const query = readKnownQuery(request, ['locale', 'fields', 'after_id', 'limit']);
        const fields = query.get('fields');
        if (fields !== null && fields.length > PLUGIN_PERSISTENCE_LIMITS.columns * (PLUGIN_PERSISTENCE_LIMITS.nameLength + 1)) throw new InvalidQueryError();
        result = await run('plugin.records.list', { tableKey,
          ...(query.has('locale') ? { locale: query.get('locale') } : {}),
          ...(fields === null ? {} : { fields: fields === '' ? [] : fields.split(',') }),
          ...(query.has('after_id') ? { afterId: query.get('after_id') } : {}),
          limit: readIntegerQuery(query, 'limit', 20, 1, PLUGIN_PERSISTENCE_LIMITS.pageSize) });
        break;
      }
      case 'getPluginRecord': {
        const query = readKnownQuery(request, ['locale']);
        result = await run('plugin.records.get', { tableKey, id, ...(query.has('locale') ? { locale: query.get('locale') } : {}) });
        break;
      }
      case 'createPluginRecord': {
        assertNoQuery(request);
        const body = await readPluginBody(request, ['idempotency_key', 'values']);
        if (!validPluginCommandIdentity(body.idempotency_key)) throw new TypeError('The command identity is invalid.');
        result = await run('plugin.records.create', { tableKey, values: body.values }, body.idempotency_key);
        break;
      }
      case 'replacePluginRecord': {
        assertNoQuery(request);
        const body = await readPluginBody(request, ['revision', 'values']);
        result = await run('plugin.records.replace', { tableKey, id, ...body });
        break;
      }
      case 'deletePluginRecord': {
        const query = readKnownQuery(request, ['revision']);
        result = await run('plugin.records.delete', { tableKey, id, revision: query.get('revision') });
        break;
      }
      case 'translatePluginRecord': {
        assertNoQuery(request);
        const body = await readPluginBody(request, ['revision', 'value']);
        result = await run('plugin.records.translate', { tableKey, id, locale: parameters.locale ?? '', fieldKey: parameters.fieldKey ?? '', ...body });
        break;
      }
      case 'resetPluginRecordTranslation': {
        const query = readKnownQuery(request, ['revision']);
        result = await run('plugin.records.reset', { tableKey, id, locale: parameters.locale ?? '', fieldKey: parameters.fieldKey ?? '', revision: query.get('revision') });
        break;
      }
    }
    const response = jsonResponse(result);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  } catch (error) {
    const response = error instanceof AuthenticationRequiredError ? apiError(401, 'authentication_required', 'Sign in to continue.')
      : error instanceof PluginApplicationForbiddenError ? apiError(403, 'plugin_record_forbidden', 'You cannot access this record.')
      : error instanceof PluginApplicationUnavailableError ? apiError(404, 'plugin_record_not_found', 'This record is unavailable.')
      : error instanceof PluginApplicationConflictError ? apiError(409, 'plugin_record_conflict', 'The record changed. Refresh and try again.')
      : error instanceof TypeError || error instanceof SyntaxError || error instanceof InvalidQueryError ? apiError(400, 'plugin_record_invalid', 'Check the supplied values.')
      : error instanceof PluginRecordCapacityError || error instanceof IsolatedPluginError ? apiError(503, 'plugin_record_unavailable', 'The record is temporarily unavailable.')
      : undefined;
    if (!response) throw error;
    response.headers.set('Cache-Control', 'private, no-store');
    if (error instanceof PluginRecordCapacityError) response.headers.set('Retry-After', '60');
    return response;
  }
}
