import assert from 'node:assert/strict';
import test from 'node:test';
import { routePluginApplicationOperation, type PluginApplicationRouteServices } from './plugin-application-routes.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import { PluginApplicationConflictError, PluginApplicationUnavailableError, PluginApplicationForbiddenError, PluginSettingCapacityError } from '../core/plugins/application-settings.ts';
import { IsolatedPluginError } from '../core/plugins/supervisor.ts';
import { TaskQueueFullError } from '../core/tasks/repository.ts';
import { createPluginOperationCommandKey } from '@platform/api-client/plugin-operation-command';
import { PLUGIN_REQUEST_MAX_BYTES } from './plugin-request-body.ts';

const tenant = { network_id: '1', site_id: '2', url: 'http://platform.localhost:3000' } as TenantContext;
const principal = { id: '3', platform_admin: true, network_role: 'network_admin' };
const commandIdentity = createPluginOperationCommandKey(1_800_000_000_000);
const pinned = { version: '1.0.0', activation_generation: '1' };
function services(options: { authenticated?: boolean; error?: Error } = {}): PluginApplicationRouteServices {
  const result = async () => { if (options.error) throw options.error; return { revision: 'a'.repeat(64), values: { word_limit: 1000 },
    locale: null, primary_locale: null, fields: { word_limit: { source: 'default' as const, primary_locale: null, translation_state: 'none' as const } } }; };
  return {
    authentication: { session: async () => ({ authenticated: options.authenticated !== false, user: principal }) } as unknown as PluginApplicationRouteServices['authentication'],
    applications: { list: async () => ({ items: [] }), descriptor: async () => { throw new PluginApplicationUnavailableError(); },
      settings: result, replaceSettings: result, mutateSetting: result,
      enqueueTask: async () => { throw new PluginApplicationUnavailableError(); },
      invoke: async (_context, _key, _operation, command, signal) => {
        if (options.error) throw options.error;
        assert.equal(command.revision, 'a'.repeat(64)); assert.deepEqual(command.input, { text: 'hello' });
        assert.equal(command.version, pinned.version); assert.equal(command.activation_generation, pinned.activation_generation);
        assert.equal(command.idempotency_key, commandIdentity); assert.ok(signal instanceof AbortSignal);
        return { ...pinned, output: { words: 1 } };
      },
    },
    removal: { request: async (context, key) => {
      assert.equal(context.actor.platformAdmin, true);
      return { plugin_key: key, status: 'removing', task_id: '4' };
    } },
  };
}
function request(body: unknown) {
  return new Request('http://platform.localhost:3000/api/v1/extensions/text-analysis/operations/text-analysis.analyze', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
}

test('generic routes preserve authenticated invocation, revision and no-store semantics', async () => {
  const response = await routePluginApplicationOperation('invokePluginApplicationOperation',
    request({ ...pinned, revision: 'a'.repeat(64), input: { text: 'hello' }, idempotency_key: commandIdentity }), tenant,
    { pluginKey: 'text-analysis', operationKey: 'text-analysis.analyze' }, services());
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { ...pinned, output: { words: 1 } });
  const removal = await routePluginApplicationOperation('removePluginApplication',
    new Request('http://platform.localhost:3000/api/v1/extensions/text-analysis', { method: 'DELETE' }), tenant, { pluginKey: 'text-analysis' }, services());
  assert.equal(removal.status, 202);
  assert.deepEqual(await removal.json(), { plugin_key: 'text-analysis', status: 'removing', task_id: '4' });
});

test('Settings routes preserve bounded primary text and pass the request lifetime to the store', async () => {
  const original = services();
  const controller = new AbortController();
  const values = { word_limit: 2, heading: 'বাংলা 😀' };
  const metadata = { locale: null, primary_locale: 'en', fields: {
    word_limit: { source: 'default' as const, primary_locale: null, translation_state: 'none' as const },
    heading: { source: 'site' as const, primary_locale: 'en', translation_state: 'primary' as const },
  } };
  const fixture: PluginApplicationRouteServices = { ...original, applications: { ...original.applications,
    settings: async (_context, key, signal) => { assert.equal(key, 'text-analysis'); assert.ok(signal instanceof AbortSignal);
      return { revision: 'a'.repeat(64), values, ...metadata }; },
    replaceSettings: async (_context, key, revision, supplied, signal) => {
      assert.equal(key, 'text-analysis'); assert.equal(revision, 'a'.repeat(64)); assert.deepEqual(supplied, values);
      assert.ok(signal instanceof AbortSignal); return { revision: 'b'.repeat(64), values, ...metadata };
    },
  } };
  const url = 'http://platform.localhost:3000/api/v1/extensions/text-analysis/settings';
  const response = await routePluginApplicationOperation('replacePluginApplicationSettings', new Request(url,
    { method: 'PUT', signal: controller.signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ revision: 'a'.repeat(64), values }) }),
    tenant, { pluginKey: 'text-analysis' }, fixture);
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { revision: 'b'.repeat(64), values, ...metadata });
  const read = await routePluginApplicationOperation('getPluginApplicationSettings', new Request(url, { signal: controller.signal }),
    tenant, { pluginKey: 'text-analysis' }, fixture);
  assert.equal(read.status, 200); assert.deepEqual(await read.json(), { revision: 'a'.repeat(64), values, ...metadata });
});

