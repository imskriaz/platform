import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeNetworkSettings, normalizePermalinkSettings, normalizeSiteSettings, permalinkRevision } from './validation.ts';

test('normalizes valid network settings', () => {
    assert.deepEqual(normalizeNetworkSettings({ network_name: ' Alumni ', locale: 'en', timezone: 'UTC' }), {
      network_name: 'Alumni', locale: 'en', timezone: 'UTC',
    });
});

test('rejects invalid network settings', () => {
    assert.throws(() => normalizeNetworkSettings({ network_name: '', locale: 'en US', timezone: 'UTC' }));
    assert.throws(() => normalizeNetworkSettings({ network_name: 'Alumni', locale: 'en', timezone: 'bad zone' }));
});

test('normalizes site text but preserves nullable icon', () => {
    assert.deepEqual(normalizeSiteSettings({
      site_title: ' Site ', tagline: ' Welcome ', administration_email: '', primary_locale: 'en-US',
      timezone: 'UTC', date_format: 'F j, Y', icon_asset_id: null,
    }), {
      site_title: 'Site', tagline: 'Welcome', administration_email: '', primary_locale: 'en-US',
      timezone: 'UTC', date_format: 'F j, Y', icon_asset_id: null,
    });
});

test('rejects invalid email and asset identifiers', () => {
    const base = { site_title: 'Site', tagline: '', administration_email: 'bad', primary_locale: 'en', timezone: 'UTC', date_format: 'F j, Y', icon_asset_id: null };
    assert.throws(() => normalizeSiteSettings(base));
    assert.throws(() => normalizeSiteSettings({ ...base, administration_email: 'a@example.com', icon_asset_id: '0' }));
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
