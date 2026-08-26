import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./AssetPickerDialog.tsx', import.meta.url), 'utf8');
const styles = await readFile(new URL('../../app/globals.css', import.meta.url), 'utf8');

test('keeps upload review in the modal and makes image editing optional', () => {
  assert.match(source, /kind !== 'video'\) next\.use\(ImageEditor/u);
  assert.doesNotMatch(source, /autoOpen=/u);
  assert.match(source, /height=\{file \? 420 : 320\}/u);
  assert.match(source, /chosen \? `\$\{__\('Selected'\)\}: \$\{chosen\.file_name\}`/u);
});

test('offers upload and Media Library in one compact asset picker', () => {
  assert.match(source, /max-w-\[1480px\] rounded-md/u);
  assert.match(source, /h-\[calc\(100dvh-1rem\)\] max-h-\[760px\]/u);
  assert.match(source, /__\('Choose'\).*kind === 'media'.*__\('source'\)/u);
  assert.match(source, /kind === 'media' \? libraryKind : kind/u);
  assert.match(source, /<option value="image">\{__\('Images'\)\}<\/option>/u);
  assert.match(source, /<option value="video">\{__\('Videos'\)\}<\/option>/u);
  assert.match(
    styles,
    /\.asset-picker-dashboard \.uppy-Dashboard-AddFiles,[\s\S]*\.uppy-Dashboard-dropFilesHereHint \{[\s\S]*border: 0 !important;/u,
  );
});
