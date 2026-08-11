import assert from 'node:assert/strict';
import test from 'node:test';
import type { AdminContext } from '@alumnicommons/api-client';
import {
  adminAreaFromPath,
  canAccessAdminArea,
  isAdminPath,
  parseAdminContext,
} from './adminAccess.ts';

const standardContext = context();
const networkContext = context({ network_admin: true });
const platformContext = context({ platform_admin: true, platform_site: true });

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
  assert.equal(canAccessAdminArea(standardContext, 'site'), false);
  assert.equal(canAccessAdminArea(networkContext, 'site'), true);
  assert.equal(canAccessAdminArea(networkContext, 'network'), true);
  assert.equal(canAccessAdminArea(networkContext, 'platform'), false);
  assert.equal(canAccessAdminArea(context({ platform_admin: true }), 'platform'), false);
  assert.equal(canAccessAdminArea(platformContext, 'platform'), true);
});

test('accepts only a complete encoded admin context', () => {
  const encoded = encodeURIComponent(JSON.stringify(platformContext));
  assert.deepEqual(parseAdminContext(encoded), platformContext);
  assert.equal(parseAdminContext('%7Bbroken'), undefined);
  assert.equal(parseAdminContext(encodeURIComponent(JSON.stringify({ platform_admin: true }))), undefined);
});

function context(overrides: Partial<AdminContext> = {}): AdminContext {
  return {
    user: {
      id: '1',
      email: 'user@example.test',
      display_name: 'Example User',
      platform_admin: false,
      network_member: true,
    },
    network_id: '1',
    site_id: '1',
    platform_admin: false,
    network_admin: false,
    platform_site: false,
    ...overrides,
  };
}
