import assert from 'node:assert/strict';
import test from 'node:test';
import { routePluginRecordOperation, type PluginRecordOperationId } from './plugin-record-routes.ts';
import { PluginApplicationConflictError, PluginApplicationUnavailableError, PluginApplicationForbiddenError } from '../core/plugins/application-settings.ts';
import { PluginRecordCapacityError } from '../core/plugins/application-persistence.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';

const tenant = { network_id: '1', site_id: '2', url: 'http://platform.localhost:3000' } as TenantContext;
const id = '12345678-1234-4123-8123-123456789abc';
const parameters = { pluginKey: 'text-analysis', tableKey: 'analyses', recordId: id, locale: 'bn', fieldKey: 'note' };
const base = 'http://platform.localhost:3000/api/v1/extensions/text-analysis/records/analyses';
const snapshot = { id, revision: '1', primary_locale: 'en', locale: 'en', values: { note: 'Saved' }, translation_state: { note: 'primary' } };
function fixture(options: { authenticated?: boolean; error?: Error } = {}) {
  const calls: unknown[] = [];
  const services: Parameters<typeof routePluginRecordOperation>[4] = {
    authentication: { session: async () => ({ authenticated: options.authenticated !== false,
      user: { id: '3', email: 'member@example.test', display_name: 'Member', network_member: true, platform_admin: true } }) },
    applications: { recordDescriptor: async (context, key, tableKey, signal) => {
      assert.equal(context.actor.userId, '3'); assert.ok(signal instanceof AbortSignal);
      calls.push({ key, tableKey });
      if (options.error) throw options.error;
      return { plugin_key: key, table_key: tableKey, version: '1.0.0', activation_generation: '9' };
    }, record: async (context, key, version, generation, service, input, command, signal) => {
      assert.equal(version, '1.0.0');
      assert.equal(generation, '9');
      calls.push({ key, service, input, command });
      assert.equal(context.actor.userId, '3'); assert.equal(context.tenant.site_id, '2');
      assert.ok(signal instanceof AbortSignal);
      if (options.error) throw options.error;
      return service === 'plugin.records.list' ? { items: [snapshot], next_after_id: null }
        : service === 'plugin.records.delete' ? { deleted: true } : snapshot;
    } },
  };
  return { calls, services };
}
function request(method = 'GET', query = '', body?: unknown) {
  return new Request(`${base}${query}`, { method, headers: { 'x-plugin-version': '1.0.0', 'x-plugin-activation-generation': '9', ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}

test('record routes preserve canonical CRUD, command identity, translation/reset and private caching', async () => {
  const cases: readonly [PluginRecordOperationId, Request, string, unknown, string?][] = [
    ['listPluginRecords', request('GET', `?locale=bn&fields=note&after_id=${id}&limit=2`), 'plugin.records.list', { tableKey: 'analyses', locale: 'bn', fields: ['note'], afterId: id, limit: 2 }],
    ['getPluginRecord', request('GET', '?locale=bn'), 'plugin.records.get', { tableKey: 'analyses', id, locale: 'bn' }],
    ['createPluginRecord', request('POST', '', { idempotency_key: id, values: { note: 'Saved' } }), 'plugin.records.create', { tableKey: 'analyses', values: { note: 'Saved' } }, id],
    ['replacePluginRecord', request('PUT', '', { revision: '1', values: { note: 'Changed' } }), 'plugin.records.replace', { tableKey: 'analyses', id, revision: '1', values: { note: 'Changed' } }],
    ['deletePluginRecord', request('DELETE', '?revision=1'), 'plugin.records.delete', { tableKey: 'analyses', id, revision: '1' }],
    ['translatePluginRecord', request('PUT', '', { revision: '1', value: 'Translated' }), 'plugin.records.translate', { tableKey: 'analyses', id, locale: 'bn', fieldKey: 'note', revision: '1', value: 'Translated' }],
    ['resetPluginRecordTranslation', request('DELETE', '?revision=1'), 'plugin.records.reset', { tableKey: 'analyses', id, locale: 'bn', fieldKey: 'note', revision: '1' }],
  ];
  for (const [operation, req, service, input, command] of cases) {
    const { calls, services } = fixture();
    const result = await routePluginRecordOperation(operation, req, tenant, parameters, services);
    assert.equal(result.status, 200); assert.equal(result.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(calls, [{ key: 'text-analysis', service, input, command }]);
  }
});

test('record discovery requires authentication and owning permission but no version, generation or management input', async () => {
  const { calls, services } = fixture();
  const response = await routePluginRecordOperation('getPluginRecordDescriptor', new Request(base), tenant, parameters, services);
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await response.json(), { plugin_key: 'text-analysis', table_key: 'analyses', version: '1.0.0', activation_generation: '9' });
  assert.deepEqual(calls, [{ key: 'text-analysis', tableKey: 'analyses' }]);
  const invalid = fixture();
  assert.equal((await routePluginRecordOperation('getPluginRecordDescriptor', request('GET', '?site_id=4'), tenant, parameters, invalid.services)).status, 400);
  assert.equal(invalid.calls.length, 0);
  for (const [options, status] of [[{ authenticated: false }, 401], [{ error: new PluginApplicationForbiddenError() }, 403],
    [{ error: new PluginApplicationUnavailableError() }, 404]] as const) {
    const { services } = fixture(options);
    assert.equal((await routePluginRecordOperation('getPluginRecordDescriptor', new Request(base), tenant, parameters, services)).status, status);
  }
});

test('authentication precedes malformed input; duplicate queries and authority injection never reach a record effect', async () => {
  const unauthenticated = fixture({ authenticated: false });
  assert.equal((await routePluginRecordOperation('createPluginRecord', request('POST', '', null), tenant, parameters, unauthenticated.services)).status, 401);
  assert.equal(unauthenticated.calls.length, 0);
  const cases: readonly [PluginRecordOperationId, Request][] = [
    ['listPluginRecords', request('GET', '?limit=101')], ['listPluginRecords', request('GET', '?limit=2&limit=3')],
    ['listPluginRecords', request('GET', '?network_id=4')], ['listPluginRecords', request('GET', '?fields=note,note')],
    ['getPluginRecord', request('GET', '?locale=en%0A')], ['deletePluginRecord', request('DELETE')],
    ['createPluginRecord', request('POST', '', { idempotency_key: id, values: {}, user_id: '4' })],
    ['createPluginRecord', request('POST', '', { idempotency_key: 'bad', values: {} })],
    ['replacePluginRecord', request('PUT', '', { revision: '1', values: {}, network_id: '4' })],
  ];
  for (const [operation, req] of cases) {
    const { calls, services } = fixture();
    assert.equal((await routePluginRecordOperation(operation, req, tenant, parameters, services)).status, 400);
    assert.equal(calls.length, 0);
  }
});

test('every record operation requires a valid activation header before reaching the effect', async () => {
  const operations: readonly PluginRecordOperationId[] = ['listPluginRecords', 'getPluginRecord', 'createPluginRecord',
    'replacePluginRecord', 'deletePluginRecord', 'translatePluginRecord', 'resetPluginRecordTranslation'];
  for (const operation of operations) for (const generation of [undefined, '', '0', '01', '-1', '1e3', '9223372036854775808', 'a'.repeat(64)]) {
    const headers = new Headers({ 'x-plugin-version': '1.0.0' });
    if (generation !== undefined) headers.set('x-plugin-activation-generation', generation);
    const { services, calls } = fixture();
    const response = await routePluginRecordOperation(operation, new Request(base, { headers }), tenant, parameters, services);
    assert.equal(response.status, 400); assert.equal(calls.length, 0);
  }
});

test('permission, stale generation/revision, missing owner and full storage errors reveal no private diagnostics', async () => {
  for (const [error, status] of [[new PluginApplicationForbiddenError('private'), 403],
    [new PluginApplicationUnavailableError('private'), 404], [new PluginApplicationConflictError('private'), 409],
    [new PluginRecordCapacityError('private'), 503]] as const) {
    const { services } = fixture({ error });
    const response = await routePluginRecordOperation('getPluginRecord', request(), tenant, parameters, services);
    assert.equal(response.status, status); assert.equal((await response.text()).includes('private'), false);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  }
});
