import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiClient, ApiError } from './transport.ts';

const term = { id: '1', network_id: '2', inherited: false, translation_group_id: '1', taxonomy: 'category', locale: 'en', name: 'Example', slug: 'example', sort_order: 0, status: 'active', post_count: 0, created_at: '2026-10-11T00:00:00Z', updated_at: '2026-10-11T00:00:00Z', revision: 'a'.repeat(43) };

test('shared session and admin reads reject incomplete identities before caller or cache publication', async () => {
  const user = { id: '31', email: 'member@example.test', display_name: 'Member', platform_admin: false, network_member: true };
  const environment = { user, network_id: '7', network_name: 'Network', site_id: '11', site_name: 'Site', site_url: 'https://example.test',
    site_icon_url: null, platform_url: null, platform_admin: false, network_admin: false, site_admin: true, platform_site: false, multisite: true };
  for (const [path, valid, invalid] of [
    ['/api/v1/auth/session', { authenticated: true, user }, [{}, { authenticated: 'true' }, { authenticated: true }, { authenticated: true, user: { id: '31' } }]],
    ['/api/v1/admin/environment', environment, [{}, { site_admin: true }, { ...environment, user: {} }, { ...environment, site_admin: 'true' }]],
  ] as const) {
    for (const payload of invalid) {
      const client = new ApiClient({ baseUrl: 'https://example.test', transport: async () => Response.json(payload) });
      await assert.rejects(() => client.request(path), (error: unknown) => error instanceof ApiError && error.code === 'invalid_response');
    }
    const client = new ApiClient({ baseUrl: 'https://example.test', transport: async () => Response.json(valid) });
    assert.deepEqual(await client.request(path), valid);
  }
  const anonymous = new ApiClient({ baseUrl: 'https://example.test', transport: async () => Response.json({ authenticated: false }) });
  assert.deepEqual(await anonymous.request('/api/v1/auth/session'), { authenticated: false });
});

test('migrated CRUD client rejects malformed request/response before cache or caller publication and never retries writes', async () => {
  let calls = 0;
  const client = new ApiClient({ baseUrl: 'https://example.test/api/v1', transport: async () => { calls++; return Response.json(term, { status: 201 }); } });
  await assert.rejects(() => client.request('/admin/terms', { method: 'POST', body: JSON.stringify({ taxonomy: 'tag', locale: 'en', name: 'Example', slug: 'example', network_id: '2' }) }),
    (error: unknown) => error instanceof ApiError && error.code === 'invalid_request');
  assert.equal(calls, 0);
  assert.deepEqual(await client.request('/admin/terms', { method: 'POST', body: JSON.stringify({ taxonomy: 'tag', locale: 'en', name: 'Example', slug: 'example' }) }), term);
  assert.equal(calls, 1);
  for (const response of [Response.json({ ...term, access_token: 'secret' }), Response.json(term, { status: 201 }), Response.json({ error: { code: 'conflict', message: 'Safe', private_query: 'secret' } }, { status: 409 }), Response.json({ error: { code: 'error', message: 'Safe' } }, { status: 418 }), new Response(JSON.stringify(term), { headers: { 'content-type': 'text/plain' } })]) {
    const unsafe = new ApiClient({ baseUrl: 'https://example.test', transport: async () => response });
    await assert.rejects(() => unsafe.request('/api/v1/admin/terms/1'), (error: unknown) => error instanceof ApiError && error.code === 'invalid_response');
  }
});

test('migrated CRUD errors retain actual conflict/auth/unavailable status and canonical code', async () => {
  for (const [status, code] of [[401, 'authentication_required'], [409, 'conflict'], [503, 'admin_unavailable']] as const) {
    const client = new ApiClient({ baseUrl: 'https://example.test/api/v1', transport: async () => Response.json({ error: { code, message: 'Safe message.' } }, { status }) });
    await assert.rejects(() => client.request('/admin/terms/1', { method: 'DELETE', headers: {}, }),
      (error: unknown) => error instanceof ApiError && error.code === 'invalid_request');
    await assert.rejects(() => client.request(`/admin/terms/1?revision=${'a'.repeat(43)}`, { method: 'DELETE' }),
      (error: unknown) => error instanceof ApiError && error.status === status && error.code === code);
  }
});

