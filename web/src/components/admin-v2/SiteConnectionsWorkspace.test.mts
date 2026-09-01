import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const workspaceURL = new URL('./SiteConnectionsWorkspace.tsx', import.meta.url);
const registryURL = new URL('../../extensions/registry.ts', import.meta.url);

test('discovers Site connections from active Plugins and keeps generic secrets out of Core', async () => {
  const [workspace, registry] = await Promise.all([readFile(workspaceURL, 'utf8'), readFile(registryURL, 'utf8')]);
  assert.match(workspace, /effectiveSiteExtensionRegistry\(/u);
  assert.match(workspace, /enabledPlugins\.data\?\.items/u);
  assert.match(workspace, /\)\.connections\(\)/u);
  assert.match(workspace, /No connection providers/u);
  assert.match(workspace, /Connection-capable Plugin|connection-capable Plugin/u);
  assert.doesNotMatch(workspace, /api[_ -]?key|credential.*input|type="password"/iu);
  assert.match(registry, /createSiteExtensionRegistry/u);
});
