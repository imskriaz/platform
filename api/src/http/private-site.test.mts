import assert from 'node:assert/strict';
import test from 'node:test';
import { routeAdminOperation } from './admin-routes.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';

const privateTenant: TenantContext = {
  network_id: '1',
  network_name: 'Network',
  site_id: '2',
  site_name: 'Private Site',
  site_icon_url: null,
  url: 'http://private.localhost:3000',
  scope: 'site',
  surface: 'member',
  access_mode: 'private',
  origin: 'http://private.localhost:3000',
  path_prefix: '/',
};

test('private Site asset content requires a valid session before storage access', async () => {
  let contentRead = false;
  const runtime = {
    authentication: { session: async () => ({ authenticated: false }) },
    assets: {
      content: async () => {
        contentRead = true;
        throw new Error('must not read private asset content');
      },
    },
  };

  const response = await routeAdminOperation(
    'getAssetContent',
    new Request('http://private.localhost:3000/api/v1/assets/4/content'),
    privateTenant,
    { assetId: '4' },
    runtime as never,
  );

  assert.equal(response.status, 401);
  assert.equal(contentRead, false);
  assert.deepEqual(await response.json(), {
    error: { code: 'authentication_required', message: 'Sign in to continue.' },
  });
});