test('migrated client keeps offline, cancelled, timeout and reconnect behavior without implicit replay', async () => {
  let calls = 0;
  const offline = new ApiClient({ baseUrl: 'https://example.test/api/v1', transport: async () => { calls++; throw new TypeError('offline'); } });
  await assert.rejects(() => offline.request('/admin/terms/1'), (error: unknown) => error instanceof ApiError && error.code === 'network_unavailable');
  assert.equal(calls, 1);
  const cancelled = new AbortController(); cancelled.abort();
  await assert.rejects(() => offline.request('/admin/terms/1', { signal: cancelled.signal }), (error: unknown) => error instanceof ApiError && error.code === 'request_cancelled');
  assert.equal(calls, 1);
  const reconnected = new ApiClient({ baseUrl: 'https://example.test/api/v1', transport: async () => Response.json(term) });
  assert.deepEqual(await reconnected.request('/admin/terms/1'), term);
  const stalled = new ApiClient({ baseUrl: 'https://example.test/api/v1', requestTimeoutMs: 10, transport: async () => new Response(new ReadableStream<Uint8Array>({}), { headers: { 'content-type': 'application/json' } }) });
  await assert.rejects(() => stalled.request('/admin/terms/1'), (error: unknown) => error instanceof ApiError && error.code === 'request_timeout');
});

test('server dispatch preserves caller context and canonical API error/body parsing', async () => {
  const client = new ApiClient({ baseUrl: 'https://example.test/api/v1', sitePath: () => '/community/admin',
    transport: async (input, init) => {
      const request = new Request(input, init);
      assert.equal(request.url, 'https://example.test/api/v1/example');
      assert.equal(request.headers.get('cookie'), 'platform_session=opaque');
      assert.equal(request.headers.get('x-platform-site-path'), '/community/admin');
      return Response.json({ error: { code: 'conflict', message: 'Refresh and try again.' } }, { status: 409 });
    } });
  await assert.rejects(() => client.request('/example', { headers: { cookie: 'platform_session=opaque' } }),
    (error: unknown) => error instanceof ApiError && error.status === 409 && error.code === 'conflict');
});

test('stalled server response streams acknowledge deadline without waiting for upstream cancellation', { timeout: 2000 }, async () => {
  let cancelled = false;
  const client = new ApiClient({ baseUrl: 'https://example.test/api/v1', requestTimeoutMs: 10,
    transport: async () => new Response(new ReadableStream<Uint8Array>({ cancel() {
      cancelled = true;
      return new Promise<void>(() => {});
    } })) });
  await assert.rejects(() => client.request('/example'),
    (error: unknown) => error instanceof ApiError && error.code === 'request_timeout');
  assert.equal(cancelled, true);
});

test('binary downloads preserve Site/auth headers and enforce declared type and size', async () => {
  const client = new ApiClient({ baseUrl: 'https://example.test', sitePath: () => '/site', accessToken: () => 'token',
    transport: async (input, init) => {
      const request = new Request(input, init);
      assert.equal(request.headers.get('x-platform-site-path'), '/site');
      assert.equal(request.headers.get('authorization'), 'Bearer token');
      return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'application/pdf', 'content-length': '3' } });
    } });
  const result = await client.download('/api/v1/forms/f/attachments/a/content', { maximumBytes: 10, expectedBytes: 3, mimeType: 'application/pdf' });
  assert.deepEqual([...new Uint8Array(await result.arrayBuffer())], [1, 2, 3]);
  await assert.rejects(() => client.download('/x', { maximumBytes: 2, expectedBytes: 3, mimeType: 'application/pdf' }), /metadata is invalid/);
});

test('credential supplier belongs to request deadline and cancellation, including providers that ignore abort', { timeout: 2000 }, async () => {
  let transports = 0;
  let suppliers = 0;
  const transport: typeof fetch = async () => { transports++; return Response.json({ ok: true }); };
  let tokenSignal: AbortSignal | undefined;
  const stalled = new ApiClient({ baseUrl: 'https://example.test', requestTimeoutMs: 10, transport,
    accessToken: (signal) => { suppliers++; tokenSignal = signal; return new Promise<string>(() => {}); } });
  await assert.rejects(() => stalled.request('/example'), (error: unknown) => error instanceof ApiError && error.code === 'request_timeout');
  assert.equal(tokenSignal?.aborted, true);
  assert.equal(transports, 0);
  const initialAbort = new AbortController(); initialAbort.abort();
  await assert.rejects(() => stalled.request('/example', { signal: initialAbort.signal }), (error: unknown) => error instanceof ApiError && error.code === 'request_cancelled');
  assert.equal(suppliers, 1);
  let resolveToken: (token: string) => void = () => {};
  const delayed = new ApiClient({ baseUrl: 'https://example.test', transport,
    accessToken: () => new Promise<string>((resolve) => { resolveToken = resolve; }) });
  const controller = new AbortController();
  const pending = delayed.request('/example', { signal: controller.signal });
  await Promise.resolve();
  controller.abort();
  await assert.rejects(() => pending, (error: unknown) => error instanceof ApiError && error.code === 'request_cancelled');
  resolveToken('late-token');
  await Promise.resolve();
  assert.equal(transports, 0);
  let rejectedSignal: AbortSignal | undefined;
  const rejected = new ApiClient({ baseUrl: 'https://example.test', transport, accessToken: async (signal) => { rejectedSignal = signal; throw new Error('private credential failure'); } });
  await assert.rejects(() => rejected.request('/example'), (error: unknown) => error instanceof ApiError && error.code === 'network_unavailable' && !error.message.includes('private'));
  assert.equal(transports, 0);
  assert.equal(rejectedSignal?.aborted, true);
  let authorization: string | null = null;
  let completedSignal: AbortSignal | undefined;
  const ready = new ApiClient({ baseUrl: 'https://example.test', accessToken: async (signal) => { completedSignal = signal; return 'ready-token'; }, transport: async (_url, options) => { authorization = new Headers(options?.headers).get('Authorization'); return Response.json({ ok: true }); } });
  assert.deepEqual(await ready.request('/example'), { ok: true });
  assert.equal(authorization, 'Bearer ready-token');
  assert.equal(completedSignal?.aborted, true);
});

