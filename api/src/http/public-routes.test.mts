import assert from 'node:assert/strict';
import test from 'node:test';
import { routePublicOperation, type PublicRouteServices } from './public-routes.ts';

const tenant = {
  network_id: '1',
  network_name: 'Network',
  site_id: '2',
  site_name: 'Site',
  site_icon_url: null,
  url: 'http://site.localhost:3000',
  scope: 'site' as const,
  surface: 'website' as const,
  origin: 'http://site.localhost:3000',
  path_prefix: '/',
};

function services(authenticated = true): PublicRouteServices {
  const principal = {
    id: '7',
    email: 'member@example.com',
    display_name: 'Member',
    platform_admin: false,
    network_member: true,
  };
  return {
    authentication: {
      session: async () => authenticated
        ? { authenticated: true, user: principal }
        : { authenticated: false },
    },
    authorization: { allowed: async () => true },
    users: { list: async () => ({ items: [], page: { limit: 100, offset: 0, total: 0 } }) },
    networks: { list: async () => ({ items: [], page: { limit: 100, offset: 0, total: 0 } }) },
    fields: { list: async () => ({ items: [], page: { limit: 100, offset: 0, total: 0 } }) },
    posts: { listPublished: async () => ({ items: [], page: { limit: 50, offset: 0, total: 0 } }) },
    languages: { list: async () => [] },
  };
}

test('routes public resources through generated shapes and strict queries', async () => {
  const resourceCases = [
    ['listUsers', '/users?limit=2', 200],
    ['listAccessibleNetworks', '/networks?offset=1', 200],
    ['listFieldGroups', '/fields?limit=2', 200],
    ['listPosts', '/posts?limit=2', 200],
    ['listActiveLanguages', '/languages', 200],
  ] as const;
  for (const [operation, path, status] of resourceCases) {
    const response = await routePublicOperation(
      operation,
      new Request(`http://site.localhost${path}`),
      tenant,
      services(),
    );
    assert.equal(response.status, status, operation);
  }
  const invalid = await routePublicOperation(
    'listFieldGroups',
    new Request('http://site.localhost/fields?limit=01'),
    tenant,
    services(),
  );
  assert.equal(invalid.status, 400);
});

test('requires authentication and capability only for the directory', async () => {
  const unauthenticated = await routePublicOperation(
    'listUsers',
    new Request('http://site.localhost/users'),
    tenant,
    services(false),
  );
  assert.equal(unauthenticated.status, 401);

  const denied = services();
  denied.authorization = { allowed: async () => false };
  const forbidden = await routePublicOperation(
    'listUsers',
    new Request('http://site.localhost/users'),
    tenant,
    denied,
  );
  assert.equal(forbidden.status, 403);
});
