import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./NetworkSettingsWorkspace.tsx', import.meta.url);

test('saves Network settings with their current revision', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /networkSettingsInput\(draft\)/u);
  assert.match(source, /networkSettingsChanged\(draft, settings\.data\)/u);
});

test('offers an explicit latest-settings recovery after a revision conflict', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /isNetworkSettingsRevisionConflict\(update\.error\)/u);
  assert.match(source, /await settings\.refetch\(\)/u);
  assert.match(source, /Load latest settings/u);
  assert.match(source, /changed in another session/u);
});
