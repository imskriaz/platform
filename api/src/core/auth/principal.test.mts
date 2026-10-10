import assert from 'node:assert/strict';
import test from 'node:test';
import { authenticatedPrincipal, AuthenticationRequiredError } from './principal.ts';
import { createRequestLifetime } from '../platform/request-lifetime.ts';

const tenant = {
  network_id: '1', network_name: 'Network', site_id: '11', site_name: 'Site',
  site_icon_url: null, url: 'http://site.localhost:3000', scope: 'site' as const,
  status: 'private' as const,
  origin: 'http://site.localhost:3000', path_prefix: '/',
};

test('returns only a server-verified authenticated principal', async () => {
  const user = {
    id: '9', email: 'member@example.com', display_name: 'Member',
    platform_admin: false, network_member: true,
  };
  const service = {
    session: async () => ({ authenticated: true as const, user }),
  };
  assert.equal((await authenticatedPrincipal(new Request('http://localhost'), tenant, service)).id, '9');

  await assert.rejects(
    authenticatedPrincipal(
      new Request('http://localhost'),
      tenant,
      { session: async () => ({ authenticated: false as const }) },
    ),
    AuthenticationRequiredError,
  );
});

test('verified session expiry clips the request lifetime and malformed or expired sessions fail closed', async () => {
  const request = new Request('http://localhost');
  const user = { id: '9', email: 'fixture@example.invalid', display_name: 'Fixture', platform_admin: false, network_member: true };
  const lifetime = createRequestLifetime(request, { timeoutMs: 10_000 });
  try {
    const expiry = new Date(Date.now() + 1000).toISOString();
    await authenticatedPrincipal(request, tenant, { session: async () => ({ authenticated: true, user, expires_at: expiry }) }, lifetime);
    assert.equal(lifetime.deadlineAt, Date.parse(expiry));
    for (const expires_at of ['malformed', new Date(Date.now() - 1000).toISOString()]) {
      await assert.rejects(authenticatedPrincipal(request, tenant, { session: async () => ({ authenticated: true, user, expires_at }) }), AuthenticationRequiredError);
    }
  } finally { lifetime.close(); }
});

test('cancellation while authentication resolves cannot return a reusable actor', async () => {
  const controller = new AbortController();
  const request = new Request('http://localhost', { signal: controller.signal });
  await assert.rejects(authenticatedPrincipal(request, tenant, { session: async () => {
    controller.abort(new DOMException('Cancelled', 'AbortError'));
    return { authenticated: true, user: { id: '9', email: '', display_name: '', platform_admin: false, network_member: true } };
  } }), (error) => error === controller.signal.reason);
});
