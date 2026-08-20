import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const layoutURL = new URL('./layout.tsx', import.meta.url);

test('uses the resolved Site Icon as the favicon', async () => {
  const source = await readFile(layoutURL, 'utf8');

  assert.match(source, /icons: site\?\.site_icon_url/);
  assert.match(source, /icon: site\.site_icon_url/);
  assert.match(source, /shortcut: site\.site_icon_url/);
  assert.doesNotMatch(source, /network_icon/);
  assert.doesNotMatch(source, /network_logo/);
});
