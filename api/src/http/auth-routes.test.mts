import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuthSession, OtpResult } from '@alumnicommons/api-client';
import { routeAuthenticationOperation } from './auth-routes.ts';

const tenant = {
  network_id: '3',
  network_name: 'AlumniCommons',
  site_id: '31',
  site_name: 'Platform',
  site_icon_url: null,
  url: 'http://alumnicommons.localhost:3000',
  scope: 'site' as const,
  surface: 'member' as const,
  origin: 'http://alumnicommons.localhost:3000',
  path_prefix: '/',
};

const user = {
  id: '101',
  email: 'admin@example.com',
  display_name: 'Platform Admin',
  platform_admin: true,
  network_member: false,
};

test('web OTP verification sets an HttpOnly session cookie and omits the token body field', async () => {
  const session: AuthSession = {
    authenticated: true,
    access_token: 'A'.repeat(43),
    user,
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  };
  const service = {
    requestOtp: async (): Promise<OtpResult> => ({ email: 'admin@example.com', expires_in: 600 }),
    verifyOtp: async (): Promise<AuthSession> => session,
    session: async (): Promise<AuthSession> => ({ authenticated: false }),
    logout: async (): Promise<void> => undefined,
  };
  const response = await routeAuthenticationOperation(
    'verifyOtp',
    new Request('http://127.0.0.1/api/v1/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@example.com', code: '123456', client_type: 'web' }),
    }),
    tenant,
    false,
    service,
  );

  assert.equal(response.status, 200);
  assert.equal((await response.json()).access_token, undefined);
  assert.match(response.headers.get('set-cookie') ?? '', /alumnicommons_session=A{43}/u);
  assert.match(response.headers.get('set-cookie') ?? '', /HttpOnly/u);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('authentication routes reject unknown JSON fields and clear sessions on logout', async () => {
  const service = {
    requestOtp: async (): Promise<OtpResult> => ({ email: 'admin@example.com', expires_in: 600 }),
    verifyOtp: async (): Promise<AuthSession> => ({ authenticated: false }),
    session: async (): Promise<AuthSession> => ({ authenticated: false }),
    logout: async (): Promise<void> => undefined,
  };
  const invalid = await routeAuthenticationOperation(
    'requestOtp',
    new Request('http://127.0.0.1/api/v1/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@example.com', extra: true }),
    }),
    tenant,
    false,
    service,
  );
  assert.equal(invalid.status, 400);

  const logout = await routeAuthenticationOperation(
    'logout',
    new Request('http://127.0.0.1/api/v1/auth/logout', {
      method: 'POST',
      headers: { cookie: 'alumnicommons_session=token' },
    }),
    tenant,
    false,
    service,
  );
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get('set-cookie') ?? '', /Max-Age=0/u);
});