test('deadline/cancellation bounds custom transport and closes an aborted late response stream', { timeout: 2000 }, async () => {
  const stalled = new ApiClient({ baseUrl: 'https://example.test', requestTimeoutMs: 10, transport: async () => new Promise<Response>(() => {}) });
  await assert.rejects(() => stalled.request('/example'), (error: unknown) => error instanceof ApiError && error.code === 'request_timeout');
  let respond: (response: Response) => void = () => {};
  let responseCancelled = false;
  let dispatchStarted: () => void = () => {};
  const started = new Promise<void>((resolve) => { dispatchStarted = resolve; });
  const delayed = new ApiClient({ baseUrl: 'https://example.test', transport: async () => new Promise<Response>((resolve) => { respond = resolve; dispatchStarted(); }) });
  const controller = new AbortController();
  const pending = delayed.request('/example', { signal: controller.signal });
  await started;
  controller.abort();
  await assert.rejects(() => pending, (error: unknown) => error instanceof ApiError && error.code === 'request_cancelled');
  respond(new Response(new ReadableStream<Uint8Array>({ cancel() { responseCancelled = true; } })));
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(responseCancelled, true);
});

test('successful JSON, CRUD201, bodyless204 and binary reads close providers without aborting HTTP delivery', { timeout: 2000 }, async () => {
  const cases = [
    { path: '/example', response: () => Response.json({ ok: true }), expected: { ok: true } },
    { path: '/api/v1/admin/terms', method: 'POST', body: JSON.stringify({ taxonomy: 'tag', locale: 'en', name: 'Example', slug: 'example' }), response: () => Response.json(term, { status: 201 }), expected: term },
    { path: `/api/v1/admin/terms/1?revision=${'a'.repeat(43)}`, method: 'DELETE', response: () => new Response(null, { status: 204 }), expected: undefined },
    { path: '/download', response: () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'application/pdf' } }), binary: true },
  ];
  const networkSignals: AbortSignal[] = [];
  const caller = new AbortController();
  for (const scenario of cases) {
    let providerSignal: AbortSignal | undefined;
    let networkSignal: AbortSignal | undefined;
    let providerAborts = 0; let networkAborts = 0; let calls = 0;
    const client = new ApiClient({ baseUrl: 'https://example.test', requestTimeoutMs: 15,
      accessToken: (signal) => { providerSignal = signal; signal.addEventListener('abort', () => { providerAborts++; }); return 'token'; },
      transport: async (_url, options) => {
        calls++; networkSignal = options?.signal ?? undefined;
        networkSignal?.addEventListener('abort', () => { networkAborts++; }); return scenario.response();
      } });
    if (scenario.binary) {
      const blob = await client.download(scenario.path, { maximumBytes: 3, expectedBytes: 3, mimeType: 'application/pdf', signal: caller.signal });
      assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], [1, 2, 3]);
    } else {
      assert.deepEqual(await client.request(scenario.path, { method: scenario.method, body: scenario.body, signal: caller.signal }), scenario.expected);
    }
    assert.ok(networkSignal); assert.ok(providerSignal);
    assert.notEqual(providerSignal, networkSignal);
    assert.equal(providerSignal.aborted, true); assert.equal(providerAborts, 1);
    assert.equal(networkSignal.aborted, false); assert.equal(networkAborts, 0); assert.equal(calls, 1);
    networkSignals.push(networkSignal);
  }
  // Settled calls detach the caller and clear deadlines instead of aborting completed delivery.
  caller.abort();
  await new Promise<void>((resolve) => setTimeout(resolve, 30));
  assert.ok(networkSignals.every((signal) => !signal.aborted));
});

