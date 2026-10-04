import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { changeSiteAddress, siteAddresses, usedSiteAddress } from './SiteAddressModel.ts';

const value = { url: 'https://example.org', url_aliases: ['https://local.org/community', 'https://extra.org'], url_redirects: ['https://old.org'] };

test('fills the Address tab with shared controls and conditionally hides protected deletion', async () => {
  const source = await readFile(new URL('./SiteURLAliasesEditor.tsx', import.meta.url), 'utf8');
  assert.match(source, /col-span-12 grid min-w-0/);
  assert.match(source, /sm:col-span-8/);
  assert.match(source, /AdminFormControl/);
  assert.match(source, /addressTypeField/);
  assert.match(source, /row\.type !== 'primary' && !protectedRow/);
  assert.match(source, /alternateCount >= MAX_URL_ALIASES/);
  assert.doesNotMatch(source, /useState|<select/);
});

test('persists address type transitions and preserves exactly one primary', () => {
  const redirected = changeSiteAddress(value, 2, { type: 'redirect' });
  assert.deepEqual(redirected.url_aliases, ['https://local.org/community']);
  assert.deepEqual(redirected.url_redirects, ['https://extra.org', 'https://old.org']);
  const primary = changeSiteAddress(value, 3, { type: 'primary' });
  assert.equal(primary.url, 'https://old.org');
  assert.ok(primary.url_aliases.includes(value.url));
  assert.deepEqual(primary.url_redirects, []);
  assert.equal(siteAddresses(primary).filter((row) => row.type === 'primary').length, 1);
  assert.equal(changeSiteAddress(value, 0, { type: 'alias' }), value);
  assert.equal(changeSiteAddress(value, 0, null), value);
});

test('protects the browser address using origin and the most specific path prefix', () => {
  const addresses = { url: 'https://local.org', url_aliases: ['https://local.org/community', 'https://local.org/community/nested'], url_redirects: [] };
  assert.equal(usedSiteAddress(addresses, 'https://local.org/community/admin/sites?view=all'), addresses.url_aliases[0]);
  assert.equal(usedSiteAddress(addresses, 'https://local.org/community/nested/admin'), addresses.url_aliases[1]);
  assert.equal(usedSiteAddress(addresses, 'https://local.org/community-other/admin'), addresses.url);
  assert.equal(usedSiteAddress(addresses, 'http://local.org/community/admin'), undefined);
  assert.equal(usedSiteAddress(addresses, 'https://local.org:444/community/admin'), undefined);
  assert.equal(usedSiteAddress(addresses, 'malformed'), undefined);
  assert.equal(usedSiteAddress({ ...addresses, url_aliases: ['malformed'] }, 'https://local.org/admin'), addresses.url);
});

test('rejects editing, deleting, or changing the type of the current address', () => {
  const protectedURL = value.url_aliases[0];
  for (const change of [null, { url: 'https://changed.org' }, { type: 'redirect' as const }, { type: 'primary' as const }]) {
    assert.equal(changeSiteAddress(value, 1, change, protectedURL), value);
  }
  assert.equal(changeSiteAddress(value, 2, { type: 'primary' }, value.url), value);
  assert.equal(changeSiteAddress(value, 2, { type: 'primary' }, undefined, false), value);
  assert.equal(changeSiteAddress(value, 0, { url: 'https://changed.org' }, undefined, false), value);
  assert.equal(changeSiteAddress(value, 99, null), value);
});

test('allows removing and editing unused addresses without touching the original value', () => {
  const changed = changeSiteAddress(value, 2, { url: 'https://changed.org' }, value.url_aliases[0]);
  assert.equal(changed.url_aliases[1], 'https://changed.org');
  assert.equal(value.url_aliases[1], 'https://extra.org');
  assert.deepEqual(changeSiteAddress(value, 3, null).url_redirects, []);
  const blank = { ...value, url_aliases: [''] };
  assert.equal(changeSiteAddress(blank, 1, { type: 'primary' }), blank);
});


test('restores row focus after type changes and deletion without interfering with URL typing', async () => {
  const source = await readFile(new URL('./SiteURLAliasesEditor.tsx', import.meta.url), 'utf8');
  assert.match(source, /flushSync\(\(\) => onChange\(next\)\)/);
  assert.match(source, /if \(next === value\) return/);
  assert.match(source, /if \(disabled \|\| !editor\.current\) return/);
  assert.match(source, /row\.dataset\.siteAddress === address\.url/);
  assert.match(source, /select:not\(:disabled\)/);
  assert.match(source, /input:not\(:disabled\)/);
  assert.match(source, /control \?\? addButton\.current/);
  assert.match(source, /onChange=\{\(url\) => onChange\(changeSiteAddress/);
  assert.doesNotMatch(source, /document\.querySelector/);
});
