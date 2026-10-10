import assert from 'node:assert/strict';
import test from 'node:test';
import { getEventListeners } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { createRequestLifetime, RequestExpiredError, responseWithLifetime, type ResponseLifetimeOutcome } from './request-lifetime.ts';
import { authenticatedPrincipal, AuthenticationRequiredError } from '../auth/principal.ts';

const listeners = (signal: AbortSignal) => getEventListeners(signal, 'abort').length;

test('request lifetimes generate isolated trusted IDs and release parent listeners on repeated close', (t) => {
  const request = new Request('http://example.test', { headers: { 'x-request-id': 'forged' } });
  const before = listeners(request.signal);
  const first = createRequestLifetime(request);
  const second = createRequestLifetime(request);
  t.after(() => { first.close(); second.close(); });
  assert.match(first.requestId, /^[0-9a-f-]{36}$/u);
  assert.notEqual(first.requestId, second.requestId);
  assert.equal(listeners(request.signal), before + 2);
  assert.equal(Object.isFrozen(first), true);
  first.close(); first.close();
  assert.equal(listeners(request.signal), before + 1);
  assert.equal(second.signal.aborted, false);
  second.close();
  assert.equal(listeners(request.signal), before);
  assert.throws(first.assertActive, RequestExpiredError);
  for (const timeoutMs of [0, 120001, Number.NaN]) assert.throws(() => createRequestLifetime(request, { timeoutMs }));
});

test('verified session expiry shortens the lifetime and cannot be extended or revived', async (t) => {
  const request = new Request('http://example.test');
  const lifetime = createRequestLifetime(request);
  t.after(lifetime.close);
  const tenant = { network_id: '1', network_name: 'Network', site_id: '11', site_name: 'Site',
    site_icon_url: null, url: 'http://example.test', scope: 'site' as const, status: 'private' as const,
    origin: 'http://example.test', path_prefix: '/' };
  const user = { id: '9', email: 'member@example.test', display_name: 'Member', platform_admin: false, network_member: true };
  const expiresAt = Date.now() + 10_000;
  await authenticatedPrincipal(request, tenant, { session: async () => ({ authenticated: true, user, expires_at: new Date(expiresAt).toISOString() }) }, lifetime);
  assert.equal(lifetime.deadlineAt, expiresAt);
  lifetime.expireAt(expiresAt + 1000);
  assert.equal(lifetime.deadlineAt, expiresAt);
  lifetime.expireAt(Date.now() - 1);
  assert.equal(lifetime.signal.aborted, true);
  assert.throws(lifetime.assertActive, RequestExpiredError);
  lifetime.expireAt(Date.now() + 10_000);
  assert.equal(lifetime.signal.aborted, true);
  await assert.rejects(authenticatedPrincipal(new Request('http://example.test'), tenant,
    { session: async () => ({ authenticated: true, user, expires_at: new Date(Date.now() - 1).toISOString() }) }), AuthenticationRequiredError);
});

test('stream completion preserves bytes, status and cookies without speculative pulls or early lifetime closure', async (t) => {
  let pulls = 0;
  const original = new Response(new ReadableStream<Uint8Array>({ pull(controller) {
    pulls += 1;
    if (pulls === 1) controller.enqueue(new Uint8Array([0, 255, 123])); else controller.close();
  } }, { highWaterMark: 0 }), { status: 206, headers: [['Content-Type', 'application/octet-stream'], ['Set-Cookie', 'a=1; HttpOnly'], ['Set-Cookie', 'b=2; HttpOnly']] });
  const request = new Request('http://example.test');
  const lifetime = createRequestLifetime(request);
  t.after(lifetime.close);
  const outcomes: ResponseLifetimeOutcome[] = [];
  const response = responseWithLifetime(original, lifetime, (outcome) => { outcomes.push(outcome); });
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(pulls, 0);
  assert.equal(lifetime.signal.aborted, false);
  assert.deepEqual(outcomes, []);
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('content-type'), 'application/octet-stream');
  assert.equal(response.headers.getSetCookie().length, 2);
  assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [0, 255, 123]);
  assert.equal(original.body!.locked, false);
  assert.equal(listeners(request.signal), 0);
  assert.equal(listeners(lifetime.signal), 0);
  assert.equal(lifetime.signal.aborted, true);
  lifetime.close();
  assert.deepEqual(outcomes, ['completed']);
});

test('bodyless responses close immediately and throwing or rejecting outcome observers do not fail delivery', async (t) => {
  for (const status of [204, 304]) {
    const lifetime = createRequestLifetime(new Request('http://example.test'));
    t.after(lifetime.close);
    let calls = 0;
    const response = responseWithLifetime(new Response(null, { status }), lifetime, (outcome) => {
      assert.equal(outcome, 'completed'); calls += 1; throw new Error('diagnostic failure');
    });
    assert.equal(response.status, status);
    assert.equal(lifetime.signal.aborted, true);
    assert.equal(calls, 1);
  }
  const lifetime = createRequestLifetime(new Request('http://example.test'));
  t.after(lifetime.close);
  const response = responseWithLifetime(Response.json({ ok: true }), lifetime,
    async () => { throw new Error('asynchronous diagnostic failure'); });
  assert.deepEqual(await response.json(), { ok: true });
  await new Promise<void>((resolve) => setImmediate(resolve));
});

