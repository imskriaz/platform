import assert from 'node:assert/strict';
import test from 'node:test';
import type { AdminAsset } from '@platform/api-client';
import { pageImageSelection } from './PageMediaPickerModel.ts';

const image: AdminAsset = {
  id: '17', file_name: 'page.webp', mime_type: 'image/webp', kind: 'image',
  size_bytes: 1024, alt_text: 'A meaningful description', status: 'active',
  content_url: '/api/v1/assets/17/content', revision: 'A'.repeat(43),
  created_at: '2026-10-12T00:00:00Z', updated_at: '2026-10-12T00:00:00Z',
};

test('Page selection keeps only canonical image content without mutating the asset', () => {
  const frozen = Object.freeze({ ...image });
  assert.deepEqual(pageImageSelection(frozen), {
    src: image.content_url, alt: image.alt_text, decorative: false,
  });
  assert.deepEqual(pageImageSelection({ ...image, alt_text: '' }), {
    src: image.content_url, alt: '', decorative: false,
  });
  assert.equal(frozen.alt_text, image.alt_text);
});

test('deleted, non-image, malformed and foreign image URLs cannot enter Page content', () => {
  for (const invalid of [
    null, {}, { ...image, kind: 'video' }, { ...image, status: 'deleted' },
    { ...image, content_url: 'javascript:alert(1)' },
    { ...image, content_url: '//foreign.example/image.webp' },
    { ...image, content_url: 'https://foreign.example/image.webp' },
    { ...image, content_url: '/api/v1/assets/17/content?extra=1' },
    { ...image, alt_text: 'x'.repeat(501) },
    { ...image, revision: '' }, { ...image, extra: 'unsupported' },
  ]) assert.throws(() => pageImageSelection(invalid));
});
