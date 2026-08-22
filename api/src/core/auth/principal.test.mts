import assert from 'node:assert/strict';
import test from 'node:test';
import { authenticatedPrincipal, AuthenticationRequiredError } from './principal.ts';

const tenant = {
  network_id: '1', network_name: 'Network', site_id: '11', site_name: 'Site',
  site_icon_url: null, url: 'http://site.localhost:3000', scope: 'site' as const,
  surface: 'member' as const, access_mode: 'private' as const,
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
