import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adminPath,
  adminDestinationPlugin,
  createNetworkAdminNavigation,
  createPlatformAdminNavigation,
  createSiteAdminNavigation,
  groupAdminNavigation,
  networkAdminNavigation,
  navigationDestinationLabel,
  navigationItemIsActive,
  platformAdminNavigation,
  siteAdminNavigation,
} from './adminNavigation.ts';
import type { PostTypeDefinition } from '@platform/api-client';
import type { PluginApplicationDescriptor } from '@platform/api-client';

test('packaged PostTypes discover canonical generic routes and their owner catalog without application screens', () => {
  const type: PostTypeDefinition={key:'sample.note',owner:'sample',text_domain:'sample',capability_key:'sample.notes',labels:{name:'Notes',singular_name:'Note',add_new_item:'Add note',edit_item:'Edit note',view_item:'View note',search_items:'Search notes',not_found:'No notes'},public:true,hierarchical:false,rewrite_base:'sample-notes',editor_features:['title'],taxonomies:[],menu_order:20,show_ui:true,show_in_menu:true};
  const navigation=createSiteAdminNavigation([type], []);
  const item=navigation.find((candidate)=>candidate.postType===type.key);
  assert.equal(item?.href,'/admin/posts?post_type=sample.note');
  assert.equal(item?.textDomain,'sample');
  assert.equal(item?.submenu?.[0]?.href,'/admin/posts/new?post_type=sample.note');
  assert.equal(createSiteAdminNavigation([],[]).some((candidate)=>candidate.postType===type.key),false);
});

test('installed declarative applications contribute owner-scoped menu routes without compiled code', () => {
  const descriptor = { plugin_key: 'sample-tools', text_domain: 'sample-tools', version: '1.0.0', activation_generation: '9', application: { label: 'Sample tools' } } as PluginApplicationDescriptor;
  const items = createSiteAdminNavigation([], [], [descriptor]);
  const item = items.find((candidate) => candidate.destination === 'extension:sample-tools');
  assert.equal(item?.href, '/admin/extensions/sample-tools');
  assert.equal(item?.label, 'Sample tools');
  assert.equal(navigationItemIsActive(item!, 'extension:sample-tools'), true);
  assert.equal(navigationItemIsActive(item!, 'extension:other-tools'), false);
  assert.equal(createSiteAdminNavigation([], [], []).some((candidate) => candidate.destination === 'extension:sample-tools'), false);
});

type NavigationItem = (typeof siteAdminNavigation)[number];

const expectedSiteNavigation = [
  ['Dashboard', '/admin', []],
  ['Posts', '/admin/posts', [
    ['Add New', '/admin/posts/new'],
    ['Categories', '/admin/posts/categories'],
    ['Tags', '/admin/posts/tags'],
  ]],
  ['Pages', '/admin/pages', []],
  ['Forms', '/admin/forms', []],
  ['Media', '/admin/media', []],
  ['Comments', '/admin/comments', []],
  ['Users', '/admin/users', []],
  ['Roles', '/admin/roles', []],
  ['Plugins', '/admin/plugins', []],
  ['Themes', '/admin/themes', []],
  ['Languages', '/admin/languages', []],
  ['Post Types', '/admin/post-types', []],
  ['Post Fields', '/admin/post-fields', []],
  ['Connections', '/admin/connections', []],
  ['Settings', '/admin/settings', [
    ['Writing', '/admin/settings/writing'],
    ['Reading', '/admin/settings/reading'],
    ['Discussion', '/admin/settings/discussion'],
    ['Media', '/admin/settings/media'],
    ['Privacy', '/admin/settings/privacy'],
    ['Language', '/admin/settings/language'],
    ['Permalinks', '/admin/settings/permalinks'],
  ]],
] as const;

const expectedNetworkNavigation = [
  ['Dashboard', '/admin/network', []],
  ['Sites', '/admin/network/sites', []],
  ['Plugins', '/admin/network/plugins', []],
  ['Themes', '/admin/network/themes', []],
  ['Languages', '/admin/network/languages', []],
  ['Users', '/admin/network/users', []],
  ['Roles', '/admin/network/roles', []],
  ['Types', '/admin/network/member-types', []],
  ['Fields', '/admin/network/profile-fields', []],
  ['Plans', '/admin/network/membership-plans', []],
  ['Memberships', '/admin/network/memberships', []],
  ['Settings', '/admin/network/settings', [
    ['Notification delivery', '/admin/network/settings/notifications'],
  ]],
] as const;

