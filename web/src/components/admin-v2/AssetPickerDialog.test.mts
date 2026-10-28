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
  assert.match(source, /max-w-\[1480px\]/u);
  assert.doesNotMatch(source.match(/className="asset-picker-dialog[^"]*"/u)?.[0] ?? '', /\brounded-/u);
  assert.match(source, /h-\[calc\(100dvh-1rem\)\] max-h-\[760px\]/u);
  assert.match(source, /__\('Choose'\).*kind === 'media'.*__\('source'\)/u);
  assert.match(source, /kind === 'media' \? libraryKind : kind/u);
  assert.match(source, /<option value="image">\{__\('Images'\)\}<\/option>/u);
  assert.match(source, /<option value="video">\{__\('Videos'\)\}<\/option>/u);
  assert.match(
    styles,
    /\.asset-picker-dashboard \.uppy-Dashboard-AddFiles,[\s\S]*\.uppy-Dashboard-dropFilesHereHint \{[\s\S]*border: 0 !important;/u,
  );
  assert.match(source, /DialogFooter className="min-w-0 flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between"/u);
  assert.match(source, /className="min-w-0 truncate text-xs text-\[var\(--text-secondary\)\] sm:flex-1" title=\{chosen\?\.file_name\}/u);
  assert.match(source, /className="flex min-w-0 flex-wrap justify-end gap-2 sm:shrink-0"/u);
  assert.match(source, /<Button type="button" variant="outline"/u);
});
