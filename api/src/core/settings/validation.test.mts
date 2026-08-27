import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeNetworkSettings, normalizePermalinkSettings, normalizeSiteSettings, permalinkRevision } from './validation.ts';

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
});
