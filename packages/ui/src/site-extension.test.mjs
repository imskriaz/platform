import assert from 'node:assert/strict';
import test from 'node:test';
import { createSiteExtensionPackage, createSiteExtensionRegistry } from './site-theme.ts';

const Component = () => null;

test('orders namespaced regions and admin menus by their declared priority', () => {
  const registry = createSiteExtensionRegistry([
    {
      key: 'forms',
      apiVersion: 1,
      regions: [
        { key: 'forms.late', region: 'content.after', priority: 20, render: Component },
        { key: 'forms.early', region: 'content.after', priority: 5, render: Component },
      ],
      adminMenus: [
        { key: 'forms.menu', area: 'site', pageTitle: 'Forms', menuTitle: 'Forms', slug: 'forms', href: '/admin/forms', position: 90 },
      ],
      shortcodes: [{ tag: 'forms.registration', render: Component }],
    },
  ]);

  assert.deepEqual(registry.regions('content.after').map(({ key }) => key), ['forms.early', 'forms.late']);
  assert.deepEqual(registry.adminMenus('site').map(({ key }) => key), ['forms.menu']);
  assert.equal(registry.shortcode('forms.registration')?.tag, 'forms.registration');
});

test('rejects unowned contributions, duplicate registrations, and unsupported versions', () => {
  assert.throws(() => createSiteExtensionRegistry([{
    key: 'forms', apiVersion: 1,
    regions: [{ key: 'other.banner', region: 'wp_footer', render: Component }],
  }]), /must be owned/u);
  assert.throws(() => createSiteExtensionRegistry([
    { key: 'forms', apiVersion: 1 },
    { key: 'forms', apiVersion: 1 },
  ]), /registered more than once/u);
  assert.throws(() => createSiteExtensionRegistry([{ key: 'forms', apiVersion: 2 }]), /unsupported extension API/u);
});

test('builds a WordPress-shaped package registrar for menus, widgets, and shortcodes', () => {
  const extension = createSiteExtensionPackage('forms', (api) => {
    api.add_menu_page({ key: 'forms.menu', area: 'site', pageTitle: 'Forms', menuTitle: 'Forms', slug: 'forms', href: '/admin/forms' });
    api.register_sidebar({ id: 'forms.sidebar', label: 'Forms sidebar' });
    api.wp_register_sidebar_widget({ key: 'forms.widget', sidebarId: 'forms.sidebar', render: Component });
    api.add_shortcode({ tag: 'forms.registration', render: Component });
    assert.equal(api.remove_shortcode('forms.missing'), false);
    api.add_shortcode({ tag: 'forms.removed', render: Component });
    assert.equal(api.remove_shortcode('forms.removed'), true);
  });
  const registry = createSiteExtensionRegistry([extension]);
  assert.equal(registry.adminMenus('site')[0].key, 'forms.menu');
  assert.equal(registry.widgets('forms.sidebar')[0].key, 'forms.widget');
  assert.equal(registry.shortcode('forms.registration')?.tag, 'forms.registration');
});
