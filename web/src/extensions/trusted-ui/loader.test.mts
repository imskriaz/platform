import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import type { PluginApplicationDescriptor } from '@platform/api-client';
import { PLUGIN_UI_MAX_ATTEMPTS, PLUGIN_UI_MAX_GENERATIONS, PLUGIN_UI_MAX_BYTES, PLUGIN_UI_TIMEOUT_MS } from '@platform/extensions';
import { createPluginUiLoader, validateUiDescriptor } from './loader.ts';

const source = new TextEncoder().encode('export const sdkVersion=1;');
const descriptor: NonNullable<PluginApplicationDescriptor['ui']> = { text_domain: 'sample', sdk_version: 1, generation: 'a'.repeat(64), sha256: createHash('sha256').update(source).digest('hex'), bytes: source.length, url: `/api/v1/extensions/sample/ui/${'a'.repeat(64)}/ui.mjs`, screens: ['sample.screen'] };
function fixture() {
  const calls = { fetch: 0, imports: 0, revoked: 0 };
  let response = () => new Response(source, { headers: { 'content-type': 'text/javascript', 'content-length': String(source.length) } });
  const dependencies: Parameters<typeof createPluginUiLoader>[0] = { fetch: async () => { calls.fetch++; return response(); },
    importModule: async () => { calls.imports++; return { sdkVersion: 1 }; },
    createUrl: () => 'blob:test', revokeUrl: () => { calls.revoked++; },
    digest: async (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex'), origin: () => 'https://example.test',
  };
  return { calls, dependencies, response: (next: typeof response) => { response = next; } };
}

test('coalesces immutable generations, validates integrity before import and always releases Blob resources', async () => {
  const f = fixture(); const loader = createPluginUiLoader(f.dependencies);
  const results = await Promise.all([loader.load('sample', descriptor, new AbortController().signal), loader.load('sample', descriptor, new AbortController().signal)]);
  assert.deepEqual(results, [{ sdkVersion: 1 }, { sdkVersion: 1 }]);
  assert.deepEqual(f.calls, { fetch: 1, imports: 1, revoked: 1 });
  await loader.load('sample', descriptor, new AbortController().signal);
  assert.equal(f.calls.fetch, 1);
});

test('malformed identity, size, cross-origin paths, partial and corrupt bytes never execute', async () => {
  for (const ui of [{ ...descriptor, url: 'https://other.test/ui.mjs' }, { ...descriptor, bytes: PLUGIN_UI_MAX_BYTES + 1 }, { ...descriptor, screens: ['other.screen'] }, { ...descriptor, sdk_version: 2 }]) assert.throws(() => validateUiDescriptor('sample', ui as typeof descriptor, 'https://example.test'));
  for (const response of [() => new Response(source.slice(0, -1), { headers: { 'content-type': 'text/javascript' } }), () => new Response('x'.repeat(source.length), { headers: { 'content-type': 'text/javascript' } }), () => new Response(source, { headers: { 'content-type': 'text/html' } }), () => new Response(null, { status: 404 })]) {
    const f = fixture(); f.response(response); const loader = createPluginUiLoader(f.dependencies);
    await assert.rejects(loader.load('sample', descriptor, new AbortController().signal));
    assert.equal(f.calls.imports, 0); assert.equal(f.calls.revoked, 0);
  }
});

test('offline retry and lifetime generation limits are bounded', async () => {
  const f = fixture(); f.dependencies.fetch = async () => { throw new Error('offline'); };
  const loader = createPluginUiLoader(f.dependencies);
  for (let attempt = 0; attempt < PLUGIN_UI_MAX_ATTEMPTS; attempt++) await assert.rejects(loader.load('sample', descriptor, new AbortController().signal), /offline/u);
  await assert.rejects(loader.load('sample', descriptor, new AbortController().signal), /Reload the page/u);
  for (let index = 1; index < PLUGIN_UI_MAX_GENERATIONS; index++) {
    const generation = index.toString(16).padStart(64, '0');
    await assert.rejects(loader.load('sample', { ...descriptor, generation, url: `/api/v1/extensions/sample/ui/${generation}/ui.mjs` }, new AbortController().signal), /offline/u);
  }
  const generation = 'f'.repeat(64);
  await assert.rejects(loader.load('sample', { ...descriptor, generation, url: `/api/v1/extensions/sample/ui/${generation}/ui.mjs` }, new AbortController().signal), /release old/u);
});

test('deadline and last-consumer revocation abort pending transport without executing late modules', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const f = fixture(); let cancelled = 0;
  f.dependencies.fetch = async (input, init) => {
    assert.equal(input, descriptor.url);
    const pending = Promise.withResolvers<Response>();
    init!.signal!.addEventListener('abort', () => { cancelled++; pending.reject(init!.signal!.reason); }, { once: true });
    return pending.promise;
  };
  const loader = createPluginUiLoader(f.dependencies);
  const pending = loader.load('sample', descriptor, new AbortController().signal);
  const rejected = assert.rejects(pending, /deadline/u);
  context.mock.timers.tick(PLUGIN_UI_TIMEOUT_MS);
  await rejected;
  const consumer = new AbortController();
  const revoked = loader.load('sample', descriptor, consumer.signal);
  const revokedRejection = assert.rejects(revoked);
  consumer.abort(); await revokedRejection;
  assert.equal(cancelled, 2); assert.equal(f.calls.imports, 0);
});
