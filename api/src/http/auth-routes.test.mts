import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import type {
  AuthSession,
  OtpRequestInput,
  OtpResult,
  PasswordVerifyInput,
} from '@platform/api-client';
import { routeAuthenticationOperation } from './auth-routes.ts';
import { closeDatabasePool } from '../database/pool.ts';
import { PasswordAttemptLimiter } from '../core/auth/rate-limit.ts';

after(closeDatabasePool);

const tenant = {
  network_id: '3',
  network_name: 'Platform',
  site_id: '31',
  site_name: 'Platform',
  site_icon_url: null,
  url: 'http://platform.localhost:3000',
  scope: 'site' as const,
  status: 'private' as const,
  origin: 'http://platform.localhost:3000',
  path_prefix: '/',
};

const user = {
  id: '101',
  email: 'admin@example.com',
  display_name: 'Platform Admin',
  platform_admin: true,
  network_member: false,
};

const browserServiceMethods = {
  startBrowserFlow: async (): Promise<never> => { throw new Error('Unexpected browser flow.'); },
  authorizeBrowserFlow: async (): Promise<never> => { throw new Error('Unexpected browser flow.'); },
  exchangeBrowserFlow: async (): Promise<never> => { throw new Error('Unexpected browser flow.'); },
};

const authenticationServiceMethods = {
  ...browserServiceMethods,
  otpAvailability: async () => ({ email: true, phone: false }),
  requestOtp: async (): Promise<OtpResult> => ({
    identity_type: 'email',
    identity: 'admin@example.com',
    expires_in: 600,
  }),
  verifyOtp: async (): Promise<AuthSession> => ({ authenticated: false }),
  verifyPassword: async (): Promise<AuthSession> => ({ authenticated: false }),
  session: async (): Promise<AuthSession> => ({ authenticated: false }),
  logout: async (): Promise<void> => undefined,
};

test('session responses bind their scope to the exact tenant used for authentication', async () => {
  for (const authenticated of [false, true]) {
    const response = await routeAuthenticationOperation('getAuthSession',
      new Request('http://127.0.0.1/api/v1/auth/session', {
        headers: { 'X-Platform-Network-Id': '99', 'X-Platform-Site-Id': '999' },
      }), tenant, false, { ...authenticationServiceMethods, session: async (resolved) => {
        assert.equal(resolved, tenant);
        return { authenticated, ...(authenticated ? { user } : {}) };
      } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('X-Platform-Network-Id'), tenant.network_id);
    assert.equal(response.headers.get('X-Platform-Site-Id'), tenant.site_id);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal((await response.json()).authenticated, authenticated);
  }
});

test('reports provider-neutral tenant sign-in method availability without identity input', async () => {
  let calls = 0;
  const response = await routeAuthenticationOperation(
    'getAuthMethods',
    new Request('http://127.0.0.1/api/v1/auth/methods'),
    tenant,
    false,
    {
      ...authenticationServiceMethods,
      otpAvailability: async () => {
        calls += 1;
        return { email: false, phone: true };
      },
    },
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    password: true,
    otp: { email: false, phone: true },
  });
  assert.equal(calls, 1);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('rejects undeclared query parameters on every authentication operation', async () => {
  for (const operationId of [
    'getAuthMethods',
    'requestOtp',
    'startBrowserAuth',
    'authorizeBrowserAuth',
    'exchangeBrowserAuth',
    'verifyOtp',
    'verifyPassword',
    'getAuthSession',
    'logout',
  ]) {
    for (const query of ['unexpected=1', 'unexpected=1&unexpected=2']) {
      const response = await routeAuthenticationOperation(
        operationId,
        new Request(`http://127.0.0.1/api/v1/auth/test?${query}`),
        tenant,
        false,
        authenticationServiceMethods,
      );
      assert.equal(response.status, 400, `${operationId}: ${query}`);
      assert.equal((await response.json()).error.message, 'The request query is invalid.');
    }
  }
});

function authenticatedSession(): AuthSession {
  return {
    authenticated: true,
    access_token: 'A'.repeat(43),
    user,
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  };
}

test('web OTP verification sets an HttpOnly session cookie and omits the token body field', async () => {
  const service = {
    ...authenticationServiceMethods,
    verifyOtp: async (): Promise<AuthSession> => authenticatedSession(),
  };
  const response = await routeAuthenticationOperation(
    'verifyOtp',
    new Request('http://127.0.0.1/api/v1/auth/otp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identity_type: 'phone',
        identity: '+8801700000101',
        code: '123456',
        client_type: 'web',
      }),
    }),
    tenant,
    false,
    service,
  );

  assert.equal(response.status, 200);
  assert.equal((await response.json()).access_token, undefined);
  assert.match(response.headers.get('set-cookie') ?? '', /platform_session=A{43}/u);
  assert.match(response.headers.get('set-cookie') ?? '', /HttpOnly/u);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('OTP requests preserve email and phone identity contracts', async () => {
  const received: OtpRequestInput[] = [];
  const service = {
    ...authenticationServiceMethods,
    requestOtp: async (_tenant: typeof tenant, input: OtpRequestInput): Promise<OtpResult> => {
      received.push(input);
      return { ...input, expires_in: 600 };
    },
  };

  for (const input of [
    { identity_type: 'email' as const, identity: 'admin@example.com' },
    { identity_type: 'phone' as const, identity: '+8801700000101' },
  ]) {
    const response = await routeAuthenticationOperation(
      'requestOtp',
      new Request('http://127.0.0.1/api/v1/auth/otp/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
      tenant,
      false,
      service,
    );
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ...input, expires_in: 600 });
  }

  assert.deepEqual(received, [
    { identity_type: 'email', identity: 'admin@example.com' },
    { identity_type: 'phone', identity: '+8801700000101' },
  ]);
});