test('a source error before consumption fails once and releases the reader and lifetime', async (t) => {
  let source!: ReadableStreamDefaultController<Uint8Array>;
  const original = new Response(new ReadableStream<Uint8Array>({ start(controller) { source = controller; } }, { highWaterMark: 0 }));
  const request = new Request('http://example.test');
  const lifetime = createRequestLifetime(request);
  t.after(lifetime.close);
  const outcomes: ResponseLifetimeOutcome[] = [];
  const response = responseWithLifetime(original, lifetime, (outcome) => { outcomes.push(outcome); });
  const failure = new Error('provider read failed');
  source.error(failure);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(original.body!.locked, false);
  assert.equal(listeners(request.signal), 0);
  assert.equal(listeners(lifetime.signal), 0);
  await assert.rejects(response.arrayBuffer(), (error: unknown) => error === failure);
  assert.deepEqual(outcomes, ['failed']);
});

test('partial response cancellation settles immediately even when upstream cancellation never acknowledges', { timeout: 1000 }, async (t) => {
  let cancelled = 0;
  const original = new Response(new ReadableStream<Uint8Array>({
    pull(controller) { controller.enqueue(new Uint8Array([1])); },
    cancel() { cancelled += 1; return new Promise<void>(() => {}); },
  }, { highWaterMark: 0 }));
  const request = new Request('http://example.test');
  const lifetime = createRequestLifetime(request);
  t.after(lifetime.close);
  const outcomes: ResponseLifetimeOutcome[] = [];
  const response = responseWithLifetime(original, lifetime, (outcome) => { outcomes.push(outcome); });
  const reader = response.body!.getReader();
  assert.deepEqual((await reader.read()).value, new Uint8Array([1]));
  await reader.cancel('client left');
  await reader.cancel('duplicate cancellation');
  reader.releaseLock();
  assert.equal(cancelled, 1);
  assert.equal(original.body!.locked, false);
  assert.equal(listeners(request.signal), 0);
  assert.equal(listeners(lifetime.signal), 0);
  assert.deepEqual(outcomes, ['cancelled']);
});

test('deadline terminates a hung body reader and hung upstream cancel, with no late successful outcome', { timeout: 1000 }, async (t) => {
  let markEntered!: () => void;
  const entered = new Promise<void>((resolve) => { markEntered = resolve; });
  let cancelled = 0;
  const original = new Response(new ReadableStream<Uint8Array>({
    pull() { markEntered(); return new Promise<void>(() => {}); },
    cancel() { cancelled += 1; return new Promise<void>(() => {}); },
  }, { highWaterMark: 0 }));
  const request = new Request('http://example.test');
  const lifetime = createRequestLifetime(request, { timeoutMs: 20 });
  t.after(lifetime.close);
  const outcomes: ResponseLifetimeOutcome[] = [];
  const response = responseWithLifetime(original, lifetime, (outcome) => { outcomes.push(outcome); });
  const reader = response.body!.getReader();
  const rejected = assert.rejects(reader.read(), RequestExpiredError);
  await entered;
  await wait(30);
  await rejected;
  reader.releaseLock();
  assert.equal(cancelled, 1);
  assert.equal(original.body!.locked, false);
  assert.equal(listeners(request.signal), 0);
  assert.equal(listeners(lifetime.signal), 0);
  assert.deepEqual(outcomes, ['failed']);
});

test('already aborted requests cancel unread bodies without pulls and absorb provider cancellation failure', async (t) => {
  const caller = new AbortController();
  caller.abort(new DOMException('caller left', 'AbortError'));
  let pulls = 0; let cancelled = 0;
  const original = new Response(new ReadableStream<Uint8Array>({
    pull() { pulls += 1; }, cancel() { cancelled += 1; return Promise.reject(new Error('provider cancellation failed')); },
  }, { highWaterMark: 0 }));
  const request = new Request('http://example.test', { signal: caller.signal });
  const lifetime = createRequestLifetime(request);
  t.after(lifetime.close);
  const outcomes: ResponseLifetimeOutcome[] = [];
  const response = responseWithLifetime(original, lifetime, (outcome) => { outcomes.push(outcome); });
  await assert.rejects(response.arrayBuffer(), (error: unknown) => error instanceof DOMException && error.name === 'AbortError');
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(pulls, 0);
  assert.equal(cancelled, 1);
  assert.equal(original.body!.locked, false);
  assert.equal(listeners(request.signal), 0);
  assert.equal(listeners(lifetime.signal), 0);
  assert.deepEqual(outcomes, ['cancelled']);
});

test('an expired unread response fails before a late consumer can receive bytes', async (t) => {
  const original = Response.json({ private: 'data' });
  const lifetime = createRequestLifetime(new Request('http://example.test'));
  t.after(lifetime.close);
  const outcomes: ResponseLifetimeOutcome[] = [];
  const response = responseWithLifetime(original, lifetime, (outcome) => { outcomes.push(outcome); });
  lifetime.expireAt(Date.now() - 1);
  await assert.rejects(response.json(), RequestExpiredError);
  assert.equal(original.body!.locked, false);
  assert.deepEqual(outcomes, ['failed']);
});

test('a response already owned by another reader fails cleanly without stealing its lock', (t) => {
  const original = Response.json({ ok: true });
  const other = original.body!.getReader();
  const lifetime = createRequestLifetime(new Request('http://example.test'));
  t.after(lifetime.close);
  const outcomes: ResponseLifetimeOutcome[] = [];
  assert.throws(() => responseWithLifetime(original, lifetime, (outcome) => { outcomes.push(outcome); }), TypeError);
  assert.equal(lifetime.signal.aborted, true);
  assert.equal(original.body!.locked, true);
  assert.deepEqual(outcomes, ['failed']);
  other.releaseLock();
});