test('failed delivery cancels transport; fully delivered API errors preserve it and always close providers without replay', async () => {
  const cases = [
    { response: async () => { throw new TypeError('offline'); }, code: 'network_unavailable' },
    { response: async () => new Response('{malformed'), code: 'invalid_response' },
    { path: '/api/v1/admin/terms/1', method: 'GET', response: async () => Response.json({ ...term, private_secret: 'hidden' }), code: 'invalid_response' },
    { response: async () => new Response(new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new TextEncoder().encode('{')); controller.error(new Error('storage read failed')); } })), code: 'invalid_response' },
    { response: async () => Response.json({ error: { code: 'conflict', message: 'Refresh and try again.' } }, { status: 409 }), code: 'conflict', delivered: true },
    { path: '/api/v1/admin/terms/1', method: 'PUT', body: JSON.stringify({ revision: term.revision, name: term.name, slug: term.slug, description: '', sort_order: 0, status: 'active' }), response: async () => Response.json({ error: { code: 'conflict', message: 'Refresh and try again.' } }, { status: 409 }), code: 'conflict', delivered: true },
    { response: async () => Response.json({ error: { code: 'unavailable', message: 'Try again.' } }, { status: 503 }), code: 'unavailable', binary: true, delivered: true },
    { response: async () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'text/plain' } }), code: 'invalid_response', binary: true },
    { response: async () => new Response(new Uint8Array([1, 2]), { headers: { 'content-type': 'application/pdf' } }), code: 'invalid_response', binary: true },
  ];
  for (const scenario of cases) {
    let providerSignal: AbortSignal | undefined;
    let networkSignal: AbortSignal | undefined;
    let calls = 0;
    const client = new ApiClient({ baseUrl: 'https://example.test', accessToken: (signal) => { providerSignal = signal; return 'token'; },
      transport: async (_url, options) => { calls++; networkSignal = options?.signal ?? undefined; return scenario.response(); } });
    await assert.rejects(() => scenario.binary
      ? client.download('/example', { maximumBytes: 3, expectedBytes: 3, mimeType: 'application/pdf' })
      : client.request(scenario.path ?? '/example', { method: scenario.method ?? 'POST', ...(scenario.method === 'GET' ? {} : { body: scenario.body ?? '{}' }) }),
    (error: unknown) => error instanceof ApiError && error.code === scenario.code);
    assert.equal(networkSignal?.aborted, !scenario.delivered); assert.equal(providerSignal?.aborted, true); assert.equal(calls, 1);
  }
  let providerSignal: AbortSignal | undefined;
  let dispatches = 0;
  const rejectedProvider = new ApiClient({ baseUrl: 'https://example.test',
    accessToken: (signal) => { providerSignal = signal; throw new ApiError(401, 'unauthorized', 'No token.'); },
    transport: async () => { dispatches++; return Response.json({}); } });
  await assert.rejects(() => rejectedProvider.request('/example'), (error: unknown) => error instanceof ApiError && error.status === 401);
  assert.equal(dispatches, 0); assert.equal(providerSignal?.aborted, true);
});

