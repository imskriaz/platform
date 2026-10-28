import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./SiteSettingsTabs.tsx', import.meta.url);

test('covers the WordPress-parity Site settings inventory with scoped navigation links', async () => {
  const source = await readFile(sourceURL, 'utf8');
  for (const section of ['general', 'writing', 'reading', 'discussion', 'media', 'permalinks', 'privacy', 'language']) {
    assert.match(source, new RegExp(`key: '${section}'`, 'u'));
  }
  assert.match(source, /<Tabs value=\{value\} onValueChange=\{\(\) => undefined\} aria-label=\{__\('Site settings sections'\)\}/u);
  assert.match(source, /<TabsTrigger asChild/);
  assert.match(source, /<SiteLink href=\{section\.path\} aria-current=\{value === section\.key \? 'page' : undefined\}/u);
  assert.doesNotMatch(source, /TabsContent|useNavigate|role="tab/u);
});
