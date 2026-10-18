import assert from 'node:assert/strict';
import test from 'node:test';
import { customiserContentTarget, customiserPreviewSelection, relocatePlacement, samePublishedSettings } from './customiser-placement.ts';

test('opens the selected semantic setting through surrounding Theme wrappers', () => {
  const target = (matches: Record<string, Record<string, string>>) => ({
    closest(selector: string) { return Object.hasOwn(matches, selector) ? { dataset: matches[selector] } : null; },
  }) as unknown as HTMLElement;
  const locations = [{ id: 'primary' }, { id: 'utility' }];
  const select = (matches: Record<string, Record<string, string>>) => customiserPreviewSelection(target(matches), locations, [{ id: 'header.primary' }]);
  assert.deepEqual(select({ '[data-site-brand]': { siteBrand: 'details' }, 'header,footer,[data-theme-part]': {} }), { section: 'identity', subsection: 'details' });
  assert.deepEqual(select({ '[data-site-brand]': { siteBrand: 'logo' } }), { section: 'identity', subsection: 'logo' });
  assert.deepEqual(select({ '[data-site-cover]': {}, '[data-site-page-setting]': {} }), { section: 'identity', subsection: 'cover' });
  assert.deepEqual(select({ '[data-site-page-setting]': { sitePageSetting: 'privacy' } }), { section: 'pages', subsection: 'display' });
  assert.deepEqual(select({ '[data-widget-area]': { widgetArea: 'footer.column.2' } }), { section: 'composition', subsection: 'footer.column.2' });
  assert.deepEqual(select({ '[data-site-navigation]': { siteNavigation: 'utility' }, 'header,footer,[data-theme-part]': {} }), { section: 'navigation', subsection: 'utility' });
  assert.deepEqual(select({ '[data-site-navigation]': { siteNavigation: 'retired' } }), { section: 'navigation', subsection: 'primary' });
  assert.deepEqual(select({ 'nav,[data-theme-part^="navigation."]': {}, 'header,footer,[data-theme-part]': {} }), { section: 'navigation', subsection: 'primary' });
  assert.deepEqual(select({ 'button,input,select,textarea,form': {} }), { section: 'style', subsection: 'controls' });
  assert.deepEqual(select({ 'header,footer,[data-theme-part]': {} }), { section: 'composition', subsection: 'parts' });
  assert.deepEqual(select({ article: {} }), { section: 'style', subsection: 'components' });
  assert.deepEqual(select({ 'h1,h2,h3,h4,p,span': {} }), { section: 'style', subsection: 'text' });
  assert.deepEqual(select({}), { section: 'style', subsection: 'layout' });
  assert.deepEqual(customiserPreviewSelection(target({ 'nav,[data-theme-part^="navigation."]': {} }), [], []), { section: 'navigation', subsection: null });
});

test('hands supported local public content to its canonical editor without trusting preview URLs', () => {
  const target = (dataset: Record<string, string>, matches: readonly string[] = []) => ({
    closest(selector: string) { return selector === '[data-site-post-id]' ? { dataset } : matches.includes(selector) ? { dataset: {} } : null; },
  }) as unknown as HTMLElement;
  const page = { sitePostId: '42', sitePostType: 'page', sitePostSiteId: '9', href: 'https://foreign.test/admin/pages/7' };
  assert.deepEqual(customiserContentTarget(target(page), '9'), { postId: '42', postType: 'page', href: '/admin/pages/42' });
  assert.deepEqual(customiserContentTarget(target({ ...page, sitePostType: 'post' }), '9'), { postId: '42', postType: 'post', href: '/admin/posts/42' });
  assert.deepEqual(customiserPreviewSelection(target(page, ['[data-site-page-setting]', 'h1,h2,h3,h4,p,span']), [], [], '9'), {
    section: 'content', subsection: '42', content: { postId: '42', postType: 'page', href: '/admin/pages/42' },
  }, 'Authored headings and bodies open content rather than surrounding Page presentation.');
  assert.deepEqual(customiserPreviewSelection(target(page, ['[data-widget-area]']), [], [{ id: 'header.primary' }], '9'), { section: 'composition', subsection: 'header.primary' }, 'Widget controls retain their owning placement.');
  for (const postId of ['', '0', '-1', '01', '4/../../admin', '4?edit=1', '4#fragment', '4\n', '9223372036854775808', '123456789012345678901234567890']) {
    assert.equal(customiserContentTarget(target({ ...page, sitePostId: postId }), '9'), null);
  }
  assert.equal(customiserContentTarget(target({ ...page, sitePostId: '9223372036854775807' }), '9')?.postId, '9223372036854775807');
  for (const changes of [{ sitePostSiteId: '10' }, { sitePostSiteId: '' }, { sitePostType: 'plugin.unknown' }, { sitePostType: '' }]) {
    assert.equal(customiserContentTarget(target({ ...page, ...changes }), '9'), null);
  }
  for (const siteID of [undefined, '', '0', '9/other', '9223372036854775808']) assert.equal(customiserContentTarget(target(page), siteID), null);
  assert.equal(customiserContentTarget({ closest: () => null } as unknown as HTMLElement, '9'), null);
});

