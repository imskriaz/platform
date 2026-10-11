import assert from 'node:assert/strict';
import test from 'node:test';
import { Readable } from 'node:stream';
import { routeApiRequest } from './router.ts';
import { routeAdminOperation, adminTermQuery, type AdminRuntime } from './admin-routes.ts';
import { createTermFixture } from '../testing/admin-terms.mts';
import type { DiagnosticFields, DiagnosticLogger } from '../core/observability/logging.ts';

const body = { taxonomy: 'category', locale: 'en', name: 'Term', slug: 'term' };
function request(method: string, suffix = '', value?: unknown, signal?: AbortSignal) {
  return new Request(`https://fixture.invalid/api/v1/admin/terms${suffix}`, {
    method, signal, headers: { host: 'fixture.invalid', ...(value === undefined ? {} : { 'content-type': 'application/json' }) },
    ...(value === undefined ? {} : { body: JSON.stringify(value) }),
  });
}
function dispatcher(fixture = createTermFixture(), diagnostics?: Pick<DiagnosticLogger, 'record'>) {
  return { fixture, call: (input: Request, route: string[] = ['admin', 'terms']) => routeApiRequest(input, route, {
    resolveTenant: async () => fixture.tenant, admin: fixture.runtime as unknown as AdminRuntime, diagnostics,
  }) };
}

test('the full HTTP Terms family validates, saves, reloads and rejects stale changes', async () => {
  const { fixture, call } = dispatcher();
  const createdResponse = await call(request('POST', '', body));
  assert.equal(createdResponse.status, 201);
  const created = await createdResponse.json();
  assert.match(createdResponse.headers.get('x-request-id')!, /^[0-9a-f-]{36}$/u);
  const duplicate = await call(request('POST', '', body));
  assert.equal(duplicate.status, 409);
  await duplicate.body?.cancel();
  const detail = await call(request('GET', `/${created.id}`), ['admin', 'terms', created.id]);
  assert.deepEqual(await detail.json(), created);
  const list = await call(request('GET', '?taxonomy=category&locale=en'));
  assert.deepEqual((await list.json()).items, [created]);
  const replacement = { name: 'Edited', slug: 'edited', description: '', sort_order: 0, status: 'active', revision: created.revision };
  const updatedResponse = await call(request('PUT', `/${created.id}`, replacement), ['admin', 'terms', created.id]);
  assert.equal(updatedResponse.status, 200);
  const updated = await updatedResponse.json();
  assert.equal(updated.name, replacement.name);
  const reload = await call(request('GET', `/${created.id}`), ['admin', 'terms', created.id]);
  assert.deepEqual(await reload.json(), updated);
  const stale = await call(request('PUT', `/${created.id}`, replacement), ['admin', 'terms', created.id]);
  assert.equal(stale.status, 409);
  await stale.body?.cancel();
  const deleted = await call(request('DELETE', `/${created.id}?revision=${updated.revision}`), ['admin', 'terms', created.id]);
  assert.equal(deleted.status, 204);
  assert.equal(deleted.body, null);
  assert.equal(fixture.size(), 0);
  const missing = await call(request('GET', `/${created.id}`), ['admin', 'terms', created.id]);
  assert.equal(missing.status, 404);
  await missing.body?.cancel();
});

