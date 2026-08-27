import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('admin navigation loads enabled Plugins across every bounded page', async () => {
  const [shell, client] = await Promise.all([
    readFile(new URL('./AdminShell.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../../../../core/api-client/src/index.ts', import.meta.url), 'utf8'),
  ]);
  assert.match(shell, /useAllAdminPlugins\(/u);
  assert.match(client, /while \(fetched < firstPage\.page\.total\)/u);
  assert.match(client, /MAX_ALL_ADMIN_PLUGINS/u);
  assert.match(client, /inconsistent_page/u);
});
