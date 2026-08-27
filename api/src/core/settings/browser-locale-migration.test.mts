import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migrationURL = new URL('../../../db/migrations/00038_site_browser_locale.sql', import.meta.url);

test('publishes the typed Site browser-locale preference through tenant resolution', async () => {
  const sql = await readFile(migrationURL, 'utf8');
  assert.match(sql, /CREATE OR REPLACE VIEW active_site_resolution/u);
  assert.match(sql, /site\.default_locale AS primary_locale/u);
  assert.match(sql, /setting\.setting_key = 'browser_locale_fallback'/u);
  assert.match(sql, /setting\.value_kind = 'boolean'/u);
});
