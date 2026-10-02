import assert from 'node:assert/strict';
import test from 'node:test';
import { behaviorRevision, normalizeBehavior, normalizeNetworkSettings, normalizePermalinkSettings, normalizePresentation, normalizeSiteSettings, permalinkRevision, presentationRevision } from './validation.ts';

test('normalizes valid revision-safe network settings', () => {
    assert.deepEqual(normalizeNetworkSettings({ network_name: ' Alumni ', phone: ' +8801712345678 ', locale: 'en', timezone: 'UTC', revision: '12' }), {
      network_name: 'Alumni', phone: '+8801712345678', locale: 'en', timezone: 'UTC', revision: '12',
    });
});

test('rejects invalid network settings', () => {
    const valid = { network_name: 'Alumni', phone: '', locale: 'en', timezone: 'UTC', revision: '1' };
    assert.throws(() => normalizeNetworkSettings({ ...valid, network_name: '', locale: 'en US' }));
    assert.throws(() => normalizeNetworkSettings({ ...valid, phone: '01712345678' }));
    assert.throws(() => normalizeNetworkSettings({ ...valid, timezone: 'bad zone' }));
    assert.throws(() => normalizeNetworkSettings({ ...valid, revision: '0' }));
    assert.throws(() => normalizeNetworkSettings({ ...valid, revision: '9223372036854775808' }));
});

test('normalizes site text but preserves nullable icon', () => {
    assert.deepEqual(normalizeSiteSettings({
      site_title: ' Site ', tagline: ' Welcome ', administration_email: '', phone: ' +8801712345678 ',
      status: 'private', primary_locale: 'en-US',
      language_paths: [{ locale: 'bn', path_segment: '/BD/' }],
      timezone: 'UTC', date_format: 'F j, Y', icon_asset_id: null,
      browser_locale_fallback: true,
    }), {
      site_title: 'Site', tagline: 'Welcome', administration_email: '', phone: '+8801712345678',
      status: 'private', primary_locale: 'en-US', browser_locale_fallback: true,
      language_paths: [{ locale: 'bn', path_segment: 'bd' }],
      timezone: 'UTC', date_format: 'F j, Y', icon_asset_id: null,
    });
});

test('rejects invalid Site settings', () => {
    const base = { site_title: 'Site', tagline: '', administration_email: 'bad', phone: '', status: 'private' as const, primary_locale: 'en', language_paths: [], timezone: 'UTC', date_format: 'F j, Y', icon_asset_id: null };
    assert.throws(() => normalizeSiteSettings(base));
    assert.throws(() => normalizeSiteSettings({ ...base, administration_email: 'a@example.com', icon_asset_id: '0' }));
    assert.throws(() => normalizeSiteSettings({ ...base, administration_email: 'a@example.com', phone: '12345' }));
    assert.throws(() => normalizeSiteSettings({ ...base, administration_email: 'a@example.com', status: 'inactive' as never }));
    assert.throws(() => normalizeSiteSettings({ ...base, administration_email: 'a@example.com', language_paths: [{ locale: 'en', path_segment: 'english' }] }));
    assert.throws(() => normalizeSiteSettings({ ...base, administration_email: 'a@example.com', language_paths: [{ locale: 'bn', path_segment: 'same' }, { locale: 'fr', path_segment: 'same' }] }));
});

test('normalizes retry-safe permalink settings and computes a stable revision', () => {
  const input = normalizePermalinkSettings({
    structure: '/%year%//%postname%/', category_base: '/News/', tag_base: '', revision: 'A'.repeat(43),
  });
  assert.deepEqual(input, {
    structure: '/%year%/%postname%/', category_base: 'news', tag_base: '', revision: 'A'.repeat(43),
  });
  assert.match(permalinkRevision(input), /^[A-Za-z0-9_-]{43}$/u);
  assert.deepEqual(normalizePermalinkSettings({ structure: '', category_base: '', tag_base: '', revision: 'A'.repeat(43) }).structure, '');
  assert.throws(() => normalizePermalinkSettings({ structure: '', category_base: 'search', tag_base: '', revision: 'A'.repeat(43) }));
  assert.throws(() => normalizePermalinkSettings({ structure: '', category_base: 'topics', tag_base: 'topics', revision: 'A'.repeat(43) }));
});

