import assert from 'node:assert/strict';
import test from 'node:test';
import { isAdminOperation, routeApiRequest } from './router.ts';
import { testSiteDesignSystem } from '../testing/site-design-system.mts';
import { builtInThemeManifests, compiledThemeAssets, ThemeRegistry } from '../core/themes/registry.ts';
import { ThemeAssetService } from '../core/themes/assets-service.ts';
import { implementedOperationContracts } from './operation-contracts.ts';
import { BlockNoteCapacityError, BlockPatternCapacityError, BlockPatternNotFoundError, BlockRevisionConflictError } from '../core/blocks/index.ts';
import { InheritedBlockPatternReferenceError } from '../core/admin-content/errors.ts';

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
  assert.equal(response.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
  assert.deepEqual(await response.json(), snapshot);

  const unchanged = await routeApiRequest(
    new Request('http://127.0.0.1/api/v1/theme-assets', { headers: { host: 'platform.localhost:3000', 'if-none-match': '"abc"' } }),
    ['theme-assets'],
    dependency,
  );
  assert.equal(unchanged.status, 304);
  assert.equal(unchanged.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
});

test('the existing asset endpoint serves the resolved registered compiled Theme and validates its ETag', async () => {
  const assets = await compiledThemeAssets();
  const registry = new ThemeRegistry(builtInThemeManifests, new Map(assets.map((asset) => [asset.manifest.key, asset])));
  const service = new ThemeAssetService(undefined, async () => { throw new Error('A compiled Theme has no installation query'); }, registry);
  for (const asset of assets) {
    const dependency = { resolveTenant: async () => ({ ...tenant, theme_key: asset.manifest.key }), themeAssets: service };
    const request = new Request('http://127.0.0.1/api/v1/theme-assets', { headers: { host: 'platform.localhost:3000' } });
    const response = await routeApiRequest(request, ['theme-assets'], dependency);
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.theme_key, asset.manifest.key); assert.equal(payload.version, asset.manifest.version);
    assert.equal(payload.templates.page, asset.templates.page); assert.equal(payload.templates.single, asset.templates.single);
    const etag = response.headers.get('etag')!;
    const unchanged = await routeApiRequest(new Request(request, { headers: { host: 'platform.localhost:3000', 'if-none-match': etag } }), ['theme-assets'], dependency);
    assert.equal(unchanged.status, 304); assert.equal(unchanged.body, null);
  }
});

