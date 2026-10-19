import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ASSET_PICKER_TABS,
  DEFAULT_ASSET_PICKER_RESTRICTIONS,
  assetPickerAccept,
  assetPickerCanEdit,
  assetPickerErrorMessage,
  assetPickerQuery,
  assetPickerPage,
  assetPickerPreview,
  normalizeAssetPickerSearch,
  selectedAssetPickerItem,
  validateAssetPickerFile,
} from './AssetPickerModel.ts';

test('local image previews reuse unchanged data and release URLs on edit, removal and repeated cleanup', (t) => {
  const created: Blob[] = [], revoked: string[] = [];
  t.mock.method(URL, 'createObjectURL', (data: Blob) => { created.push(data); return `blob:preview-${created.length}`; });
  t.mock.method(URL, 'revokeObjectURL', (url: string) => revoked.push(url));
  const preview = assetPickerPreview();
  const original = new Blob(['original'], { type: 'image/png' });
  const cropped = new Blob(['cropped'], { type: 'image/png' });
  assert.equal(preview(), undefined);
  assert.equal(preview(original), 'blob:preview-1');
  assert.equal(preview(original), 'blob:preview-1');
  assert.equal(created.length, 1);
  assert.equal(preview(cropped), 'blob:preview-2');
  assert.deepEqual(revoked, ['blob:preview-1']);
  assert.equal(preview(), undefined);
  assert.equal(preview(), undefined);
  assert.deepEqual(revoked, ['blob:preview-1', 'blob:preview-2']);
  assert.equal(preview(new Blob(['video'], { type: 'video/mp4' })), undefined);
  assert.equal(created.length, 2);
  assert.equal(preview(original), 'blob:preview-3');
  preview();
  assert.deepEqual(revoked, ['blob:preview-1', 'blob:preview-2', 'blob:preview-3']);
});

test('keeps the shared picker tabs in the familiar upload then library order', () => {
  assert.deepEqual(ASSET_PICKER_TABS, [
    { id: 'upload', label: 'Upload files' },
    { id: 'library', label: 'Media Library' },
  ]);
});

test('publishes one reusable image input contract matching the asset service', () => {
  assert.equal(DEFAULT_ASSET_PICKER_RESTRICTIONS.maxFileSize, 10 * 1024 * 1024);
  assert.equal(DEFAULT_ASSET_PICKER_RESTRICTIONS.pageSize, 50);
  assert.equal(DEFAULT_ASSET_PICKER_RESTRICTIONS.maxSearchLength, 120);
  assert.equal(
    assetPickerAccept(),
    '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp',
  );
});

test('validates supported image uploads before making a request', () => {
  assert.equal(
    validateAssetPickerFile({ name: 'portrait.PNG', type: 'image/png', size: 2_048 }),
    null,
  );
  assert.equal(
    validateAssetPickerFile({ name: 'portrait.png', type: '', size: 2_048 }),
    null,
  );
  assert.equal(
    validateAssetPickerFile({ name: 'portrait.svg', type: 'image/svg+xml', size: 2_048 }),
    'Choose a JPEG, PNG, or WebP image.',
  );
  assert.equal(
    validateAssetPickerFile({ name: 'portrait.png', type: 'image/png', size: 0 }),
    'Choose an image that is not empty.',
  );
  assert.equal(
    validateAssetPickerFile({
      name: 'portrait.webp',
      type: 'image/webp',
      size: DEFAULT_ASSET_PICKER_RESTRICTIONS.maxFileSize + 1,
    }),
    'Choose an image no larger than 10 MB.',
  );
});

test('allows lossless editor operations only for formats the editor can safely output', () => {
  assert.equal(assetPickerCanEdit({ type: 'image/jpeg' }), true);
  assert.equal(assetPickerCanEdit({ type: 'image/png' }), true);
  assert.equal(assetPickerCanEdit({ type: 'image/webp' }), true);
  assert.equal(assetPickerCanEdit({ type: 'image/gif' }), false);
});

test('normalizes bounded search and resets callers to the first result page', () => {
  const longSearch = `  ${'😀'.repeat(121)}  `;

  assert.equal(Array.from(normalizeAssetPickerSearch(longSearch)).length, 120);
  assert.deepEqual(assetPickerQuery('  alumni portrait  ', 51), {
    kind: 'image',
    status: 'active',
    search: 'alumni portrait',
    limit: 50,
    offset: 50,
  });
  assert.equal(assetPickerQuery('new search', 0).offset, 0);
  assert.deepEqual(assetPickerQuery('   ', 0), {
    kind: 'image',
    status: 'active',
    limit: 50,
    offset: 0,
  });
});

test('uses the canonical video filter without changing image-picker defaults', () => {
  assert.equal(assetPickerQuery('', 0).kind, 'image');
  assert.equal(assetPickerQuery('', 0, 'video').kind, 'video');
  assert.equal(assetPickerErrorMessage({ code: 'unsupported_file' }, 'upload', 'video'), 'Choose an MP4 or WebM video.');
  assert.equal(assetPickerErrorMessage({ code: 'unsupported_file' }, 'upload', 'media'), 'Choose a JPEG, PNG, WebP, MP4, or WebM file.');
});

test('selects an item only when it is present in the loaded Media Library page', () => {
  const items = [
    { id: 'asset-1', name: 'First' },
    { id: 'asset-2', name: 'Second' },
  ];

  assert.equal(selectedAssetPickerItem(items, 'asset-2')?.name, 'Second');
  assert.equal(selectedAssetPickerItem(items, 'missing'), undefined);
  assert.equal(selectedAssetPickerItem(items, null), undefined);
});

test('keeps offset pagination bounded and reports accessible item positions', () => {
  assert.deepEqual(assetPickerPage(0, 0, 50), {
    first: 0,
    last: 0,
    previousOffset: null,
    nextOffset: null,
  });
  assert.deepEqual(assetPickerPage(50, 121, 50), {
    first: 51,
    last: 100,
    previousOffset: 0,
    nextOffset: 100,
  });
  assert.deepEqual(assetPickerPage(500, 121, 50), {
    first: 101,
    last: 121,
    previousOffset: 50,
    nextOffset: null,
  });
});

test('maps dependency failures to safe task-oriented picker messages', () => {
  assert.equal(
    assetPickerErrorMessage({ status: 400, code: 'unsupported_file', message: 'raw' }, 'upload'),
    'Choose a JPEG, PNG, or WebP image.',
  );
  assert.equal(
    assetPickerErrorMessage({ status: 413, message: 'proxy details' }, 'upload'),
    'Choose an image no larger than 10 MB.',
  );
  assert.equal(
    assetPickerErrorMessage(new Error('database details'), 'library'),
    'The Media Library could not be loaded. Try again.',
  );
  assert.equal(
    assetPickerErrorMessage({ status: 403, message: 'policy details' }, 'library'),
    'Your access changed. Close this window and try again.',
  );
});
