import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  createSiteExtensionPackage,
  createSiteExtensionRegistry,
  composeSiteNavigation,
  SITE_EXTENSION_API_VERSION,
} from './site-theme.ts';

const Component = () => null;

test('keeps contribution error boundaries on the React client boundary', () => {
  const source = readFileSync(new URL('./site-extension-renderer.tsx', import.meta.url), 'utf8');
  assert.match(source, /^"use client";/u);
  assert.match(source, /class ContributionBoundary extends React\.Component/u);
});

test('orders namespaced regions and admin menus by their declared priority', () => {
  const registry = createSiteExtensionRegistry([
    {
      key: 'forms',
      apiVersion: SITE_EXTENSION_API_VERSION,
      regions: [
        { key: 'forms.late', region: 'content.after', priority: 20, render: Component },
        { key: 'forms.early', region: 'content.after', priority: 5, render: Component },
      ],
      adminMenus: [
        { key: 'forms.forms', area: 'site', page_title: 'Forms', menu_title: 'Forms', capability: 'forms.definitions', menu_slug: 'forms', href: '/admin/forms', position: 90 },
      ],
      shortcodes: [{ tag: 'forms.registration', render: Component }],
      navigation: [{ key: 'forms.forms', href: '/forms', label: 'Forms', slot: 'network', surfaces: ['member'], priority: 20 }],
    },
  ]);

  assert.deepEqual(registry.regions('content.after').map(({ key }) => key), ['forms.early', 'forms.late']);
  assert.deepEqual(registry.adminMenus('site').map(({ key }) => key), ['forms.forms']);
  assert.equal(registry.shortcode('forms.registration')?.tag, 'forms.registration');
  assert.deepEqual(registry.navigation('member').map(({ key }) => key), ['forms.forms']);
  assert.deepEqual(registry.navigation('public'), []);
});

test('rejects unowned contributions, duplicate registrations, and unsupported versions', () => {
  assert.throws(() => createSiteExtensionRegistry([{
    key: 'forms', apiVersion: SITE_EXTENSION_API_VERSION,
    regions: [{ key: 'other.banner', region: 'wp_footer', render: Component }],
  }]), /must be owned/u);
  assert.throws(() => createSiteExtensionRegistry([
    { key: 'forms', apiVersion: SITE_EXTENSION_API_VERSION },
    { key: 'forms', apiVersion: SITE_EXTENSION_API_VERSION },
  ]), /registered more than once/u);
  assert.throws(() => createSiteExtensionRegistry([{
    key: 'forms', apiVersion: SITE_EXTENSION_API_VERSION + 1,
  }]), /unsupported extension API/u);
});

test('builds a WordPress-shaped package registrar for menus, widgets, and shortcodes', () => {
  const extension = createSiteExtensionPackage('forms', (api) => {
    api.add_menu_page('Forms', 'Forms', 'forms.definitions', 'forms');
    api.wp_register_sidebar_widget({ key: 'forms.widget', sidebarId: 'member.right', render: Component });
    api.add_shortcode({ tag: 'forms.registration', render: Component });
    api.add_navigation_item({ key: 'forms.forms', href: '/forms', label: 'Forms', slot: 'network', surfaces: ['member'] });
    assert.equal(api.remove_shortcode('forms.missing'), false);
    api.add_shortcode({ tag: 'forms.removed', render: Component });
    assert.equal(api.remove_shortcode('forms.removed'), true);
  });
  const registry = createSiteExtensionRegistry([extension]);
  assert.equal(registry.adminMenus('site')[0].key, 'forms.forms');
  assert.equal(registry.widgets('member.right')[0].key, 'forms.widget');
  assert.equal(registry.shortcode('forms.registration')?.tag, 'forms.registration');
  assert.equal(registry.navigation('member')[0].key, 'forms.forms');
});

test('composes package destinations below Core parents without exposing every destination at the top level', () => {
  const navigation = composeSiteNavigation(
    [{ key: 'core.network', href: '/directory', label: 'Network', slot: 'network', surfaces: ['member'] }],
    [
      { key: 'forms.forms', parentKey: 'core.network', href: '/forms', label: 'Forms', slot: 'network', surfaces: ['member'], priority: 20 },
      { key: 'forms.special', href: '/forms/membership', label: 'Membership', slot: 'special', surfaces: ['member'] },
    ],
    'member',
  );

  assert.deepEqual(navigation.map(({ key }) => key), ['core.network', 'forms.special']);
  assert.deepEqual(navigation[0].children.map(({ key }) => key), ['forms.forms']);
});

test('rejects unsafe, duplicate, missing-parent, cyclic, and over-deep navigation', () => {
  const root = { key: 'core.network', href: '/directory', label: 'Network', slot: 'network', surfaces: ['member'] };
  assert.throws(() => composeSiteNavigation([root], [{ key: 'forms.bad', href: '//outside.test', label: 'Bad', slot: 'network', surfaces: ['member'] }], 'member'), /invalid Site path/u);
  assert.throws(() => composeSiteNavigation([root], [{ ...root, label: 'Duplicate' }], 'member'), /more than once/u);
  assert.throws(() => composeSiteNavigation([root], [{ key: 'forms.missing', parentKey: 'other.parent', href: '/forms', label: 'Forms', slot: 'network', surfaces: ['member'] }], 'member'), /unknown parent/u);
  assert.throws(() => composeSiteNavigation([], [
    { key: 'forms.one', parentKey: 'forms.two', href: '/one', label: 'One', slot: 'network', surfaces: ['member'] },
    { key: 'forms.two', parentKey: 'forms.one', href: '/two', label: 'Two', slot: 'network', surfaces: ['member'] },
  ], 'member'), /cycle/u);
  assert.throws(() => composeSiteNavigation([root], [
    { key: 'forms.child', parentKey: 'core.network', href: '/child', label: 'Child', slot: 'network', surfaces: ['member'] },
    { key: 'forms.grandchild', parentKey: 'forms.child', href: '/grandchild', label: 'Grandchild', slot: 'network', surfaces: ['member'] },
  ], 'member'), /navigation depth/u);
});
