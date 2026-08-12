import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adminPath,
  networkAdminNavigation,
  platformAdminNavigation,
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
      ['Modules', '/admin/modules'],
      ['Roles', '/admin/roles'],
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
      ['Sites', '/admin/network/sites'],
      ['Modules', '/admin/network/modules'],
      ['Users', '/admin/network/users'],
      ['Roles', '/admin/network/roles'],
      ['Settings', '/admin/network/settings'],
    ],
  );
  assert.equal(adminPath('network', 'modules'), '/admin/network/modules');
});

test('keeps Platform administration on the configured Platform namespace', () => {
  assert.deepEqual(
    platformAdminNavigation.map(({ label, href }) => [label, href]),
    [
      ['Dashboard', '/admin/platform'],
      ['Networks', '/admin/platform/networks'],
      ['Users', '/admin/platform/users'],
      ['Packages', '/admin/platform/packages'],
      ['Modules', '/admin/platform/modules'],
      ['Roles', '/admin/platform/roles'],
      ['Database', '/admin/platform/database'],
      ['Settings', '/admin/platform/settings'],
    ],
  );
  assert.equal(adminPath('platform', 'users'), '/admin/platform/users');
});

test('does not retain replaced Platform workspace routes in Site navigation', () => {
  const siteRoutes = new Set(siteAdminNavigation.map((item) => item.href));
  for (const replaced of ['/admin/networks', '/admin/sites', '/admin/users', '/admin/database']) {
    assert.equal(siteRoutes.has(replaced), false);
  }
});