test('localized Settings reads admit only one canonical selector after authentication', async () => {
  const original = services();
  const url = 'http://platform.localhost:3000/api/v1/extensions/text-analysis/settings';
  const seen: Array<string | undefined> = [];
  const fixture: PluginApplicationRouteServices = { ...original, applications: { ...original.applications,
    settings: async (context, key, signal, locale) => {
      assert.equal(context.actor.userId, '3'); assert.equal(key, 'text-analysis'); assert.ok(signal instanceof AbortSignal);
      seen.push(locale);
      if (locale === 'fr') throw new PluginApplicationUnavailableError('inactive language');
      return { revision: 'a'.repeat(64), values: { heading: '' }, locale: locale ?? null, primary_locale: 'en',
        fields: { heading: { source: 'network', primary_locale: 'en', translation_state: locale === 'bn' ? 'saved' : 'primary' } } };
    },
  } };
  for (const [query, expected] of [['', undefined], ['?locale=bn', 'bn'], ['?locale=en-US', 'en-US']] as const) {
    const response = await routePluginApplicationOperation('getPluginApplicationSettings', new Request(url + query), tenant, { pluginKey: 'text-analysis' }, fixture);
    assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
    const snapshot = await response.json(); assert.equal(snapshot.locale, expected ?? null); assert.equal(snapshot.values.heading, '');
  }
  assert.deepEqual(seen, [undefined, 'bn', 'en-US']);
  for (const query of ['?locale=', '?locale=EN', '?locale=en-us', '?locale=bn&locale=en', '?locale=bn&site_id=9',
    '?locale=bn%0A', '?locale=%27%3BDROP', '?language=bn']) {
    assert.equal((await routePluginApplicationOperation('getPluginApplicationSettings', new Request(url + query), tenant,
      { pluginKey: 'text-analysis' }, fixture)).status, 400);
  }
  assert.equal(seen.length, 3);
  const inactive = await routePluginApplicationOperation('getPluginApplicationSettings', new Request(url + '?locale=fr'), tenant,
    { pluginKey: 'text-analysis' }, fixture);
  assert.equal(inactive.status, 404); assert.equal((await inactive.text()).includes('inactive language'), false);
  assert.equal((await routePluginApplicationOperation('getPluginApplicationSettings', new Request(url + '?locale=bn&locale=en'), tenant,
    {}, services({ authenticated: false }))).status, 401);
  assert.equal((await routePluginApplicationOperation('replacePluginApplicationSettings', new Request(url + '?locale=bn',
    { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ revision: 'a'.repeat(64), values: {} }) }),
    tenant, { pluginKey: 'text-analysis' }, fixture)).status, 400);
  const controller = new AbortController(); controller.abort(new Error('read cancelled'));
  await assert.rejects(routePluginApplicationOperation('getPluginApplicationSettings', new Request(url + '?locale=bn', { signal: controller.signal }),
    tenant, { pluginKey: 'text-analysis' }, fixture), /read cancelled/u);
  assert.equal(seen.length, 4);
});

