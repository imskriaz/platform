import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const controlURL = new URL('./SiteIconControl.tsx', import.meta.url);

test('uses the shared Media Library picker for a square Site Icon', async () => {
  const source = await readFile(controlURL, 'utf8');

  assert.match(source, /<AssetPickerDialog/);
  assert.match(source, /aspectRatio: 1, outputWidth: 512, outputHeight: 512/);
  assert.match(source, /selectedID=\{iconAssetID\}/);
  assert.match(source, /onChange\(asset\.id\)/);
});

test('provides compact choose, change, and remove interactions', async () => {
  const source = await readFile(controlURL, 'utf8');

  assert.match(source, /max-w-24/);
  assert.match(source, /Change Site Icon/);
  assert.match(source, /Choose Site Icon/);
  assert.match(source, /Remove Site Icon/);
  assert.match(source, /onChange\(null\)/);
});
