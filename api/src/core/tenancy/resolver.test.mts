import assert from 'node:assert/strict';
import test from 'node:test';
import { TenantResolver } from './resolver.ts';

test('resolves a local alias while preserving the canonical Site URL', async () => {
  const resolver = new TenantResolver({
    query: async () => ({
      rows: [{
        url: 'https://myn.atebd.com',
        origin: 'http://my.ateb.localhost:3000',
        path_prefix: '/',
        network_id: '2',
        site_id: '21',
        network_name: 'ATEB',
        site_name: 'ATEB Member Area',
        site_surface: 'member',
        access_mode: 'private',
        icon_url: null,
      }],
    }),
  } as never);

  const tenant = await resolver.resolve('http://my.ateb.localhost:3000', '/admin');

  assert.equal(tenant.url, 'https://myn.atebd.com');
  assert.equal(tenant.origin, 'http://my.ateb.localhost:3000');
  assert.equal(tenant.site_id, '21');
  assert.equal(tenant.access_mode, 'private');
  assert.equal(tenant.theme_key, 'alumnicommons');
});
