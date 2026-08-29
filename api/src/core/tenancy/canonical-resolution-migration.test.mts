import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('keeps alias routing exact while projecting canonical Site identity', async () => {
  const source = await readFile(new URL('../../../db/migrations/00051_site_canonical_resolution.sql', import.meta.url), 'utf8');
  assert.match(source, /alias\.value_text::VARCHAR\(2300\) AS url/u);
  assert.match(source, /site\.url AS canonical_url/u);
  assert.match(source, /site_url_origin\(alias\.value_text\) AS origin/u);
});

