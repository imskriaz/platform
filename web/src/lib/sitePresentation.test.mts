import assert from 'node:assert/strict';
import test from 'node:test';
import { configuredNavigation, configuredWidgetRegistry } from './sitePresentation.ts';

test('applies Site navigation visibility, location, and order', () => {
  const result = configuredNavigation([
    { key: 'core.home', href: '/', label: 'Home', slot: 'primary', surfaces: ['public'] },
    { key: 'core.news', href: '/news', label: 'News', slot: 'primary', surfaces: ['public'] },
  ], [
    { item_key: 'core.home', location_id: 'utility', position: 1, visible: true },
    { item_key: 'core.news', location_id: 'primary', position: 0, visible: false },
  ], ['primary', 'utility']);
  assert.deepEqual(result.map((item) => [item.key, item.slot]), [['core.home', 'utility']]);
});

test('renders only visible Widgets assigned to the requested Theme area', () => {
  const widgets = [
    { key: 'core.first', sidebarId: 'member.right', render: () => null },
    { key: 'core.second', sidebarId: 'member.right', render: () => null },
  ];
  const registry = {
    regions: () => [], adminMenus: () => [], shortcode: () => undefined, shortcodeTags: () => [], navigation: () => [], connections: () => [],
    widgets: () => widgets,
  };
  const configured = configuredWidgetRegistry(registry, [
    { placement_id: '11111111-1111-4111-8111-111111111111', widget_key: 'core.first', sidebar_id: 'member.right', position: 1, visible: true, source_post_id: null, source_client_id: null },
    { placement_id: '22222222-2222-4222-8222-222222222222', widget_key: 'core.second', sidebar_id: 'member.right', position: 0, visible: false, source_post_id: null, source_client_id: null },
  ]);
  assert.deepEqual(configured.widgets('member.right').map((widget) => widget.key), ['core.first']);
});
