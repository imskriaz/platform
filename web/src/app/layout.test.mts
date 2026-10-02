import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const layoutURL = new URL('../server/document.ts', import.meta.url);

test('uses the resolved Site Icon as the favicon', async () => {
  const source = await readFile(layoutURL, 'utf8');

  assert.match(source, /site\.site_icon_url/);
  assert.match(source, /rel="icon" href="\$\{site\.site_icon_url \? escapeHtml\(site\.site_icon_url\) : 'data:,'\}/);
  assert.doesNotMatch(source, /network_icon/);
  assert.doesNotMatch(source, /network_logo/);
});