test('active Theme changes replace the cached snapshot even with the previous ETag and never allow stale HTTP reuse', async () => {
  const assets = await compiledThemeAssets();
  const service = new ThemeAssetService(undefined, async () => { throw new Error('No compiled installation read'); },
    new ThemeRegistry(builtInThemeManifests, new Map(assets.map((asset) => [asset.manifest.key, asset]))));
  let themeKey = assets[0]!.manifest.key;
  let status: 'public' | 'private' = 'public';
  const dependency = { resolveTenant: async () => ({ ...tenant, status, theme_key: themeKey }), themeAssets: service };
  const request = (etag?: string) => new Request('http://127.0.0.1/api/v1/theme-assets', { headers: {
    host: 'platform.localhost:3000', ...(etag ? { 'if-none-match': etag } : {}),
  } });
  const original = await routeApiRequest(request(), ['theme-assets'], dependency);
  const originalETag = original.headers.get('etag')!;
  await original.body?.cancel();
  themeKey = assets[1]!.manifest.key;
  const switched = await routeApiRequest(request(originalETag), ['theme-assets'], dependency);
  assert.equal(switched.status, 200);
  assert.equal((await switched.json()).theme_key, themeKey);
  assert.notEqual(switched.headers.get('etag'), originalETag);
  assert.equal(switched.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
  status = 'private';
  const privateResponse = await routeApiRequest(request(switched.headers.get('etag')!), ['theme-assets'], dependency);
  assert.equal(privateResponse.status, 304);
  assert.equal(privateResponse.headers.get('cache-control'), 'private, max-age=0, must-revalidate');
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
  assert.equal(isAdminOperation('previewAdminPostBlocks'), true);
  assert.equal(isAdminOperation('createAdminBlockPattern'), true);
  assert.equal(isAdminOperation('listAdminBlockNotes'), true);
  assert.equal(isAdminOperation('getFormAttachmentContent'), false);
  assert.equal(isAdminOperation('uploadFormAttachment'), false);
  assert.equal(isAdminOperation('listMembers'), false);
});

test('all block authoring contracts reach authenticated administrative dispatch', async () => {
  const operations = implementedOperationContracts.filter(({ path }) => /^\/admin\/posts\/\{postId\}\/(?:blocks\/preview|block-patterns|block-notes)(?:\/|$)/u.test(path));
  assert.equal(operations.length, 11);
  let checks = 0;
  for (const operation of operations) {
    const path = operation.path.replace('{postId}', '1').replace('{patternId}', '11111111-1111-4111-8111-111111111111').replace('{noteId}', '11111111-1111-4111-8111-111111111111');
    const response = await routeApiRequest(new Request(`http://127.0.0.1/api/v1${path}`, { method: operation.method, headers: { host: 'platform.localhost:3000' } }), path.slice(1).split('/'), {
      resolveTenant: async () => tenant,
      admin: { authentication: { session: async () => { checks += 1; return { authenticated: false }; } } } as never,
    });
    assert.equal(response.status, 401, operation.operationId);
    assert.equal((await response.json()).error.code, 'authentication_required');
  }
  assert.equal(checks, operations.length);
});

test('draft preview validates the HTTP contract and catches asynchronous revision conflicts', async () => {
  const revision = 'a'.repeat(43);
  let failure: Error | undefined;
  let calls = 0;
  const dependencies = { resolveTenant: async () => tenant, admin: {
    authentication: { session: async () => ({ authenticated: true, user: { id: '7', platform_admin: true, network_role: 'member' } }) },
    blocks: { preview: async (scope: unknown, actor: { userId: string }, postId: string, input: unknown, signal: AbortSignal) => {
      calls += 1; assert.equal(scope, tenant); assert.equal(actor.userId, '7'); assert.equal(postId, '1');
      assert.deepEqual(input, { revision, blocks: [] }); assert.equal(signal.aborted, false);
      if (failure) throw failure;
      return { post_id: '1', revision, source_revision: revision, visible_client_ids: [], unavailable_client_ids: [], rendered_blocks: [] };
    } },
  } as never };
  const request = (body: unknown) => new Request('http://127.0.0.1/api/v1/admin/posts/1/blocks/preview', {
    method: 'POST', headers: { 'Content-Type': 'application/json', host: 'platform.localhost:3000' }, body: JSON.stringify(body),
  });
  const response = await routeApiRequest(request({ revision, blocks: [] }), ['admin', 'posts', '1', 'blocks', 'preview'], dependencies);
  assert.equal(response.status, 200); assert.equal((await response.json()).post_id, '1');
  failure = new BlockRevisionConflictError();
  const stale = await routeApiRequest(request({ revision, blocks: [] }), ['admin', 'posts', '1', 'blocks', 'preview'], dependencies);
  assert.equal(stale.status, 409); assert.equal((await stale.json()).error.code, 'revision_conflict');
  const invalid = await routeApiRequest(request({ revision: 'invalid', blocks: [] }), ['admin', 'posts', '1', 'blocks', 'preview'], dependencies);
  assert.equal(invalid.status, 400); assert.equal(calls, 2);
});

test('pattern and note dependency failures retain their recoverable HTTP errors', async () => {
  for (const [resource, failure, status, code] of [
    ['block-patterns', new BlockPatternCapacityError(), 409, 'authoring_capacity'],
    ['block-patterns', new BlockPatternNotFoundError(), 404, 'not_found'],
    ['block-notes', new BlockNoteCapacityError(), 409, 'authoring_capacity'],
  ] as const) {
    const query = resource === 'block-patterns' ? 'locale=en&limit=20&offset=0' : 'limit=20&offset=0';
    const response = await routeApiRequest(new Request(`http://127.0.0.1/api/v1/admin/posts/1/${resource}?${query}`, { headers: { host: 'platform.localhost:3000' } }), ['admin', 'posts', '1', resource], {
      resolveTenant: async () => tenant,
      admin: { authentication: { session: async () => ({ authenticated: true, user: { id: '7', platform_admin: true, network_role: 'member' } }) },
        blockPatterns: { list: async () => { throw failure; } }, blockNotes: { list: async () => { throw failure; } } } as never,
    });
    assert.equal(response.status, status); assert.equal((await response.json()).error.code, code);
  }
});

test('inherited pattern rejection returns fixed actionable copy without exposing internal errors', async () => {
  const response = await routeApiRequest(new Request('http://127.0.0.1/api/v1/admin/posts/1', {
    method: 'PUT', headers: { host: 'platform.localhost:3000', 'content-type': 'application/json' }, body: '{}',
  }), ['admin', 'posts', '1'], {
    resolveTenant: async () => tenant,
    admin: {
      authentication: { session: async () => ({ authenticated: true, user: { id: '7', platform_admin: true, network_role: 'member' } }) },
      adminPosts: { update: async () => { throw new InheritedBlockPatternReferenceError('private SQL and pattern identifiers'); } },
    } as never,
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: { code: 'inherited_pattern_reference',
    message: 'Synchronized patterns from another Site cannot be saved here. Replace them with local patterns or independent blocks.' } });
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


test('redirect addresses preserve the canonical Site prefix, API path and query before service dispatch', async () => {
  const response = await routeApiRequest(
    new Request('http://platform.localhost:3000/api/v1/theme-assets?version=2', { headers: { host: 'platform.localhost:3000' } }),
    ['theme-assets'],
    async () => ({ ...tenant, url: 'https://canonical.example.com/community', address_type: 'redirect' }),
  );
  assert.equal(response.status, 307);
  assert.equal(response.headers.get('location'), 'https://canonical.example.com/community/api/v1/theme-assets?version=2');
  assert.equal(response.headers.get('cache-control'), 'no-store');
});
