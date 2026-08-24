import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const fieldsURL = new URL('./SiteConfigurationFields.tsx', import.meta.url);
const aliasesURL = new URL('./SiteURLAliasesEditor.tsx', import.meta.url);

test('derives the Site form from the generated configuration type', async () => {
  const source = await readFile(fieldsURL, 'utf8');

  assert.match(source, /type SiteConfigurationInput/);
  for (const field of [
    'name', 'url', 'url_aliases', 'tagline', 'administration_email', 'phone', 'status',
    'locale', 'timezone', 'date_format', 'icon_asset_id',
  ]) {
    assert.match(source, new RegExp(field));
  }
  assert.match(source, /<SiteURLAliasesEditor/);
  assert.match(source, /Site Icon/);
  assert.match(source, /favicon/);
  assert.match(source, /root Site Icon/);
});

test('orders the compact identity fields and leaves presentation to themes', async () => {
  const source = await readFile(fieldsURL, 'utf8');
  const fieldSource = (label: string) => {
    const labelIndex = source.indexOf(`label="${label}"`);
    return source.slice(source.lastIndexOf('<SiteField', labelIndex), source.indexOf('/>', labelIndex));
  };

  const siteName = source.indexOf('label="Site name"');
  const tagline = source.indexOf('label="Tagline"');
  const email = source.indexOf('label="Administration email"');
  const phone = source.indexOf('label="Site phone number"');
  const language = source.indexOf('Primary Language');
  const timezone = source.indexOf('Time Zone');
  const aliases = source.indexOf('<SiteURLAliasesEditor');
  const status = source.indexOf('<SiteStatusSelect');
  const dateFormat = source.indexOf('label="Date format"');

  assert.ok(siteName < tagline);
  assert.ok(tagline < email);
  assert.ok(email < phone);
  assert.ok(phone < language);
  assert.ok(language < timezone);
  assert.ok(timezone < aliases);
  assert.ok(aliases < status);
  assert.ok(status < dateFormat);
  assert.match(fieldSource('Site name'), /fullWidth/);
  assert.match(fieldSource('Tagline'), /fullWidth/);
  assert.doesNotMatch(fieldSource('Administration email'), /fullWidth/);
  assert.doesNotMatch(fieldSource('Site phone number'), /fullWidth/);
  assert.match(source, /<PrimaryLanguageSelect/);
  assert.match(source, /<TimeZoneSelect/);
  assert.doesNotMatch(source, /label="Site experience"/);
  assert.doesNotMatch(source, /surface:/);
  assert.doesNotMatch(source, /access_mode|Site access/i);
});

test('uses one unified half-width Site status control', async () => {
  const source = await readFile(fieldsURL, 'utf8');
  const statusControl = source.slice(
    source.indexOf('function SiteStatusSelect'),
    source.indexOf('function SiteField'),
  );

  assert.match(source, /<option value="public">Public<\/option>/);
  assert.match(source, /<option value="private">Private<\/option>/);
  assert.match(source, /<option disabled=\{rootSite\} value="inactive">Inactive<\/option>/);
  assert.match(source, /<option disabled=\{rootSite\} value="archived">Archived<\/option>/);
  assert.match(source, /permanent root Site must remain public or private/);
  assert.doesNotMatch(statusControl, /sm:col-span-2/);
});

test('can hide the canonical URL without changing the configuration value', async () => {
  const source = await readFile(fieldsURL, 'utf8');

  assert.match(source, /showCanonicalURL = true/);
  assert.match(source, /\{showCanonicalURL && \(/);
  assert.match(source, /label="Canonical Site URL"/);
});

test('bounds URL aliases to the API limit', async () => {
  const source = await readFile(aliasesURL, 'utf8');

  assert.match(source, /MAX_URL_ALIASES = 20/);
  assert.match(source, /aliases\.length >= MAX_URL_ALIASES/);
});
