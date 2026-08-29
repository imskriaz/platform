import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(
  new URL('../db/migrations/00050_site_alias_resolution.sql', import.meta.url),
  'utf8',
);

test('Site aliases project their own exact URL into tenant resolution', () => {
  const aliasBranch = migration.split('UNION ALL')[1] ?? '';
  assert.match(aliasBranch, /SELECT alias\.value_text::VARCHAR\(2300\) AS url/u);
  assert.match(aliasBranch, /site_url_origin\(alias\.value_text\)/u);
  assert.match(aliasBranch, /site_url_path_prefix\(alias\.value_text\)/u);
  assert.doesNotMatch(aliasBranch, /SELECT site\.url/u);
});