test('reconciles an uncertain saved result by canonical identities rather than response array order', () => {
  const widget = { placement_id: '11111111-1111-4111-8111-111111111111', widget_key: 'core.important', sidebar_id: 'header.primary', position: 0, visible: true, source_post_id: null, source_client_id: null };
  const input = { site_title: 'Site', tagline: '', administration_email: '', phone: '', status: 'public' as const, primary_locale: 'en', language_paths: [], timezone: 'UTC', date_format: 'F j, Y', icon_asset_id: null,
    presentation: { homepage_mode: 'latest_posts' as const, homepage_post_id: null, cover_asset_id: null, posts_post_id: null, privacy_policy_post_id: null, revision: 'A'.repeat(43),
      navigation_items: [{ item_key: 'core.home', location_id: 'primary', position: 0, visible: true }, { item_key: 'core.directory', location_id: 'network', position: 0, visible: true }],
      widgets: [widget, { ...widget, placement_id: '22222222-2222-4222-8222-222222222222', sidebar_id: 'footer.column.4' }],
      theme_layout: { version: 1 as const, theme_key: 'twentytwentyfive', theme_version: '1.0.0', parts: [{ slot: 'header' as const, template_key: 'header.compact' }, { slot: 'footer' as const, template_key: 'footer.stacked' }], responsive: [] },
    } };
  const saved = { ...input, presentation: { ...input.presentation, revision: 'B'.repeat(43),
    widgets: [...input.presentation.widgets].reverse(), navigation_items: [...input.presentation.navigation_items].reverse(),
    theme_layout: { ...input.presentation.theme_layout, parts: [...input.presentation.theme_layout.parts].reverse() },
  } };
  assert.ok(samePublishedSettings(saved, input));
  assert.ok(!samePublishedSettings({ ...saved, site_title: 'Changed' }, input));
  assert.ok(!samePublishedSettings({ ...saved, presentation: { ...saved.presentation, widgets: saved.presentation.widgets.map((item) => ({ ...item, visible: false })) } }, input));
});

test('moves a reusable Theme placement and preserves missing contributions and source identity', () => {
  const placements = [
    { id: 'a', area: 'header', position: 5, source: 'post1', visible: true },
    { id: 'b', area: 'header', position: 8, source: 'post2', visible: false },
    { id: 'c', area: 'footer', position: 99, source: null, visible: true },
    { id: 'unknown', area: 'retired', position: 9, source: 'post3', visible: false },
  ];
  const moved = relocatePlacement(placements, 'id', 'a', 'area', 'footer', ['header', 'footer']);
  assert.deepEqual(moved.find(({ id }) => id === 'a'), { ...placements[0], area: 'footer', position: 1 });
  assert.equal(moved.find(({ id }) => id === 'b')?.position, 0);
  assert.deepEqual(moved.find(({ id }) => id === 'unknown'), { ...placements[3], position: 0 });
  assert.equal(placements[0].area, 'header');
  assert.deepEqual(relocatePlacement(moved, 'id', 'a', 'area', 'footer', ['footer']), moved);
  assert.deepEqual(relocatePlacement(moved, 'id', 'a', 'area', 'foreign', ['footer']), moved);
  assert.deepEqual(relocatePlacement(moved, 'id', 'missing', 'area', 'header', ['header']), moved);
});
