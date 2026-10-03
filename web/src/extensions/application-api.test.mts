import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError, queryKeys } from '@platform/api-client';
import { createPluginOperationCommandKey } from '@platform/api-client/plugin-operation-command';
import { QueryClient } from '@tanstack/react-query';
import { applicationKeys, invokePluginApplication, loadPluginApplicationSettings, updatePluginApplicationSettings, mutatePluginApplicationSetting } from './application-api.ts';

test('expired and already-cancelled commands never dispatch', () => {
  const original = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({}); };
  try {
    const input = { version: '1.0.0', activation_generation: '9', revision: 'a'.repeat(64), input: {}, idempotency_key: createPluginOperationCommandKey(Date.now() - 86_400_001) };
    assert.throws(() => invokePluginApplication('sample-tools', 'sample-tools.count', input, new AbortController().signal), /expired/u);
    const controller = new AbortController(); controller.abort(new Error('cancelled'));
    assert.throws(() => invokePluginApplication('sample-tools', 'sample-tools.count', { ...input, idempotency_key: createPluginOperationCommandKey() }, controller.signal), /cancelled/u);
    assert.equal(calls, 0);
  } finally { globalThis.fetch = original; }
});

test('application HTTP consumers preserve owner routes, revisions and canonical lifecycle invalidation', async () => {
  const original = globalThis.fetch;
  const calls: { path: string; init?: RequestInit }[] = [];
  const revision = 'a'.repeat(64);
  const commandKey = createPluginOperationCommandKey();
  globalThis.fetch = async (input, init) => {
    calls.push({ path: String(input), init });
    return Response.json({ revision, values: { 'sample-tools.limit': 10 } });
  };
  try {
    const controller = new AbortController();
    await loadPluginApplicationSettings('sample-tools', controller.signal);
    await updatePluginApplicationSettings('sample-tools', { revision, values: { 'sample-tools.limit': 10 } }, controller.signal);
    await invokePluginApplication('sample-tools', 'sample-tools.count', { version: '1.0.0', activation_generation: '9', idempotency_key: commandKey, revision, input: { 'sample-tools.text': '<script>escaped</script>' } }, controller.signal);
    assert.equal(calls[0]!.path, '/api/v1/extensions/sample-tools/settings');
    assert.equal(calls[1]!.init?.method, 'PUT');
    assert.deepEqual(JSON.parse(String(calls[1]!.init?.body)), { revision, values: { 'sample-tools.limit': 10 } });
    assert.equal(calls[2]!.path, '/api/v1/extensions/sample-tools/operations/sample-tools.count');
    assert.equal(calls[2]!.init?.method, 'POST');
    assert.equal(JSON.parse(String(calls[2]!.init?.body)).revision, revision);
    assert.equal(JSON.parse(String(calls[2]!.init?.body)).idempotency_key, commandKey);
    assert.equal(JSON.parse(String(calls[2]!.init?.body)).activation_generation, '9');
    assert.ok(calls.every((call) => call.init?.signal instanceof AbortSignal));
    assert.deepEqual(applicationKeys.list.slice(0, queryKeys.adminPlugins.length), queryKeys.adminPlugins);
    assert.deepEqual(applicationKeys.settings('sample-tools').slice(0, applicationKeys.descriptor('sample-tools').length), applicationKeys.descriptor('sample-tools'));
  } finally { globalThis.fetch = original; }
});

test('language reads keep independent cache identities and cannot inject another query parameter', async () => {
  const original = globalThis.fetch;
  const paths: string[] = [];
  globalThis.fetch = async (input, init) => {
    paths.push(String(input)); assert.ok(init?.signal instanceof AbortSignal);
    return Response.json({ revision: 'a'.repeat(64), values: {}, locale: 'bn', primary_locale: 'en', fields: {} });
  };
  try {
    const signal = new AbortController().signal;
    await loadPluginApplicationSettings('sample-tools', signal, 'bn');
    await loadPluginApplicationSettings('sample-tools', signal, 'bn&site_id=9');
    assert.equal(paths[0], '/api/v1/extensions/sample-tools/settings?locale=bn');
    const query = new URL(paths[1]!, 'http://platform.localhost').searchParams;
    assert.deepEqual([...query], [['locale', 'bn&site_id=9']]);
    assert.deepEqual(applicationKeys.settings('sample-tools'), [...applicationKeys.descriptor('sample-tools'), 'settings', null]);
    assert.notDeepEqual(applicationKeys.settings('sample-tools'), applicationKeys.settings('sample-tools', 'en'));
    assert.notDeepEqual(applicationKeys.settings('sample-tools', 'en'), applicationKeys.settings('sample-tools', 'bn'));
    const cache = new QueryClient();
    try {
      const primary = { locale: null, revision: 'a'.repeat(64) };
      const bangla = { locale: 'bn', revision: 'b'.repeat(64) };
      cache.setQueryData(applicationKeys.settings('sample-tools'), primary);
      cache.setQueryData(applicationKeys.settings('sample-tools', 'bn'), bangla);
      assert.deepEqual(cache.getQueryData(applicationKeys.settings('sample-tools')), primary);
      assert.deepEqual(cache.getQueryData(applicationKeys.settings('sample-tools', 'bn')), bangla);
      await cache.invalidateQueries({ queryKey: applicationKeys.descriptor('sample-tools') });
      assert.equal(cache.getQueryState(applicationKeys.settings('sample-tools'))?.isInvalidated, true);
      assert.equal(cache.getQueryState(applicationKeys.settings('sample-tools', 'bn'))?.isInvalidated, true);
    } finally { cache.clear(); }
  } finally { globalThis.fetch = original; }
});

test('field overrides and resets use the owning route without copying fallback text', async () => {
  const original = globalThis.fetch; const bodies: unknown[] = [];
  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), '/api/v1/extensions/sample-tools/settings/heading'); assert.equal(init?.method, 'POST');
    assert.ok(init?.signal instanceof AbortSignal); bodies.push(JSON.parse(String(init?.body)));
    return Response.json({ revision: 'b'.repeat(64), values: { heading: '' }, locale: 'bn', primary_locale: 'en', fields: {} });
  };
  try {
    const signal = new AbortController().signal; const revision = 'a'.repeat(64);
    await mutatePluginApplicationSetting('sample-tools', 'heading', { revision, locale: 'bn', action: 'override', value: '' }, signal);
    await mutatePluginApplicationSetting('sample-tools', 'heading', { revision, locale: 'bn', action: 'reset', value: null }, signal);
    assert.deepEqual(bodies, [{ revision, locale: 'bn', action: 'override', value: '' }, { revision, locale: 'bn', action: 'reset', value: null }]);
  } finally { globalThis.fetch = original; }
});

test('revision conflicts and unavailable installed applications remain typed errors for explicit recovery', async () => {
  const original = globalThis.fetch;
  try {
    for (const status of [401, 403, 404, 409, 503]) {
      globalThis.fetch = async () => Response.json({ error: { code: 'unavailable', message: 'Safe message' } }, { status });
      await assert.rejects(loadPluginApplicationSettings('sample-tools', new AbortController().signal), (error: unknown) => error instanceof ApiError && error.status === status);
      await assert.rejects(loadPluginApplicationSettings('sample-tools', new AbortController().signal, 'bn'), (error: unknown) => error instanceof ApiError && error.status === status);
    }
  } finally { globalThis.fetch = original; }
});