test('password verification accepts email and phone identities for web and mobile clients', async () => {
  const limiter = new PasswordAttemptLimiter();
  const received: PasswordVerifyInput[] = [];
  const service = {
    ...authenticationServiceMethods,
    verifyPassword: async (_tenant: typeof tenant, input: PasswordVerifyInput): Promise<AuthSession> => {
      received.push(input);
      return authenticatedSession();
    },
  };
  const requests: PasswordVerifyInput[] = [
    {
      identity_type: 'email',
      identity: 'admin@example.com',
      password: 'Welcome123!',
      client_type: 'web',
    },
    {
      identity_type: 'phone',
      identity: '+8801700000101',
      password: 'Welcome123!',
      client_type: 'mobile',
    },
  ];

  for (const input of requests) {
    const response = await routeAuthenticationOperation(
      'verifyPassword',
      new Request('http://127.0.0.1/api/v1/auth/password/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
      tenant,
      false,
      service,
      limiter,
    );
    const body = await response.json();
    assert.equal(response.status, 200);
    if (input.client_type === 'web') {
      assert.equal(body.access_token, undefined);
      assert.match(response.headers.get('set-cookie') ?? '', /platform_session=A{43}/u);
    } else {
      assert.equal(body.access_token, 'A'.repeat(43));
      assert.equal(response.headers.get('set-cookie'), null);
    }
  }

  assert.deepEqual(received, requests);
});

test('rejects password floods before identity lookup or KDF work', async () => {
  let verificationCalls = 0;
  const response = await routeAuthenticationOperation(
    'verifyPassword',
    new Request('http://127.0.0.1/api/v1/auth/password/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '192.0.2.44' },
      body: JSON.stringify({
        identity_type: 'email', identity: 'admin@example.com', password: 'Welcome123!', client_type: 'web',
      }),
    }),
    tenant,
    false,
    {
      ...authenticationServiceMethods,
      verifyPassword: async () => {
        verificationCalls += 1;
        return authenticatedSession();
      },
    },
    { consume: () => ({ allowed: false, retryAfterSeconds: 17 }) },
  );

  assert.equal(response.status, 429);
  assert.equal(response.headers.get('retry-after'), '17');
  assert.equal(verificationCalls, 0);
  assert.deepEqual(await response.json(), {
    error: { code: 'password_request_limited', message: 'Please wait before trying to sign in again.' },
  });
});

test('authentication routes reject unknown JSON fields and clear sessions on logout', async () => {
  const invalid = await routeAuthenticationOperation(
    'requestOtp',
    new Request('http://127.0.0.1/api/v1/auth/otp/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identity_type: 'email', identity: 'admin@example.com', extra: true }),
    }),
    tenant,
    false,
    authenticationServiceMethods,
  );
  assert.equal(invalid.status, 400);

  const logout = await routeAuthenticationOperation(
    'logout',
    new Request('http://127.0.0.1/api/v1/auth/logout', {
      method: 'POST',
      headers: { cookie: 'platform_session=token' },
    }),
    tenant,
    false,
    authenticationServiceMethods,
  );
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get('set-cookie') ?? '', /Max-Age=0/u);
});

test('browser handoff routes set and replace host-only HttpOnly cookies', async () => {
  const service = {
    ...authenticationServiceMethods,
    startBrowserFlow: async () => ({
      result: { authenticated: false, authorization_url: 'http://my.ateb.localhost:3000/login' },
      flowCookie: 'signed-flow',
      expiresAt: new Date(Date.now() + 300_000),
    }),
    exchangeBrowserFlow: async () => ({
      result: { return_path: '/admin' },
      sessionToken: 'S'.repeat(43),
      expiresAt: new Date(Date.now() + 60_000),
    }),
  };
  const started = await routeAuthenticationOperation(
    'startBrowserAuth',
    new Request('http://127.0.0.1/api/v1/auth/browser/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source_url: 'http://my.ateb.localhost:3000', return_path: '/admin' }),
    }),
    tenant,
    false,
    service,
  );
  assert.match(started.headers.get('set-cookie') ?? '', /platform_auth_flow=signed-flow/u);
  assert.match(started.headers.get('set-cookie') ?? '', /HttpOnly/u);

  const exchanged = await routeAuthenticationOperation(
    'exchangeBrowserAuth',
    new Request('http://127.0.0.1/api/v1/auth/browser/exchange', {
      method: 'POST',
      headers: { cookie: 'platform_auth_flow=signed-flow', 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: `17.${'C'.repeat(43)}`, state: 'T'.repeat(43) }),
    }),
    tenant,
    false,
    service,
  );
  const cookies = exchanged.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  assert.match(cookies[0] ?? '', /platform_session=S{43}/u);
  assert.match(cookies[1] ?? '', /platform_auth_flow=;/u);
});

test('maps browser flow errors by stable code across bundle boundaries', async () => {
  const copiedBrowserFlowError = Object.assign(new Error(), {
    authenticationErrorCode: 'invalid_browser_flow',
  });
  const service = {
    ...authenticationServiceMethods,
    exchangeBrowserFlow: async (): Promise<never> => { throw copiedBrowserFlowError; },
  };
  const response = await routeAuthenticationOperation(
    'exchangeBrowserAuth',
    new Request('http://127.0.0.1/api/v1/auth/browser/exchange', {
      method: 'POST',
      headers: { cookie: 'platform_auth_flow=signed-flow', 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: `17.${'C'.repeat(43)}`, state: 'T'.repeat(43) }),
    }),
    tenant,
    false,
    service,
  );

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    error: {
      code: 'invalid_browser_flow',
      message: 'The browser authentication flow is invalid or expired.',
    },
  });
});
