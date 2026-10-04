import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const fieldsURL = new URL('./SiteConfigurationFields.tsx', import.meta.url);
const aliasesURL = new URL('./SiteURLAliasesEditor.tsx', import.meta.url);
const iconControlURL = new URL('./SiteIconControl.tsx', import.meta.url);

test('derives the Site form from the generated configuration type', async () => {
  const source = await readFile(fieldsURL, 'utf8');

  assert.match(source, /type SiteConfigurationInput/);
  for (const field of [
    'name', 'url', 'url_aliases', 'url_redirects', 'tagline', 'administration_email', 'phone', 'status',
    'locale', 'timezone', 'date_format', 'icon_asset_id',
  ]) {
    assert.match(source, new RegExp(field));
  }
  assert.match(source, /<SiteURLAliasesEditor/);
  assert.match(source, /SiteIconControl/);
  const iconSource = await readFile(iconControlURL, 'utf8');
  assert.match(iconSource, /Use as Site Icon/);
  assert.match(iconSource, /Current Site Icon/);
});

test('orders the compact identity fields and leaves presentation to themes', async () => {
  const source = await readFile(fieldsURL, 'utf8');
  const icon = source.indexOf('<SiteIconControl');
  const siteName = source.indexOf('siteConfigurationFields.name');
  const tagline = source.indexOf('siteConfigurationFields.tagline');
  const email = source.indexOf('siteConfigurationFields.administration_email');
  const phone = source.indexOf('siteConfigurationFields.phone');
  const language = source.indexOf('siteConfigurationFields.locale');
  const timezone = source.indexOf('siteConfigurationFields.timezone');
  const aliases = source.indexOf('<SiteURLAliasesEditor');
  const status = source.indexOf('siteConfigurationFields.status');
  const dateFormat = source.indexOf('siteConfigurationFields.date_format');

  assert.ok(icon < siteName);
  assert.ok(siteName < tagline);
  assert.ok(tagline < email);
  assert.ok(email < phone);
  assert.ok(phone < language);
  assert.ok(language < timezone);
  assert.ok(timezone < aliases);
  assert.ok(status < dateFormat);
  assert.ok(dateFormat < aliases);
  assert.match(source, /<AdminFormControl/);
  assert.match(source, /siteConfigurationFields/);
  assert.doesNotMatch(source, /label="Site experience"/);
  assert.doesNotMatch(source, /surface:/);
  assert.doesNotMatch(source, /access_mode|Site access/i);
});

test('places the editable Site Icon beside the identity fields', async () => {
  const source = await readFile(fieldsURL, 'utf8');

  assert.match(source, /iconEditable = false/);
  assert.match(source, /iconURL !== undefined/);
  assert.match(source, /onChange=\{iconEditable \?/);
  assert.match(source, /sm:col-span-2/);
  assert.match(source, /sm:col-span-10/);
});

test('uses one unified half-width Site status control', async () => {
  const source = await readFile(fieldsURL, 'utf8');
  assert.match(source, /publicStatusOptions/);
  assert.match(source, /siteStatusOptions/);
  assert.match(source, /<AdminFormControl/);
  assert.match(source, /<TabsTrigger value="address">/);
});

test('passes canonical edit authority to the unified Address editor', async () => {
  const source = await readFile(fieldsURL, 'utf8');

  assert.match(source, /showCanonicalURL = true/);
  assert.match(source, /primaryEditable=\{showCanonicalURL\}/);
  assert.match(source, /protectedURL=\{protectedURL\}/);
});

test('bounds URL aliases to the API limit', async () => {
  const source = await readFile(aliasesURL, 'utf8');

  assert.match(source, /MAX_URL_ALIASES = 20/);
  assert.match(source, /alternateCount >= MAX_URL_ALIASES/);
});


test('retains inactive required inputs and reveals invalid fields while persisting tab navigation', async () => {
  const source = await readFile(fieldsURL, 'utf8');
  assert.equal((source.match(/<TabsContent forceMount/g) ?? []).length, 2);
  assert.match(source, /onInvalidCapture/);
  assert.match(source, /flushSync/);
  assert.match(source, /control\.focus\(\)/);
  assert.match(source, /site-section/);
  assert.match(source, /useSearchParams/);
});
