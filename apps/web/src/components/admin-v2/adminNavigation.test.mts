import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adminPath,
  networkAdminNavigation,
  platformAdminNavigation,
  siteAdminNavigation,
} from './adminNavigation.ts';

type NavigationItem = (typeof siteAdminNavigation)[number];

const expectedSiteNavigation = [
  ['Dashboard', '/admin', []],
  ['Posts', '/admin/posts', [['All Posts', '/admin/posts']]],
  ['Pages', '/admin/pages', [['All Pages', '/admin/pages']]],
  ['Media', '/admin/media', [['Library', '/admin/media']]],
  ['Modules', '/admin/modules', [['Installed Modules', '/admin/modules']]],
  ['Roles', '/admin/roles', [['All Roles', '/admin/roles']]],
  ['Settings', '/admin/settings', [['General', '/admin/settings']]],
] as const;

const expectedNetworkNavigation = [
  ['Dashboard', '/admin/network', []],
  ['Sites', '/admin/network/sites', [['All Sites', '/admin/network/sites']]],
  ['Modules', '/admin/network/modules', [['Network Modules', '/admin/network/modules']]],
  ['Users', '/admin/network/users', [['All Users', '/admin/network/users']]],
  ['Roles', '/admin/network/roles', [['All Roles', '/admin/network/roles']]],
  ['Settings', '/admin/network/settings', [['General', '/admin/network/settings']]],
] as const;

const expectedPlatformNavigation = [
  ['Dashboard', '/admin/platform', []],
  ['Networks', '/admin/platform/networks', [['All Networks', '/admin/platform/networks'], ['Add Network', '/admin/platform/networks?action=add']]],
  ['Users', '/admin/platform/users', [['All Users', '/admin/platform/users']]],
  ['Packages', '/admin/platform/packages', [['All Packages', '/admin/platform/packages']]],
  ['Modules', '/admin/platform/modules', [['Default Modules', '/admin/platform/modules']]],
  ['Roles', '/admin/platform/roles', [['Default Roles', '/admin/platform/roles']]],
  ['Database', '/admin/platform/database', [['Database', '/admin/platform/database']]],
  ['Settings', '/admin/platform/settings', [['General', '/admin/platform/settings']]],
] as const;

function navigationContract(items: NavigationItem[]) {
  return items.map(({ label, href, submenu }) => [
    label,
    href,
    submenu?.map((item) => [item.label, item.href]) ?? [],
  ]);
}

function assertUniqueNavigation(items: NavigationItem[]) {
  assert.equal(new Set(items.map((item) => item.destination)).size, items.length);
  assert.equal(new Set(items.map((item) => item.href)).size, items.length);
}

test('keeps Site administration in the Site namespace', () => {
  assert.deepEqual(navigationContract(siteAdminNavigation), expectedSiteNavigation);
  assert.equal(adminPath('site', 'modules'), '/admin/modules');
});

test('keeps Network administration in the Network namespace', () => {
  assert.deepEqual(navigationContract(networkAdminNavigation), expectedNetworkNavigation);
  assert.equal(adminPath('network', 'modules'), '/admin/network/modules');
});

test('keeps Platform administration on the configured Platform namespace', () => {
  assert.deepEqual(navigationContract(platformAdminNavigation), expectedPlatformNavigation);
  assert.equal(adminPath('platform', 'users'), '/admin/platform/users');
});

test('declares connected active submenu items for every non-dashboard destination', () => {
  for (const navigation of [siteAdminNavigation, networkAdminNavigation, platformAdminNavigation]) {
    assertUniqueNavigation(navigation);

    for (const item of navigation) {
      if (item.destination === 'dashboard') {
        assert.equal(item.submenu, undefined);
        continue;
      }

      assert.ok(item.submenu?.length);
      for (const child of item.submenu ?? []) {
        assert.match(child.label, /\S/);
        assert.match(child.href, /^\/admin(?:\/|$)/);
      }
    }
  }
});

test('does not expose Users or Platform-only tools in Site administration', () => {
  const destinations = new Set(siteAdminNavigation.map((item) => item.destination));

  for (const forbidden of ['users', 'networks', 'sites', 'packages', 'database']) {
    assert.equal(destinations.has(forbidden), false, `${forbidden} leaked into Site navigation`);
  }

  assert.equal(siteAdminNavigation.every((item) => item.href === '/admin' || /^\/admin\/(?!network(?:\/|$)|platform(?:\/|$))/.test(item.href)), true);
});

test('does not expose Platform-only tools or the Networks collection in Network administration', () => {
  const destinations = new Set(networkAdminNavigation.map((item) => item.destination));

  for (const forbidden of ['networks', 'packages', 'database']) {
    assert.equal(destinations.has(forbidden), false, `${forbidden} leaked into Network navigation`);
  }

  assert.equal(networkAdminNavigation.every((item) => item.href === '/admin/network' || item.href.startsWith('/admin/network/')), true);
});

test('keeps every Platform destination below the Platform namespace', () => {
  assert.equal(platformAdminNavigation.every((item) => item.href === '/admin/platform' || item.href.startsWith('/admin/platform/')), true);
});