test('normalizes bounded presentation placements and requires a Page for static home', () => {
  const input = normalizePresentation({
    homepage_mode: 'page', homepage_post_id: '12', revision: 'A'.repeat(43),
    cover_asset_id: '7', posts_post_id: '13', privacy_policy_post_id: '14',
    navigation_items: [{ item_key: 'core.home', location_id: 'primary', position: 0, visible: true }],
    widgets: [{ placement_id: '11111111-1111-4111-8111-111111111111', widget_key: 'core.important', sidebar_id: 'member.right', position: 0, visible: false, source_post_id: null, source_client_id: null }],
  });
  assert.equal(input.homepage_post_id, '12');
  assert.match(presentationRevision({ ...input, archive_bases: { category: 'category', tag: 'tag', author: 'author', search: 'search' } }), /^[A-Za-z0-9_-]{43}$/u);
  assert.throws(() => normalizePresentation({ ...input, homepage_post_id: null }));
  assert.throws(() => normalizePresentation({ ...input, navigation_items: [...input.navigation_items, input.navigation_items[0]] }));
  assert.throws(() => normalizePresentation({ ...input, posts_post_id: '12' }));
});

test('widget instances use strict canonical identities, paired content locators and unique bounded area positions', () => {
  const widget = { placement_id: '11111111-1111-4111-8111-111111111111', widget_key: 'core.important', sidebar_id: 'member.right',
    position: 0, visible: true, source_post_id: null, source_client_id: null };
  const input = { homepage_mode: 'latest_posts' as const, homepage_post_id: null, cover_asset_id: null, posts_post_id: null,
    privacy_policy_post_id: null, revision: 'A'.repeat(43), navigation_items: [], widgets: [widget] };
  const repeated = { ...widget, placement_id: '22222222-2222-4222-8222-222222222222', position: 1 };
  assert.equal(normalizePresentation({ ...input, widgets: [widget, repeated] }).widgets.length, 2);
  for (const change of [{ placement_id: '00000000-0000-0000-0000-000000000000' },
    { source_post_id: '12' }, { source_client_id: 'block' }, { source_post_id: '12', source_client_id: '../block' }, { position: 100 }]) {
    assert.throws(() => normalizePresentation({ ...input, widgets: [{ ...widget, ...change }] }));
  }
  assert.throws(() => normalizePresentation({ ...input, widgets: [{ ...widget, placement_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'.toUpperCase() }] }));
  assert.throws(() => normalizePresentation({ ...input, widgets: [widget, widget] }));
  assert.throws(() => normalizePresentation({ ...input, widgets: [widget, { ...repeated, position: 0 }] }));
});

test('normalizes typed Site behavior and rejects unsupported values', () => {
  const input = normalizeBehavior({ time_format: ' H:i ', week_starts_on: 1, default_post_category_term_id: '3', default_post_format: 'standard', posts_per_page: 10, search_engine_visibility: true, comments_enabled: true, comment_thread_depth: 5, revision: 'A'.repeat(43) });
  assert.equal(input.time_format, 'H:i');
  const { revision: _revision, ...value } = input;
  void _revision;
  assert.match(behaviorRevision(value), /^[A-Za-z0-9_-]{43}$/u);
  assert.throws(() => normalizeBehavior({ ...input, posts_per_page: 101 }));
  assert.throws(() => normalizeBehavior({ ...input, comment_thread_depth: 9 }));
  assert.throws(() => normalizeBehavior({ ...input, default_post_format: 'unsupported' as never }));
});