test('field commands preserve explicit locale/action/value and reject extra or incomplete bodies', async () => {
  const original = services(); let calls = 0;
  const url = 'http://platform.localhost:3000/api/v1/extensions/text-analysis/settings/heading';
  const command = { revision: 'a'.repeat(64), locale: 'bn', action: 'override', value: '' };
  const fixture: PluginApplicationRouteServices = { ...original, applications: { ...original.applications,
    mutateSetting: async (context, owner, field, input, signal) => {
      assert.equal(context.actor.userId, '3'); assert.equal(owner, 'text-analysis'); assert.equal(field, 'heading');
      assert.deepEqual(input, command); assert.ok(signal instanceof AbortSignal); calls += 1;
      return { revision: 'b'.repeat(64), values: { heading: '' }, locale: 'bn', primary_locale: 'en',
        fields: { heading: { source: 'site', primary_locale: 'en', translation_state: 'saved' } } };
    },
  } };
  const send = (body: unknown, query = '') => routePluginApplicationOperation('mutatePluginApplicationSetting', new Request(url + query,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), tenant,
    { pluginKey: 'text-analysis', fieldKey: 'heading' }, fixture);
  const saved = await send(command); assert.equal(saved.status, 200); assert.equal(saved.headers.get('cache-control'), 'no-store');
  assert.equal((await saved.json()).fields.heading.translation_state, 'saved');
  for (const body of [{ revision: command.revision }, { ...command, site_id: '9' }, { ...command, fields: {} }]) assert.equal((await send(body)).status, 400);
  assert.equal((await send(command, '?locale=bn')).status, 400); assert.equal(calls, 1);
  const full = services({ error: new PluginSettingCapacityError('private storage detail') });
  const response = await routePluginApplicationOperation('mutatePluginApplicationSetting', new Request(url,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(command) }), tenant,
    { pluginKey: 'text-analysis', fieldKey: 'heading' }, full);
  assert.equal(response.status, 503); assert.equal((await response.text()).includes('private storage detail'), false);
});