const expectedPlatformNavigation = [
  ['Dashboard', '/admin/platform', []],
  ['Networks', '/admin/platform/networks', [['Add Network', '/admin/platform/networks?action=add']]],
  ['Sites', '/admin/platform/sites', []],
  ['Plugins', '/admin/platform/plugins', []],
  ['Themes', '/admin/platform/themes', []],
  ['Languages', '/admin/platform/languages', []],
  ['Users', '/admin/platform/users', []],
  ['Roles', '/admin/platform/roles', []],
  ['Types', '/admin/platform/member-types', []],
  ['Fields', '/admin/platform/profile-fields', []],
  ['Subscription', '/admin/platform/network-subscriptions', []],
  ['Task Queue', '/admin/platform/tasks', []],
  ['Database', '/admin/platform/database', []],
  ['Settings', '/admin/platform/settings', [
    ['Notification delivery', '/admin/platform/settings/notifications'],
  ]],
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
  assert.equal(adminPath('site', 'plugins'), '/admin/plugins');
  assert.equal(adminPath('site', 'themes'), '/admin/themes');
  assert.equal(adminPath('site', 'languages'), '/admin/languages');
  assert.equal(navigationDestinationLabel(siteAdminNavigation, 'forms'), 'Forms');
  assert.equal(navigationDestinationLabel(siteAdminNavigation, 'customiser'), undefined);
  assert.equal(navigationDestinationLabel(siteAdminNavigation, 'roles'), 'Roles');
  assert.equal(navigationDestinationLabel(siteAdminNavigation, 'settings'), 'Settings');

  const settings = siteAdminNavigation.find((item) => item.destination === 'settings');
  assert.ok(settings);
  assert.equal(navigationItemIsActive(settings, 'roles'), false);
});

test('groups every administration scope below the primary navigation limit', () => {
  for (const navigation of [siteAdminNavigation, networkAdminNavigation, platformAdminNavigation]) {
    assert.ok(groupAdminNavigation(navigation).length <= 7);
  }
});

test('separates Profiles and plugin-owned Membership work from People', () => {
  const networkGroups = groupAdminNavigation(networkAdminNavigation);
  assert.deepEqual(networkGroups.map((group) => [
    group.label,
    group.items.map((item) => item.label),
  ]), [
    [undefined, ['Dashboard']],
    ['Network', ['Sites']],
    ['Extend', ['Plugins', 'Themes', 'Languages']],
    ['People', ['Users', 'Roles']],
    ['Profiles', ['Types', 'Fields']],
    ['Membership', ['Plans', 'Memberships']],
    ['Operations', ['Settings']],
  ]);

  const platformProfiles = groupAdminNavigation(platformAdminNavigation)
    .find((group) => group.label === 'Profiles');
  assert.deepEqual(platformProfiles?.items.map((item) => item.label), ['Types', 'Fields']);
});

test('shows Memberships only while the Network plugin is active', () => {
  const destinations = (enabled: boolean) => createNetworkAdminNavigation(true, enabled).flatMap((item) => [
    item.destination,
  ]);
  assert.equal(destinations(false).includes('memberships'), false);
  assert.equal(destinations(false).includes('membership-plans'), false);
  assert.equal(destinations(true).includes('memberships'), true);
  assert.equal(
    groupAdminNavigation(createNetworkAdminNavigation(true, false))
      .some((group) => group.label === 'Membership'),
    false,
  );
});

test('shows Profiles only while the Profile plugin is active at each supported scope', () => {
  const networkDestinations = (enabled: boolean) => createNetworkAdminNavigation(enabled, true)
    .map((item) => item.destination);
  const platformDestinations = (enabled: boolean) => createPlatformAdminNavigation(enabled)
    .map((item) => item.destination);

  for (const destinations of [networkDestinations(false), platformDestinations(false)]) {
    assert.equal(destinations.includes('member-types'), false);
    assert.equal(destinations.includes('profile-fields'), false);
  }
  assert.equal(networkDestinations(true).includes('member-types'), true);
  assert.equal(platformDestinations(true).includes('profile-fields'), true);
  assert.equal(
    groupAdminNavigation(createNetworkAdminNavigation(false, true))
      .some((group) => group.label === 'Profiles'),
    false,
  );
  assert.equal(
    groupAdminNavigation(createPlatformAdminNavigation(false))
      .some((group) => group.label === 'Profiles'),
    false,
  );
});

test('declares one plugin owner for plugin-bound administration destinations', () => {
  assert.equal(adminDestinationPlugin('member-types'), 'profile');
  assert.equal(adminDestinationPlugin('profile-fields'), 'profile');
  assert.equal(adminDestinationPlugin('membership-plans'), 'memberships');
  assert.equal(adminDestinationPlugin('memberships'), 'memberships');
  assert.equal(adminDestinationPlugin('users'), undefined);
});

