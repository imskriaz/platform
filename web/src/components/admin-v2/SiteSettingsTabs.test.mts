import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./SiteSettingsTabs.tsx', import.meta.url);

test('covers the WordPress-parity Site settings inventory in one accessible tab list', async () => {
  const source = await readFile(sourceURL, 'utf8');
  for (const section of ['general', 'writing', 'reading', 'discussion', 'media', 'permalinks', 'privacy', 'language']) {
    assert.match(source, new RegExp(`key: '${section}'`, 'u'));
  }
  assert.match(source, /TabsList aria-label=\{__\('Site settings sections'\)\}/u);
  assert.match(source, /router\.push\(siteHref\(section\.path\)\)/u);
});
