import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const settingsURL = new URL('./PlatformSettingsWorkspace.tsx', import.meta.url);
const shellURL = new URL('./AdminShell.tsx', import.meta.url);

test('points Platform identity changes to the primary Site editor', async () => {
  const source = await readFile(settingsURL, 'utf8');

  assert.match(source, /\/admin\/platform\/sites/);
  assert.match(source, /saved address/);
  assert.doesNotMatch(source, /cannot be changed/);
});

test('continues to derive Platform navigation from the administration environment', async () => {
  const source = await readFile(shellURL, 'utf8');

  assert.match(source, /environment\.platform_url/);
  assert.match(source, /isPlatformNetwork\(sites, environment\.platform_url\)/);
});
