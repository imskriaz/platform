import assert from 'node:assert/strict';
import test from 'node:test';
import { MobileApiClient, type MobileTokenStore } from './mobile.ts';
import { ApiError } from './transport.ts';

function tokenStore(initial?: string) {
  let token = initial;
  const store: MobileTokenStore = {
    read: () => token,
    write: (value) => { token = value; },
    clear: () => { token = undefined; },
  };
  return { store, value: () => token };
}

test('authenticates as mobile, persists the returned token, and uses bearer/site headers', async () => {
  const originalFetch = globalThis.fetch;
  const requests: Request[] = [];
  const tokens = tokenStore();
  globalThis.fetch = (async (input, init) => {
    const request = new Request(input, init);
    requests.push(request);
    if (request.url.endsWith('/password/verify')) return Response.json({
      authenticated: true,
      access_token: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmno12',
      user: { id: '1', email: 'member@example.com', display_name: 'Member', platform_admin: false, network_member: true },
      expires_at: '2030-01-01T00:00:00.000Z',
    });
    return Response.json({ value: 'ok' });
  }) as typeof fetch;
  try {
    const client = new MobileApiClient({ baseUrl: 'https://platform.example/', tokenStore: tokens.store, sitePath: () => '/network/site' });
    await client.verifyPassword({ identity_type: 'email', identity: 'member@example.com', password: 'correct horse' });
    assert.equal(tokens.value(), 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmno12');
    assert.deepEqual(await requests[0]!.json(), {
      identity_type: 'email', identity: 'member@example.com', password: 'correct horse', client_type: 'mobile',
    });
    await client.request('/api/v1/notifications');
    assert.equal(requests[1]!.headers.get('authorization'), 'Bearer ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmno12');
    assert.equal(requests[1]!.headers.get('x-platform-site-path'), '/network/site');
    assert.equal(requests[1]!.credentials, 'omit');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('rejects malformed mobile sessions without retaining a token', async () => {
  const originalFetch = globalThis.fetch;
  const tokens = tokenStore('old-token');
  globalThis.fetch = (async () => Response.json({ authenticated: true })) as typeof fetch;
  try {
    const client = new MobileApiClient({ baseUrl: 'https://platform.example', tokenStore: tokens.store });
    await assert.rejects(
      client.verifyOtp({ identity_type: 'email', identity: 'member@example.com', code: '123456' }),
      (error: unknown) => error instanceof ApiError && error.code === 'invalid_mobile_session',
    );
    assert.equal(tokens.value(), undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('clears local credentials after rejected sessions and failed logout revocation', async () => {
  const originalFetch = globalThis.fetch;
  const tokens = tokenStore('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmno12');
  let status = 401;
  globalThis.fetch = (async () => Response.json(
    { error: { code: 'not_authenticated', message: 'Sign in again.' } },
    { status },
  )) as typeof fetch;
  try {
    const client = new MobileApiClient({ baseUrl: 'https://platform.example', tokenStore: tokens.store });
    await assert.rejects(client.session(), (error: unknown) => error instanceof ApiError && error.status === 401);
    assert.equal(tokens.value(), undefined);
    await tokens.store.write('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmno12');
    status = 503;
    await assert.rejects(client.logout(), (error: unknown) => error instanceof ApiError && error.status === 503);
    assert.equal(tokens.value(), undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('rejects base URLs that could smuggle credentials or path prefixes', () => {
  const tokens = tokenStore();
  assert.throws(() => new MobileApiClient({ baseUrl: 'https://user:secret@platform.example', tokenStore: tokens.store }), /only an origin/u);
  assert.throws(() => new MobileApiClient({ baseUrl: 'https://platform.example/api', tokenStore: tokens.store }), /only an origin/u);
  assert.throws(() => new MobileApiClient({ baseUrl: 'file:///tmp/platform', tokenStore: tokens.store }), /HTTP or HTTPS/u);
  assert.throws(() => new MobileApiClient({ baseUrl: 'http://platform.example', tokenStore: tokens.store }), /HTTPS outside local/u);
  assert.doesNotThrow(() => new MobileApiClient({ baseUrl: 'http://127.0.0.1:3000', tokenStore: tokens.store }));
});
