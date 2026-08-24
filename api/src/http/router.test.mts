import assert from 'node:assert/strict';
import test from 'node:test';
import { isAdminOperation, routeApiRequest } from './router.ts';

const tenant = {
  network_id: 'network-1',
  network_name: 'Alumni Network',
  site_id: 'site-1',
  site_name: 'Alumni Site',
  site_icon_url: null,
  url: 'http://alumnicommons.localhost:3000',
  scope: 'site' as const,
  surface: 'website' as const,
  access_mode: 'public' as const,
  origin: 'http://alumnicommons.localhost:3000',
  path_prefix: '/',
};

test('serves the OpenAPI info operation from the resolved Site', async () => {
  const request = new Request('http://127.0.0.1/api/v1/info', {
    headers: {
      host: 'alumnicommons.localhost:3000',
      'x-alumnicommons-site-path': '/admin',
    },
  });
  let resolution: { origin: string; path: string } | undefined;

  const response = await routeApiRequest(request, ['info'], async (origin, path) => {
    resolution = { origin, path };
    return tenant;
  });

  assert.equal(response.status, 200);
  assert.match(response.headers.get('x-request-id') ?? '', /^[0-9a-f-]{36}$/u);
  assert.deepEqual(resolution, {
    origin: 'http://alumnicommons.localhost:3000',
    path: '/admin',
  });
  assert.deepEqual(await response.json(), {
    network_id: tenant.network_id,
    network_name: tenant.network_name,
    site_id: tenant.site_id,
    site_name: tenant.site_name,
    site_icon_url: null,
    url: tenant.url,
    scope: 'site',
    surface: 'website',
    access_mode: 'public',
    theme_key: 'alumnicommons',
  });
});

test('returns the structured contract error for an unsupported method', async () => {
  const response = await routeApiRequest(
    new Request('http://127.0.0.1/api/v1/users', { method: 'POST' }),
    ['users'],
  );

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    error: {
      code: 'resource_not_found',
      message: 'The requested resource was not found.',
    },
  });
});

test('routes every scoped administration list through the admin runtime', () => {
  assert.equal(isAdminOperation('listAdminPosts'), true);
  assert.equal(isAdminOperation('listPlatformUsers'), true);
  assert.equal(isAdminOperation('listNetworkAdminUsers'), true);
  assert.equal(isAdminOperation('listSiteAdminUsers'), true);
  assert.equal(isAdminOperation('listUsers'), false);
});

test('does not trust a forwarded scheme on a browser-facing request URL', async () => {
  let origin = '';
  const response = await routeApiRequest(
    new Request('http://public.example/api/v1/info', {
      headers: { host: 'alumnicommons.localhost:3000', 'x-forwarded-proto': 'https' },
    }),
    ['info'],
    async (resolvedOrigin) => {
      origin = resolvedOrigin;
      return tenant;
    },
  );
  assert.equal(response.status, 200);
  assert.equal(origin, 'http://alumnicommons.localhost:3000');
});