test('keeps Network administration in the Network namespace', () => {
  assert.deepEqual(navigationContract(networkAdminNavigation), expectedNetworkNavigation);
  assert.equal(adminPath('network', 'plugins'), '/admin/network/plugins');
  assert.equal(adminPath('network', 'themes'), '/admin/network/themes');
  assert.equal(adminPath('network', 'languages'), '/admin/network/languages');
});

test('keeps Platform administration on the configured Platform namespace', () => {
  assert.deepEqual(navigationContract(platformAdminNavigation), expectedPlatformNavigation);
  assert.equal(adminPath('platform', 'users'), '/admin/platform/users');
});

test('keeps submenus only when they contain a distinct connected destination', () => {
  for (const navigation of [siteAdminNavigation, networkAdminNavigation, platformAdminNavigation]) {
    assertUniqueNavigation(navigation);

    for (const item of navigation) {
      for (const child of item.submenu ?? []) {
        assert.match(child.label, /\S/);
        assert.match(child.href, /^\/admin(?:\/|$)/);
      }
      if (item.submenu) {
        assert.ok(item.submenu.some((child) => child.href !== item.href));
      }
    }
  }
});

test('exposes current-Network Users in Site administration without leaking Platform-only tools', () => {
  const destinations = new Set(siteAdminNavigation.flatMap((item) => [
    item.destination,
    ...(item.submenu?.flatMap((child) => child.destination ? [child.destination] : []) ?? []),
  ]));

  assert.equal(destinations.has('users'), true);
  assert.equal(destinations.has('customiser'), false);

  for (const forbidden of ['networks', 'sites', 'database']) {
    assert.equal(destinations.has(forbidden), false, `${forbidden} leaked into Site navigation`);
  }

  assert.equal(siteAdminNavigation.every((item) => item.href === '/admin' || /^\/admin\/(?!network(?:\/|$)|platform(?:\/|$))/.test(item.href)), true);
});

test('does not expose Platform-only tools or the Networks collection in Network administration', () => {
  const destinations = new Set(networkAdminNavigation.map((item) => item.destination));

  for (const forbidden of ['networks', 'database']) {
    assert.equal(destinations.has(forbidden), false, `${forbidden} leaked into Network navigation`);
  }

  assert.equal(networkAdminNavigation.every((item) => item.href === '/admin/network' || item.href.startsWith('/admin/network/')), true);
});

test('keeps every Platform destination below the Platform namespace', () => {
  assert.equal(platformAdminNavigation.every((item) => item.href === '/admin/platform' || item.href.startsWith('/admin/platform/')), true);
});

test('projects post-type menu controls into the Site shell', () => {
  const navigation = createSiteAdminNavigation([
    {
      key: 'event',
      owner: 'events',
      labels: {
        name: 'Events',
        singular_name: 'Event',
        add_new_item: 'Add Event',
        edit_item: 'Edit Event',
        view_item: 'View Event',
        search_items: 'Search Events',
        not_found: 'No events found',
      },
      public: true,
      hierarchical: false,
      show_ui: true,
      show_in_menu: true,
      menu_order: 15,
      menu_position: 15,
      menu_icon: 'dashicons-calendar',
      editor_features: ['title'],
      taxonomies: [],
      rewrite_base: 'events',
      capability_key: 'events.event',
    } satisfies PostTypeDefinition,
    {
      key: 'internal',
      owner: 'events',
      labels: {
        name: 'Internal',
        singular_name: 'Internal',
        add_new_item: 'Add Internal',
        edit_item: 'Edit Internal',
        view_item: 'View Internal',
        search_items: 'Search Internal',
        not_found: 'No internal items found',
      },
      public: false,
      hierarchical: false,
      show_ui: false,
      show_in_menu: false,
      menu_order: 20,
      editor_features: [],
      taxonomies: [],
      rewrite_base: '',
      capability_key: 'events.internal',
    } satisfies PostTypeDefinition,
  ]);
  const event = navigation.find((item) => item.postType === 'event');
  assert.ok(event);
  assert.equal(event.href, '/admin/posts?post_type=event');
  assert.equal(event.submenu?.[0]?.href, '/admin/posts/new?post_type=event');
  assert.equal(navigation.some((item) => item.postType === 'internal'), false);
  assert.equal(navigationItemIsActive(event, 'posts', 'event'), true);
  assert.equal(navigationDestinationLabel(navigation, 'posts', 'event'), 'Events');
});

test('shows extension menus only for effectively enabled plugins', () => {
  assert.equal(createSiteAdminNavigation([], []).some((item) => item.destination === 'forms'), false);
  assert.equal(createSiteAdminNavigation([], ['forms']).some((item) => item.destination === 'forms'), true);
});
