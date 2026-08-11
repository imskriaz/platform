import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adminPath,
  networkAdminNavigation,
  siteAdminNavigation,
} from './adminNavigation.ts';

test('keeps Site administration in the Site namespace', () => {
  assert.deepEqual(
    siteAdminNavigation.map(({ label, href }) => [label, href]),
    [
      ['Dashboard', '/admin'],
      ['Posts', '/admin/posts'],
      ['Pages', '/admin/pages'],
      ['Media', '/admin/media'],
      ['Users', '/admin/users'],
      ['Modules', '/admin/modules'],
      ['Settings', '/admin/settings'],
    ],
  );
  assert.equal(adminPath('site', 'modules'), '/admin/modules');
});

test('keeps Network administration in the Network namespace', () => {
  assert.deepEqual(
    networkAdminNavigation.map(({ label, href }) => [label, href]),
    [
      ['Dashboard', '/admin/network'],
      ['Networks', '/admin/network/networks'],
      ['Sites', '/admin/network/sites'],
      ['Modules', '/admin/network/modules'],
      ['Users', '/admin/network/users'],
      ['Membership', '/admin/network/membership'],
      ['Roles', '/admin/network/roles'],
      ['Database', '/admin/network/database'],
      ['Settings', '/admin/network/settings'],
    ],
  );
  assert.equal(adminPath('network', 'modules'), '/admin/network/modules');
});

test('does not retain replaced Platform workspace routes in Site navigation', () => {
  const siteRoutes = new Set(siteAdminNavigation.map((item) => item.href));
  for (const replaced of ['/admin/networks', '/admin/sites', '/admin/database']) {
    assert.equal(siteRoutes.has(replaced), false);
  }
});