test('authentication precedes parsing and bounds unknown, missing, oversize and malformed request fields', async () => {
  const unauthenticated = await routePluginApplicationOperation('invokePluginApplicationOperation', request({ invalid: true }), tenant, {}, services({ authenticated: false }));
  assert.equal(unauthenticated.status, 401);
  for (const body of [{ revision: 'a'.repeat(64) }, { revision: 'a'.repeat(64), input: {}, extra: true }, null,
    { ...pinned, revision: 'a'.repeat(64), idempotency_key: commandIdentity, input: { text: 'x'.repeat(PLUGIN_REQUEST_MAX_BYTES) } }]) {
    const response = await routePluginApplicationOperation('invokePluginApplicationOperation', request(body), tenant, {}, services());
    assert.equal(response.status, 400);
  }
  const malformed = new Request('http://platform.localhost:3000/api/v1/extensions', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{' });
  assert.equal((await routePluginApplicationOperation('replacePluginApplicationSettings', malformed, tenant, {}, services())).status, 400);
});

test('generic errors distinguish permission, disabled/missing and stale settings without diagnostics leakage', async () => {
  for (const [error, expected] of [[new PluginApplicationForbiddenError('private'), 403], [new PluginApplicationUnavailableError('private'), 404], [new PluginApplicationConflictError('private'), 409]] as const) {
    const response = await routePluginApplicationOperation('getPluginApplicationSettings', new Request('http://platform.localhost:3000/api/v1/extensions/text-analysis/settings'), tenant, { pluginKey: 'text-analysis' }, services({ error }));
    assert.equal(response.status, expected);
    assert.equal((await response.text()).includes('private'), false);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
});

test('body cancellation releases an incomplete stream without invoking the Plugin', async () => {
  const controller = new AbortController();
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({ cancel() { cancelled = true; } });
  const stalled = new Request('http://platform.localhost:3000/api/v1/extensions/text-analysis/operations/text-analysis.analyze', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: controller.signal, duplex: 'half',
  } as RequestInit);
  const pending = routePluginApplicationOperation('invokePluginApplicationOperation', stalled, tenant, {}, services());
  setImmediate(() => controller.abort(new Error('cancelled')));
  await assert.rejects(pending, /cancelled/u);
  assert.equal(cancelled, true);
});

test('required command UUID rejects malformed and caller-identity fields before dispatch', async () => {
  const configured = services(); let invoked = 0;
  configured.applications.invoke = async () => { invoked += 1; return { ...pinned, output: {} }; };
  for (const idempotency_key of [undefined, null, 1, '', commandIdentity.toUpperCase(),
    '00000000-0000-0000-0000-000000000000', '12345678-1234-9123-8123-123456789abc',
    '12345678-1234-4123-8123-123456789abc', '12345678-1234-8123-8123-123456789abc', commandIdentity + '\n',
    '12345678-1234-4123-7123-123456789abc', ' ' + commandIdentity]) {
    const response = await routePluginApplicationOperation('invokePluginApplicationOperation',
      request({ ...pinned, revision: 'a'.repeat(64), input: { text: 'hello' }, idempotency_key }), tenant,
      { pluginKey: 'text-analysis', operationKey: 'text-analysis.analyze' }, configured);
    assert.equal(response.status, 400); assert.equal(response.headers.get('cache-control'), 'no-store');
  }
  for (const extra of [{ user_id: '99' }, { network_id: '99' }, { taskWorker: true }, { actor: { platformAdmin: true } }]) {
    const response = await routePluginApplicationOperation('invokePluginApplicationOperation',
      request({ ...pinned, revision: 'a'.repeat(64), input: { text: 'hello' }, idempotency_key: commandIdentity, ...extra }), tenant, {}, configured);
    assert.equal(response.status, 400);
  }
  assert.equal(invoked, 0);
});

test('duplicate, concurrent and unavailable retries carry exactly the supplied command identity and trusted context', async () => {
  const configured = services(); const observed: string[] = [];
  let fail = true;
  configured.applications.invoke = async (context, _owner, _operation, command, signal) => {
    assert.equal(context.actor.userId, '3'); assert.equal(context.tenant.site_id, '2');
    assert.ok(signal instanceof AbortSignal); observed.push(command.idempotency_key);
    if (fail) throw new IsolatedPluginError('worker.overloaded');
    return { ...pinned, output: { words: 1 } };
  };
  const invoke = () => routePluginApplicationOperation('invokePluginApplicationOperation',
    request({ ...pinned, revision: 'a'.repeat(64), input: { text: 'hello' }, idempotency_key: commandIdentity }), tenant,
    { pluginKey: 'text-analysis', operationKey: 'text-analysis.analyze' }, configured);
  assert.equal((await invoke()).status, 503);
  fail = false;
  const responses = await Promise.all([invoke(), invoke()]);
  assert.deepEqual(responses.map(response => response.status), [200, 200]);
  assert.deepEqual(observed, [commandIdentity, commandIdentity, commandIdentity]);
  configured.applications.invoke = async () => { throw new TaskQueueFullError(); };
  assert.equal((await invoke()).status, 503);
  configured.applications.invoke = async () => { throw new PluginApplicationConflictError(); };
  assert.equal((await invoke()).status, 409);
});


test('operation commands require valid pinned release metadata and forward temporal syntax to the owning service', async () => {
  const configured = services(); const observed: unknown[] = [];
  configured.applications.invoke = async (_context, _owner, _operation, command) => {
    observed.push(command); return { ...pinned, output: {} };
  };
  const body = { ...pinned, revision: 'a'.repeat(64), input: { text: 'hello' }, idempotency_key: commandIdentity };
  for (const version of [undefined, null, '', '01.0.0', '1.0', '1.0.0+build', '1.0.0' + 'a'.repeat(50)]) {
    assert.equal((await routePluginApplicationOperation('invokePluginApplicationOperation', request({ ...body, version }), tenant, {}, configured)).status, 400);
  }
  for (const activation_generation of [undefined, null, 1, '', '0', '01', '-1', '9223372036854775808', '1\n']) {
    assert.equal((await routePluginApplicationOperation('invokePluginApplicationOperation', request({ ...body, activation_generation }), tenant, {}, configured)).status, 400);
  }
  assert.equal(observed.length, 0);
  for (const idempotency_key of [createPluginOperationCommandKey(0), createPluginOperationCommandKey(2 ** 48 - 1)]) {
    const command = { ...body, idempotency_key };
    assert.equal((await routePluginApplicationOperation('invokePluginApplicationOperation', request(command), tenant, {}, configured)).status, 200);
    assert.deepEqual(observed.at(-1), command);
  }
});

test('Task admission keeps the generic UUID contract after operation UUIDv7 cutover', async () => {
  const configured = services(); let calls = 0;
  const identity = '12345678-1234-4123-8123-123456789abc';
  configured.applications.enqueueTask = async (_context, _owner, _task, version, generation, payload, key) => {
    assert.equal(version, '1.0.0'); assert.equal(generation, '1');
    assert.deepEqual(payload, {}); assert.equal(key, identity); calls += 1;
    return { accepted: true };
  };
  const response = await routePluginApplicationOperation('enqueuePluginTask', new Request(
    'http://platform.localhost:3000/api/v1/extensions/text-analysis/tasks/text-analysis.verify', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Plugin-Version': '1.0.0',
        'X-Plugin-Activation-Generation': '1' }, body: JSON.stringify({ payload: {}, idempotency_key: identity }),
    }), tenant, { pluginKey: 'text-analysis', taskKey: 'text-analysis.verify' }, configured);
  assert.equal(response.status, 202); assert.equal(calls, 1);
});
