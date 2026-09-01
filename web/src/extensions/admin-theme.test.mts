import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('Admin Theme web adapter delegates resolution to the canonical Core contract', async () => {
  const source = await readFile(new URL('./admin-theme.tsx', import.meta.url), 'utf8');
  assert.match(source, /createAdminThemeRegistry/u);
  assert.match(source, /createWebAdminThemeRegistry/u);
  assert.match(source, /createInstalledAdminThemeRegistry/u);
  assert.match(source, /resolveAdminTheme/u);
  assert.match(source, /AdminThemeProvider/u);
  assert.match(source, /useAdminTheme/u);
  assert.match(source, /coreAdminThemeRegistry/u);
  assert.match(source, /data-admin-slot/u);
  assert.match(source, /fallbackReason/u);
  assert.doesNotMatch(source, /bg-\[/u);
  assert.doesNotMatch(source, /#[0-9a-f]{3,8}/iu);
});