test('maximum Unicode Terms fields round-trip together in raw and escaped JSON while body growth stays bounded', async () => {
  const { fixture, call } = dispatcher();
  const maximum = { ...body, name: '😀'.repeat(160), slug: 't'.repeat(120), description: '😀'.repeat(4000) };
  const createdResponse = await call(request('POST', '', maximum));
  assert.equal(createdResponse.status, 201);
  const created = await createdResponse.json();
  assert.equal(created.name, maximum.name);
  assert.equal(created.description, maximum.description);
  const replacement = { name: maximum.name, slug: maximum.slug, description: maximum.description,
    sort_order: 1000000, status: 'active', revision: created.revision };
  const escaped = JSON.stringify(replacement).replace(/[\u007f-\uffff]/g,
    (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`);
  assert.ok(Buffer.byteLength(escaped) > 48 * 1024);
  const updatedResponse = await call(new Request(`https://fixture.invalid/api/v1/admin/terms/${created.id}`, {
    method: 'PUT', headers: { host: 'fixture.invalid', 'content-type': 'application/json' }, body: escaped,
  }), ['admin', 'terms', created.id]);
  assert.equal(updatedResponse.status, 200);
  const updated = await updatedResponse.json();
  const reloaded = await (await call(request('GET', `/${created.id}`), ['admin', 'terms', created.id])).json();
  assert.deepEqual(reloaded, updated);
  assert.equal(reloaded.name, maximum.name);
  assert.equal(reloaded.description, maximum.description);
  for (const declared of [false, true]) {
    const oversized = await call(new Request('https://fixture.invalid/api/v1/admin/terms', {
      method: 'POST', headers: { host: 'fixture.invalid', 'content-type': 'application/json',
        ...(declared ? { 'content-length': String(64 * 1024) } : {}) }, body: ' '.repeat(64 * 1024),
    }));
    assert.equal(oversized.status, 400);
    await oversized.body?.cancel();
    assert.equal(fixture.size(), 1);
  }
  assert.equal((await call(request('GET', `/${created.id}`), ['admin', 'terms', created.id])).status, 200);
});

test('auth precedes parsing; unsupported inputs, expired sessions and revoked requester cannot mutate', async () => {
  const { fixture, call } = dispatcher();
  fixture.options.authenticated = false;
  const unauthenticated = await call(request('POST', '', { unexpected: true }));
  assert.equal(unauthenticated.status, 401);
  await unauthenticated.body?.cancel();
  fixture.options.authenticated = true;
  for (const input of [request('POST', '', { ...body, unexpected: true }), request('GET', '?taxonomy=category&taxonomy=tag'),
    request('GET', '/9223372036854775808'), request('DELETE', '/1?revision=' + 'a'.repeat(43), {})]) {
    const route = input.url.includes('/terms/') ? ['admin', 'terms', new URL(input.url).pathname.split('/').at(-1)!] : ['admin', 'terms'];
    const response = await call(input, route);
    assert.equal(response.status, 400);
    await response.body?.cancel();
  }
  fixture.options.sessionExpiresAt = new Date(Date.now() - 1000).toISOString();
  const expired = await call(request('POST', '', body));
  assert.equal(expired.status, 401);
  await expired.body?.cancel();
  fixture.options.sessionExpiresAt = undefined;
  fixture.options.requesterActive = false;
  const revoked = await call(request('POST', '', body));
  assert.equal(revoked.status, 403);
  await revoked.body?.cancel();
  assert.equal(fixture.size(), 0);
});

test('storage recovery and concurrent foreign scopes keep effects and correlation isolated', async () => {
  const first = dispatcher();
  const second = dispatcher(createTermFixture({ networkId: '51', siteId: '52', userId: '53' }));
  first.fixture.options.storageFailure = true;
  const failed = await first.call(request('POST', '', body));
  assert.equal(failed.status, 503);
  assert.doesNotMatch(JSON.stringify(await failed.json()), /fixture storage|database|password/u);
  first.fixture.options.storageFailure = false;
  const responses = await Promise.all([first.call(request('POST', '', body)), second.call(request('POST', '', body))]);
  assert.notEqual(responses[0].headers.get('x-request-id'), responses[1].headers.get('x-request-id'));
  const terms = await Promise.all(responses.map((response) => response.json()));
  assert.deepEqual(terms.map((term) => term.network_id), ['41', '51']);
  assert.ok(first.fixture.contexts.every((context) => context.networkId === '41' && context.siteId === '42' && context.userId === '43'));
  assert.ok(second.fixture.contexts.every((context) => context.networkId === '51' && context.siteId === '52' && context.userId === '53'));
});

