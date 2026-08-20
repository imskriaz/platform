import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const settingsURL = new URL('./PlatformSettingsWorkspace.tsx', import.meta.url);
const shellURL = new URL('./AdminShell.tsx', import.meta.url);

test('keeps the deployment-managed Platform URL read-only', async () => {
  const source = await readFile(settingsURL, 'utf8');

  assert.match(source, /PLATFORM_URL/);
  assert.match(source, /cannot be changed here/);
  assert.doesNotMatch(source, /usePlatformSettings/);
  assert.doesNotMatch(source, /useUpdatePlatformSettings/);
  assert.doesNotMatch(source, /platform_url/);
  assert.doesNotMatch(source, /<Input/);
  assert.doesNotMatch(source, /Save changes/);
});

test('continues to derive Platform navigation from the administration environment', async () => {
  const source = await readFile(shellURL, 'utf8');

  assert.match(source, /environment\.platform_url/);
  assert.match(source, /isPlatformNetwork\(sites, environment\.platform_url\)/);
});
