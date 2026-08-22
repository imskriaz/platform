import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./CustomiserWorkspace.tsx', import.meta.url);

test('provides accessible desktop, tablet, and mobile preview controls', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /aria-label="Preview size"/);
  assert.match(source, /label="Desktop preview"/);
  assert.match(source, /label="Tablet preview"/);
  assert.match(source, /label="Mobile preview"/);
  assert.match(source, /aria-pressed=\{active\}/);
  assert.match(source, /max-w-\[768px\]/);
  assert.match(source, /max-w-\[390px\]/);
});

test('preserves settings that the Customiser does not edit', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /phone: settings\.phone/);
  assert.match(source, /surface: settings\.surface/);
  assert.match(source, /access_mode: settings\.access_mode/);
});