test('provider and transport remain jointly cancelled on timeout/caller abort and isolated across concurrent calls', { timeout: 2000 }, async () => {
  for (const mode of ['timeout', 'caller'] as const) {
    const caller = new AbortController();
    let providerSignal: AbortSignal | undefined; let networkSignal: AbortSignal | undefined;
    let started: () => void = () => {};
    const ready = new Promise<void>((resolve) => { started = resolve; });
    const client = new ApiClient({ baseUrl: 'https://example.test', requestTimeoutMs: mode === 'timeout' ? 10 : 1000,
      accessToken: (signal) => { providerSignal = signal; return 'token'; },
      transport: async (_url, options) => { networkSignal = options?.signal ?? undefined; started(); return new Response(new ReadableStream<Uint8Array>({})); } });
    const pending = client.request('/example', { signal: caller.signal });
    await ready; if (mode === 'caller') caller.abort();
    await assert.rejects(() => pending, (error: unknown) => error instanceof ApiError && error.code === (mode === 'timeout' ? 'request_timeout' : 'request_cancelled'));
    assert.equal(networkSignal?.aborted, true); assert.equal(providerSignal?.aborted, true);
  }
  const providers: AbortSignal[] = [];
  const networkSignals: AbortSignal[] = [];
  const caller = new AbortController();
  let started: () => void = () => {};
  const ready = new Promise<void>((resolve) => { started = resolve; });
  const client = new ApiClient({ baseUrl: 'https://example.test', accessToken: (signal) => { providers.push(signal); return 'token'; },
    transport: async (url, options) => {
      networkSignals.push(options!.signal!);
      if (String(url).endsWith('/pending')) { started(); return new Promise<Response>(() => {}); }
      return Response.json({ ok: true });
    } });
  const pending = client.request('/pending', { signal: caller.signal });
  await ready;
  assert.deepEqual(await client.request('/ready'), { ok: true });
  assert.equal(providers[0]!.aborted, false); assert.equal(providers[1]!.aborted, true);
  assert.equal(networkSignals[0]!.aborted, false); assert.equal(networkSignals[1]!.aborted, false);
  caller.abort();
  await assert.rejects(() => pending, (error: unknown) => error instanceof ApiError && error.code === 'request_cancelled');
  assert.equal(providers[0]!.aborted, true); assert.equal(networkSignals[0]!.aborted, true);
  assert.equal(networkSignals[1]!.aborted, false);
});

// Browser fetch exposes an empty 204 stream even though the native Response constructor does not.
function browserNoContent(body: ReadableStream<Uint8Array>) {
  const response = new Response(null, { status: 204 });
  Object.defineProperty(response, 'body', { value: body });
  return response;
}

test('browser204 streams reach zero-byte EOF before completion; malformed content cancels without replay', async () => {
  const termPath = `/api/v1/admin/terms/1?revision=${term.revision}`;
  for (const path of [termPath, '/api/v1/admin/posts/1', '/example']) {
    let pulls = 0; let networkSignal: AbortSignal | undefined; let providerSignal: AbortSignal | undefined;
    const body = new ReadableStream<Uint8Array>({ pull(controller) { pulls++; controller.close(); } }, { highWaterMark: 0 });
    const client = new ApiClient({ baseUrl: 'https://example.test', accessToken: (signal) => { providerSignal = signal; return 'token'; },
      transport: async (_url, options) => { networkSignal = options?.signal ?? undefined; return browserNoContent(body); } });
    assert.equal(await client.request(path, { method: 'DELETE' }), undefined);
    assert.equal(pulls, 1); assert.equal(body.locked, false);
    assert.equal(networkSignal?.aborted, false); assert.equal(providerSignal?.aborted, true);
  }
  let cancelled = false; let calls = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) { controller.enqueue(new Uint8Array([1])); },
    cancel() { cancelled = true; },
  }, { highWaterMark: 0 });
  const invalid = new ApiClient({ baseUrl: 'https://example.test', transport: async () => { calls++; return browserNoContent(body); } });
  await assert.rejects(() => invalid.request(termPath, { method: 'DELETE' }),
    (error: unknown) => error instanceof ApiError && error.code === 'invalid_response');
  assert.equal(cancelled, true); assert.equal(body.locked, false); assert.equal(calls, 1);
});

test('empty204 stream completion remains bounded by deadline and caller cancellation', { timeout: 2000 }, async () => {
  for (const mode of ['timeout', 'caller'] as const) {
    let started: () => void = () => {};
    const reading = new Promise<void>((resolve) => { started = resolve; });
    let cancelled = false; let calls = 0;
    let networkSignal: AbortSignal | undefined; let providerSignal: AbortSignal | undefined;
    const body = new ReadableStream<Uint8Array>({ pull() { started(); }, cancel() { cancelled = true; } }, { highWaterMark: 0 });
    const caller = new AbortController();
    const client = new ApiClient({ baseUrl: 'https://example.test', requestTimeoutMs: mode === 'timeout' ? 10 : 1000,
      accessToken: (signal) => { providerSignal = signal; return 'token'; },
      transport: async (_url, options) => { calls++; networkSignal = options?.signal ?? undefined; return browserNoContent(body); } });
    const pending = client.request(`/api/v1/admin/terms/1?revision=${term.revision}`, { method: 'DELETE', signal: caller.signal });
    await reading; if (mode === 'caller') caller.abort();
    await assert.rejects(() => pending, (error: unknown) => error instanceof ApiError && error.code === (mode === 'timeout' ? 'request_timeout' : 'request_cancelled'));
    assert.equal(cancelled, true); assert.equal(body.locked, false); assert.equal(calls, 1);
    assert.equal(networkSignal?.aborted, true); assert.equal(providerSignal?.aborted, true);
  }
});
