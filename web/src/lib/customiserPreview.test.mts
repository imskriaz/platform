import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCustomiserPreview } from './customiserPreview.ts';
import { themeResponsiveStyle } from './siteDesignSystem.ts';
import { emptyThemeLayout } from '@platform/extensions/theme-layout';
import { testSiteDesignSystem } from '../../../api/src/testing/site-design-system.mts';

const layout = { ...emptyThemeLayout(), theme_key: 'twentytwentyfive', theme_version: '1.0.0', responsive: [{ viewport: 'mobile' as const, page_gutter: 12, header_height: 50, content_width: null, navigation_width: null }] };
const preview = { kind: 'platform.customiser.preview', version: 2, channel: 'channel', site_id: '4', site_name: 'Site', tagline: 'Site tagline', icon_asset_id: null, appearance_mode: 'system',
  page_settings: { homepage_mode: 'latest_posts', homepage_post_id: null, posts_post_id: null, privacy_policy_post_id: null, cover_asset_id: null },
  design_system: testSiteDesignSystem, navigation_items: [], widgets: [], theme_layout: layout };
test('accepts only the owning bounded typed preview channel and rejects partial/malformed/executable payloads', () => {
  assert.ok(parseCustomiserPreview(preview, 'channel'));
  assert.equal(parseCustomiserPreview(preview, 'foreign'), null);
  for (const bad of [null, { ...preview, kind: 'other' }, { ...preview, site_id: 4 }, { ...preview, site_name: 'x'.repeat(161) },
    { ...preview, version: 1 }, { ...preview, tagline: undefined }, { ...preview, tagline: 'x'.repeat(241) },
    { ...preview, icon_asset_id: '9223372036854775808' }, { ...preview, icon_asset_id: 'javascript:alert(1)' },
    { ...preview, appearance_mode: 'custom' }, { ...preview, page_settings: null }, { ...preview, page_settings: {} },
    { ...preview, page_settings: { ...preview.page_settings, homepage_mode: 'page' } },
    { ...preview, page_settings: { ...preview.page_settings, homepage_post_id: '4' } },
    { ...preview, page_settings: { ...preview.page_settings, homepage_mode: 'page', homepage_post_id: '4', posts_post_id: '4' } },
    { ...preview, page_settings: { ...preview.page_settings, cover_asset_id: 'foreign' } },
    { ...preview, page_settings: { ...preview.page_settings, body_markdown: 'private admin body' } },
    { ...preview, widgets: 'bad' }, { ...preview, widgets: Array(101).fill({}) }, { ...preview, theme_layout: null },
    { ...preview, design_system: { ...preview.design_system, body_font: 'url(evil)' } },
    { ...preview, design_system: { ...preview.design_system, page_gutter: NaN } },
    { ...preview, design_system: { ...preview.design_system, primary_color: 'url(https://evil)' } },
    { ...preview, design_system: { ...preview.design_system, body_font: 'unsupported' } },
    { ...preview, design_system: { ...preview.design_system, header_height: '60' } },
    { ...preview, design_system: { ...preview.design_system, extra_color: '#000000' } },
    { ...preview, design_system: { body_font: 'system' } },
    { ...preview, widgets: [{ placement_id: '11111111-1111-4111-8111-111111111111', widget_key: 'core.important', sidebar_id: 'footer.column.4', position: 0, visible: true, source_post_id: 'foreign', source_client_id: 'block' }] },
  ]) assert.equal(parseCustomiserPreview(bad, 'channel'), null);
});
test('responsive overrides remain typed, scoped to the saved Theme release and omit inherited values', () => {
  assert.deepEqual(themeResponsiveStyle(layout, 'twentytwentyfive', '1.0.0'), { '--site-mobile-page-gutter': '12px', '--site-mobile-header-height': '50px' });
  assert.equal(themeResponsiveStyle(layout, 'other', '1.0.0'), undefined);
  assert.equal(themeResponsiveStyle(layout, 'twentytwentyfive', '2.0.0'), undefined);
  assert.throws(() => themeResponsiveStyle({ ...layout, responsive: [{ ...layout.responsive[0], page_gutter: 0 }] }, 'twentytwentyfive', '1.0.0'));
});

test('accepts the declared maximum placements with retained full-length area and source identities', () => {
  const maximum = { ...preview,
    navigation_items: Array.from({ length: 200 }, (_, position) => ({ item_key: `core.${'a'.repeat(150)}-${position}`, location_id: 'a'.repeat(100), position, visible: true })),
    widgets: Array.from({ length: 100 }, (_, position) => ({ placement_id: `00000000-0000-4000-8000-${String(position).padStart(12, '0')}`,
      widget_key: `core.${'a'.repeat(150)}-${position}`, sidebar_id: 'a'.repeat(100), position, visible: true, source_post_id: '1', source_client_id: 'a'.repeat(100) })),
  };
  assert.ok(JSON.stringify(maximum).length > 100_000);
  assert.ok(parseCustomiserPreview(maximum, 'channel'));
  assert.equal(parseCustomiserPreview({ ...maximum, navigation_items: [...maximum.navigation_items, maximum.navigation_items[0]] }, 'channel'), null);
  assert.equal(parseCustomiserPreview({ ...maximum, widgets: [...maximum.widgets.slice(1), maximum.widgets[1]] }, 'channel'), null);
});
