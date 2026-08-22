import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const fieldsURL = new URL('./SiteConfigurationFields.tsx', import.meta.url);
const aliasesURL = new URL('./SiteURLAliasesEditor.tsx', import.meta.url);

test('derives the complete Site form from the generated configuration type', async () => {
  const source = await readFile(fieldsURL, 'utf8');

  assert.match(source, /type SiteConfigurationInput/);
  for (const field of [
    'name', 'url', 'url_aliases', 'tagline', 'administration_email', 'phone', 'surface', 'access_mode',
    'locale', 'timezone', 'date_format', 'icon_asset_id',
  ]) {
    assert.match(source, new RegExp(field));
  }
  assert.match(source, /<SiteURLAliasesEditor/);
  assert.match(source, /Site Icon/);
  assert.match(source, /favicon/);
  assert.match(source, /root Site Icon/);
});

test('bounds URL aliases to the API limit', async () => {
  const source = await readFile(aliasesURL, 'utf8');

  assert.match(source, /MAX_URL_ALIASES = 20/);
  assert.match(source, /aliases\.length >= MAX_URL_ALIASES/);
});
