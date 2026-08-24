import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const workspaceURL = new URL('./SiteSettingsWorkspace.tsx', import.meta.url);

test('uses the unified public or private status in current-Site settings', async () => {
  const source = await readFile(workspaceURL, 'utf8');

  assert.match(source, /status: draft\.status/);
  assert.match(source, /<SettingsRow label="Status" htmlFor="site-status">/);
  assert.match(source, /<option value="public">Public<\/option>/);
  assert.match(source, /<option value="private">Private<\/option>/);
  assert.doesNotMatch(source, /value="inactive"|value="archived"/);
  assert.doesNotMatch(source, /access_mode|Site Access/);
});

test('tracks unified status when determining unsaved settings', async () => {
  const source = await readFile(workspaceURL, 'utf8');

  assert.match(source, /status: settings\.status/);
});
