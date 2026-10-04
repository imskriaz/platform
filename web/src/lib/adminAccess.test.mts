import assert from 'node:assert/strict';
import test from 'node:test';
import type { AdminEnvironment } from '@platform/api-client';
import {
  adminAreaFromPath,
  canAccessAdminArea,
  isAdminPath,
  parseAdminEnvironment,
} from './adminAccess.ts';

const standardEnvironment = environment();
const networkEnvironment = environment({ network_admin: true });
const siteEnvironment = environment({ site_admin: true });
const platformEnvironment = environment({ platform_admin: true, platform_site: true });
const singleSiteNetworkEnvironment = environment({ platform_admin: true, multisite: false });

test('recognizes only the admin route boundary', () => {
  assert.equal(isAdminPath('/admin'), true);
  assert.equal(isAdminPath('/admin/network/users'), true);
  assert.equal(isAdminPath('/administrator'), false);
  assert.equal(isAdminPath('/directory'), false);
});

test('derives the narrowest administration area from the path', () => {
  assert.equal(adminAreaFromPath('/admin'), 'site');
  assert.equal(adminAreaFromPath('/admin/settings'), 'site');
  assert.equal(adminAreaFromPath('/admin/network/users'), 'network');
  assert.equal(adminAreaFromPath('/admin/platform/users'), 'platform');
  assert.equal(adminAreaFromPath('/admin/networking'), 'site');
});

test('fails closed at each administration boundary', () => {
  assert.equal(canAccessAdminArea(standardEnvironment, 'site'), false);
	assert.equal(canAccessAdminArea(siteEnvironment,'site'),true);
	assert.equal(canAccessAdminArea(siteEnvironment,'network'),false);
  assert.equal(canAccessAdminArea(networkEnvironment, 'site'), true);
  assert.equal(canAccessAdminArea(networkEnvironment, 'network'), true);
  assert.equal(canAccessAdminArea(singleSiteNetworkEnvironment, 'network'), false);
  assert.equal(canAccessAdminArea(networkEnvironment, 'platform'), false);
  assert.equal(canAccessAdminArea(environment({ platform_admin: true }), 'platform'), false);
  assert.equal(canAccessAdminArea(platformEnvironment, 'platform'), true);
});

test('accepts only a complete encoded admin environment', () => {
  const encoded = encodeURIComponent(JSON.stringify(platformEnvironment));
  assert.deepEqual(parseAdminEnvironment(encoded), platformEnvironment);
  assert.equal(parseAdminEnvironment('%7Bbroken'), undefined);
  assert.equal(parseAdminEnvironment(encodeURIComponent(JSON.stringify({ platform_admin: true }))), undefined);
});

function environment(overrides: Partial<AdminEnvironment> = {}): AdminEnvironment {
  return {
    user: {
      id: '1',
      email: 'user@example.test',
      display_name: 'Example User',
      platform_admin: false,
      network_member: true,
    },
    network_id: '1',
    network_name: 'Example Network',
    site_id: '1',
    site_name: 'Example Site',
    site_url: 'https://example.test',
    site_icon_url: null,
    platform_url: 'https://example.test',
    platform_admin: false,
    network_admin: false,
		site_admin: false,
    platform_site: false,
    multisite: true,
    ...overrides,
  };
}
