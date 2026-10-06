import assert from 'node:assert/strict';
import test from 'node:test';
import { isAdminOperation, routeApiRequest } from './router.ts';
import { testSiteDesignSystem } from '../testing/site-design-system.mts';

const tenant = {
  network_id: 'network-1',
  network_name: 'Alumni Network',
  site_id: 'site-1',
  site_name: 'Alumni Site',
  site_icon_url: null,
  url: 'http://platform.localhost:3000',
  scope: 'site' as const,
  status: 'public' as const,
  origin: 'http://platform.localhost:3000',
  path_prefix: '/',
  design_system: testSiteDesignSystem,
};

test('serves the OpenAPI info operation from the resolved Site', async () => {
  const request = new Request('http://127.0.0.1/api/v1/info', {
    headers: {
      host: 'platform.localhost:3000',
      'x-platform-site-path': '/admin',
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
    origin: 'http://platform.localhost:3000',
    path: '/admin',
  });
  assert.deepEqual(await response.json(), {
    network_id: tenant.network_id,
    network_name: tenant.network_name,
    site_id: tenant.site_id,
    site_name: tenant.site_name,
    site_icon_url: null,
    url: tenant.url,
    route_url: tenant.origin,
    address_type: 'primary',
    scope: 'site',
    status: 'public',
    theme_key: 'twentytwentyfive',
    primary_locale: 'en',
    browser_locale_fallback: false,
    search_engine_visibility: true,
    design_system: testSiteDesignSystem,
  });
});

test('serves only the resolved active Marketplace Theme snapshot with cache validation', async () => {
  const activeTenant = { ...tenant, theme_key: 'market-theme' };
  const snapshot = {
    theme_key: 'market-theme', version: '1.0.0', slot_api_version: 4,
    configuration: { version: 3 },
    custom_properties: { '--site-primary': '#123456' },
    templates: { index: '<div>@slot(\'content\')</div>' },
  };
  const dependency = {
    resolveTenant: async () => activeTenant,
    themeAssets: { get: async (key: string) => key === 'market-theme' ? { etag: '"abc"', snapshot } : undefined },
  };
  const response = await routeApiRequest(
    new Request('http://127.0.0.1/api/v1/theme-assets', { headers: { host: 'platform.localhost:3000' } }),
    ['theme-assets'],
    dependency,
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('etag'), '"abc"');
  assert.match(response.headers.get('cache-control') ?? '', /max-age=60/u);
  assert.deepEqual(await response.json(), snapshot);

  const unchanged = await routeApiRequest(
    new Request('http://127.0.0.1/api/v1/theme-assets', { headers: { host: 'platform.localhost:3000', 'if-none-match': '"abc"' } }),
    ['theme-assets'],
    dependency,
  );
  assert.equal(unchanged.status, 304);
});

test('returns the structured contract error for an unsupported method', async () => {
  const response = await routeApiRequest(
    new Request('http://127.0.0.1/api/v1/members', { method: 'POST' }),
    ['members'],
  );

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    error: {
      code: 'resource_not_found',
      message: 'The requested resource was not found.',
    },
  });
});

test('routes scoped administrative lists and uploads through the admin runtime', () => {
  assert.equal(isAdminOperation('listAdminPosts'), true);
  assert.equal(isAdminOperation('listPlatformUsers'), true);
  assert.equal(isAdminOperation('listNetworkAdminUsers'), true);
  assert.equal(isAdminOperation('listSiteAdminUsers'), true);
  assert.equal(isAdminOperation('uploadAdminAsset'), true);
  assert.equal(isAdminOperation('getAdminFormAttachmentContent'), true);
  assert.equal(isAdminOperation('getFormAttachmentContent'), false);
  assert.equal(isAdminOperation('uploadFormAttachment'), false);
  assert.equal(isAdminOperation('listMembers'), false);
});

test('does not trust a forwarded scheme on a browser-facing request URL', async () => {
  let origin = '';
  const response = await routeApiRequest(
    new Request('http://public.example/api/v1/info', {
      headers: { host: 'platform.localhost:3000', 'x-forwarded-proto': 'https' },
    }),
    ['info'],
    async (resolvedOrigin) => {
      origin = resolvedOrigin;
      return tenant;
    },
  );
  assert.equal(response.status, 200);
  assert.equal(origin, 'http://platform.localhost:3000');
});

test('rejects a sibling Origin before cookie-authenticated mutation dispatch', async () => {
  let authenticationCalls = 0;
  const response = await routeApiRequest(
    new Request('http://127.0.0.1/api/v1/auth/logout', {
      method: 'POST',
      headers: {
        host: 'platform.localhost:3000',
        cookie: 'platform_session=session-token',
        origin: 'http://sibling.platform.localhost:3000',
      },
    }),
    ['auth', 'logout'],
    {
      resolveTenant: async () => tenant,
      authentication: {
        logout: async () => { authenticationCalls += 1; },
      } as never,
    },
  );

  assert.equal(response.status, 403);
  assert.equal(authenticationCalls, 0);
  assert.equal((await response.json()).error.code, 'request_origin_invalid');
});

test('accepts same-origin cookie mutations and Origin-less Bearer mutations', async () => {
  let authenticationCalls = 0;
  const authentication = {
    logout: async () => { authenticationCalls += 1; },
  } as never;
  const resolveTenant = async () => tenant;
  const sameOrigin = await routeApiRequest(
    new Request('http://127.0.0.1/api/v1/auth/logout', {
      method: 'POST',
      headers: {
        host: 'platform.localhost:3000',
        cookie: 'platform_session=session-token',
        origin: tenant.origin,
      },
    }),
    ['auth', 'logout'],
    { resolveTenant, authentication },
  );
  const bearer = await routeApiRequest(
    new Request('http://127.0.0.1/api/v1/auth/logout', {
      method: 'POST',
      headers: {
        host: 'platform.localhost:3000',
        authorization: 'Bearer mobile-session-token',
      },
    }),
    ['auth', 'logout'],
    { resolveTenant, authentication },
  );

  assert.equal(sameOrigin.status, 204);
  assert.equal(bearer.status, 204);
  assert.equal(authenticationCalls, 2);
});


test('redirect addresses preserve API paths and queries before invoking a service', async () => {
  const response = await routeApiRequest(
    new Request('http://platform.localhost:3000/api/v1/theme-assets?version=2', { headers: { host: 'platform.localhost:3000' } }),
    ['theme-assets'],
    async () => ({ ...tenant, url: 'https://canonical.example.com/community', address_type: 'redirect' }),
  );
  assert.equal(response.status, 307);
  assert.equal(response.headers.get('location'), 'https://canonical.example.com/api/v1/theme-assets?version=2');
  assert.equal(response.headers.get('cache-control'), 'no-store');
});
