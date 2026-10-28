import assert from 'node:assert/strict';
import test from 'node:test';
import { InvalidFieldSourceError } from '@platform/field';
import { routePublicOperation } from './public-routes.ts';
import { routeAdminOperation } from './admin-routes.ts';
import { FormsForbiddenError, FormRevisionConflictError, FormsInactiveError } from '@platform/forms/server/errors';
import type { FormsService } from '@platform/forms/server/service';

const tenant = { network_id: '3', site_id: '31', network_name: 'Network', site_name: 'Site', site_icon_url: null, url: 'https://example.test', origin: 'https://example.test', path_prefix: '/', scope: 'site' as const, status: 'public' as const };
const input = { revision: 'A'.repeat(43), field_key: 'selection', purpose: 'suggestions', search: 'বাংলা', selected: '7', occurrence_path: [], answers: [] };
const result = { revision: input.revision, records: [{ value: '7', label: 'বাংলা' }], choices: [{ value: '7', label: 'বাংলা' }], values: {} };
function runtime(forms: Partial<Pick<FormsService, 'source' | 'previewSource'>>, authenticated = true) {
  return { authentication: { session: async () => authenticated ? { authenticated: true, user: { id: '101', platform_admin: false, network_member: true } } : { authenticated: false } }, forms } as never;
}
function request(body: unknown = input, options: RequestInit = {}, query = '') {
  return new Request(`https://example.test/api/v1/forms/7/field-sources${query}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Form-Draft-Token': 'opaque-owner-token' }, body: JSON.stringify(body), ...options });
}

test('respondent source lookups authenticate before reading input and pass only trusted actor, scope, lifetime and draft identity', async () => {
  const unauthenticated = request(); let calls = 0;
  assert.equal((await routePublicOperation('queryFormFieldSource', unauthenticated, tenant, runtime({ source: async () => { calls++; return result; } }, false), { formId: '7' })).status, 401);
  assert.equal(unauthenticated.bodyUsed, false); assert.equal(calls, 0);
  const operation = request();
  const response = await routePublicOperation('queryFormFieldSource', operation, tenant, runtime({ source: async (scope, actor, id, body, signal, token) => {
    calls++; assert.equal(scope, tenant); assert.equal(id, '7'); assert.equal(actor.userId, '101'); assert.equal(actor.siteAdmin, false);
    assert.equal(signal, operation.signal); assert.equal(token, 'opaque-owner-token'); assert.deepEqual(body, input); return result;
  } }), { formId: '7' });
  assert.equal(calls, 1); assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store'); assert.deepEqual(await response.json(), result);
});

test('source envelopes reject missing, extra, oversized and query-string authority before querying providers', async () => {
  const services = runtime({ source: async () => { throw new Error('must not reach provider'); } });
  for (const body of [{ field_key: 'selection', purpose: 'options' }, { ...input, owner_user_id: 'other' }, { ...input, tenant: { site_id: 'foreign' } }, [], null]) {
    assert.equal((await routePublicOperation('queryFormFieldSource', request(body), tenant, services, { formId: '7' })).status, 400);
  }
  assert.equal((await routePublicOperation('queryFormFieldSource', request(input, {}, '?site_id=foreign'), tenant, services, { formId: '7' })).status, 400);
  const oversized = request({ ...input, search: 'x'.repeat(300_001) });
  assert.equal((await routePublicOperation('queryFormFieldSource', oversized, tenant, services, { formId: '7' })).status, 413);
});

test('preview sources remain authenticated, receive the unsaved schema and cannot accept extra authority', async () => {
  const body = { schema: { context_key: 'form', schema_key: 'example', revision: input.revision, groups: [] }, query: input };
  const operation = request(body); let calls = 0;
  const services = runtime({ previewSource: async (scope, actor, id, candidate, signal) => {
    calls++; assert.equal(scope, tenant); assert.equal(actor.userId, '101'); assert.equal(id, '7'); assert.equal(signal, operation.signal); assert.deepEqual(candidate, body); return result;
  } });
  const response = await routeAdminOperation('queryAdminFormFieldSource', operation, tenant, { formId: '7' }, services);
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store'); assert.deepEqual(await response.json(), result);
  assert.equal((await routeAdminOperation('queryAdminFormFieldSource', request({ ...body, context: 'foreign' }), tenant, { formId: '7' }, services)).status, 400);
  const unsigned = request(body);
  assert.equal((await routeAdminOperation('queryAdminFormFieldSource', unsigned, tenant, { formId: '7' }, runtime({}, false))).status, 401);
  assert.equal(unsigned.bodyUsed, false); assert.equal(calls, 1);
});

test('source denial, revision drift, repair guidance and deadlines preserve typed uncached failures without provider detail', async () => {
  const original = console.error; console.error = () => {};
  try {
    for (const [failure, status] of [[new FormsForbiddenError(), 403], [new FormRevisionConflictError(), 409], [new FormsInactiveError(), 404], [new InvalidFieldSourceError('private provider credential'), 422], [new DOMException('private dependency timeout', 'TimeoutError'), 503]] as const) {
      const services = runtime({ source: async () => { throw failure; }, previewSource: async () => { throw failure; } });
      for (const response of [await routePublicOperation('queryFormFieldSource', request(), tenant, services, { formId: '7' }),
        await routeAdminOperation('queryAdminFormFieldSource', request({ schema: {}, query: input }), tenant, { formId: '7' }, services)]) {
        assert.equal(response.status, status); assert.equal(response.headers.get('cache-control'), 'no-store');
        const text = await response.text(); assert.doesNotMatch(text, /private provider|private dependency/u);
        if (status === 422) assert.match(text, /Review its settings or retry/u);
      }
    }
    const controller = new AbortController(); controller.abort(new DOMException('Cancelled', 'AbortError'));
    const response = await routePublicOperation('queryFormFieldSource', request(input, { signal: controller.signal }), tenant, runtime({ source: async (_scope, _actor, _id, _input, signal) => { signal!.throwIfAborted(); return result; } }), { formId: '7' });
    assert.equal(response.status, 503);
  } finally { console.error = original; }
});
