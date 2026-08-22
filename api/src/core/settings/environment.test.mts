import assert from 'node:assert/strict';
import test from 'node:test';
import { adminEnvironment } from './environment.ts';

const tenant = {
  network_id: '1', network_name: 'Network', site_id: '2', site_name: 'Site', site_icon_url: null,
  url: 'http://localhost:3000', scope: 'site' as const, surface: 'website' as const,
  access_mode: 'public' as const,
  origin: 'http://localhost:3000', path_prefix: '/',
};

test('derives authority from the authenticated user and request tenant', () => {
    const value = adminEnvironment({
      tenant,
      user: { id: '7', email: 'a@example.com', display_name: 'Admin', platform_admin: true, network_role: '', network_member: true },
      platformUrl: 'http://localhost:3000',
      siteAdmin: true,
    });
    assert.deepEqual(value, {
      user: { id: '7', email: 'a@example.com', display_name: 'Admin', platform_admin: true, network_role: '', network_member: true },
      network_id: '1', network_name: 'Network', site_id: '2', site_name: 'Site', site_url: 'http://localhost:3000',
      site_icon_url: null, platform_url: 'http://localhost:3000', platform_admin: true, network_admin: false, site_admin: true, platform_site: true,
    });
});