test('sink failures cannot escape and request completion is recorded only after body settlement', async () => {
  const records: { event: string; fields: DiagnosticFields }[] = [];
  const fixture = createTermFixture();
  const call = (input: Request, record: (level: string, event: string, fields: DiagnosticFields) => void) => routeApiRequest(input, ['admin', 'terms'], {
    resolveTenant: async () => fixture.tenant, admin: fixture.runtime as unknown as AdminRuntime, diagnostics: { record: record as never },
  });
  const response = await call(request('POST', '', body), (_level, event, fields) => { records.push({ event, fields }); });
  assert.equal(records.length, 0);
  await response.json();
  assert.equal(records.length, 1);
  assert.equal(records[0].event, 'request_completed');
  assert.equal(records[0].fields.requestId, response.headers.get('x-request-id'));
  const safe = await call(request('GET', '?taxonomy=category&locale=en'), () => { throw new Error('disk full'); });
  assert.equal(safe.status, 200);
  await safe.json();
  assert.equal(records.length, 1);
});

test('cancelled input refuses effects and query adapters preserve the original abort', async () => {
  const signal = AbortSignal.abort(new DOMException('Cancelled', 'AbortError'));
  const fixture = createTermFixture();
  const response = await routeAdminOperation('createAdminTerm', request('POST', '', body, signal), fixture.tenant, {}, fixture.runtime as unknown as AdminRuntime);
  assert.equal(response.status, 503);
  assert.equal(fixture.size(), 0);
  assert.equal(fixture.contexts.length, 0);
  assert.throws(() => adminTermQuery(request('GET', '?unexpected=1', undefined, signal)), (error) => error === signal.reason);
});

test('a response projection failure exposes no additional service fields', async () => {
  const { fixture, call } = dispatcher();
  const created = await (await call(request('POST', '', body))).json();
  const original = fixture.runtime.adminTerms.get.bind(fixture.runtime.adminTerms);
  fixture.runtime.adminTerms.get = async (...args) => ({ ...await original(...args), private_note: 'protected-value' });
  const response = await call(request('GET', `/${created.id}`), ['admin', 'terms', created.id]);
  assert.equal(response.status, 503);
  assert.doesNotMatch(JSON.stringify(await response.json()), /protected-value|private_note/u);
});

test('a partial binary response records correlated delivery failure rather than completed success', { timeout: 1000 }, async (t) => {
  let started = false;
  const content = new Readable({ read() {
    if (started) return;
    started = true;
    this.push(Buffer.from('partial'));
    queueMicrotask(() => this.destroy(new Error('protected storage failure')));
  } });
  t.after(() => content.destroy());
  const fixture = createTermFixture();
  const records: { event: string; fields: DiagnosticFields }[] = [];
  const response = await routeApiRequest(new Request('https://fixture.invalid/api/v1/assets/1/content', { headers: { host: 'fixture.invalid' } }), ['assets', '1', 'content'], {
    resolveTenant: async () => fixture.tenant,
    admin: { ...fixture.runtime, assets: { streamContent: async () => ({ stream: content, size: 100,
      asset: { file_name: 'fixture.bin', mime_type: 'application/octet-stream', kind: 'file' } }) } } as unknown as AdminRuntime,
    diagnostics: { record: (_level, event, fields = {}) => { records.push({ event, fields }); } },
  });
  assert.equal(response.status, 200);
  await assert.rejects(response.arrayBuffer());
  assert.equal(records.length, 1);
  assert.equal(records[0].event, 'request_failed');
  assert.equal(records[0].fields.requestId, response.headers.get('x-request-id'));
  assert.equal(records[0].fields.status, 200);
  assert.doesNotMatch(JSON.stringify(records), /protected|fixture\.bin/u);
});

test('scoped dispatch releases the original request source when cancellation cleanup never settles', { timeout: 1000 }, async () => {
  const { fixture, call } = dispatcher();
  const controller = new AbortController();
  let cancelled = 0;
  const source = new ReadableStream<Uint8Array>({ cancel() { cancelled++; return new Promise(() => {}); } });
  const input = new Request('https://fixture.invalid/api/v1/admin/terms', { method: 'POST',
    headers: { host: 'fixture.invalid', 'content-type': 'application/json' }, body: source, signal: controller.signal, ...({ duplex: 'half' } as RequestInit) });
  const pending = call(input);
  await new Promise<void>((resolve) => setImmediate(resolve));
  controller.abort(new DOMException('Cancelled', 'AbortError'));
  const response = await pending;
  assert.equal(response.status, 503);
  assert.equal(source.locked, false);
  assert.equal(cancelled, 1);
  assert.equal(fixture.size(), 0);
  await response.body?.cancel();
});
