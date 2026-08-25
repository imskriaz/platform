import assert from 'node:assert/strict';
import test from 'node:test';
import { FeaturedMediaAssetError, InvalidFeaturedMediaInputError } from './errors.ts';
import { normalizeFeaturedMediaInput, validateFeaturedMediaAssets } from './validation.ts';

test('normalizes ordered gallery items and bounded focal points', () => {
  const input = normalizeFeaturedMediaInput({
    revision: null,
    presentation_mode: 'gallery',
    items: [
      { asset_id: '10', poster_asset_id: null, caption: ' First ', focal_point: { x: 0.25, y: 0.75 } },
      { asset_id: '11', poster_asset_id: null, caption: '', focal_point: null },
    ],
  });
  assert.deepEqual(input.items.map((item) => item.sort_order), [0, 1]);
  assert.equal(input.items[0]?.caption, 'First');
});

test('requires one single item and at least two gallery or slideshow items', () => {
  assert.throws(() => normalizeFeaturedMediaInput({
    revision: null,
    presentation_mode: 'single',
    items: [
      { asset_id: '10', poster_asset_id: null, caption: '', focal_point: null },
      { asset_id: '11', poster_asset_id: null, caption: '', focal_point: null },
    ],
  }), InvalidFeaturedMediaInputError);
  assert.throws(() => normalizeFeaturedMediaInput({
    revision: null,
    presentation_mode: 'slideshow',
    items: [{ asset_id: '10', poster_asset_id: null, caption: '', focal_point: null }],
  }), InvalidFeaturedMediaInputError);
});

test('accepts images and bounded video formats with image-only posters', () => {
  const input = normalizeFeaturedMediaInput({
    revision: null,
    presentation_mode: 'single',
    items: [{ asset_id: '10', poster_asset_id: '11', caption: '', focal_point: null }],
  });
  assert.doesNotThrow(() => validateFeaturedMediaAssets(input, new Map([
    ['10', { id: '10', mime_type: 'video/mp4', alt_text: '' }],
    ['11', { id: '11', mime_type: 'image/jpeg', alt_text: '' }],
  ])));
  assert.throws(() => validateFeaturedMediaAssets(input, new Map([
    ['10', { id: '10', mime_type: 'image/jpeg', alt_text: '' }],
    ['11', { id: '11', mime_type: 'video/webm', alt_text: '' }],
  ])), FeaturedMediaAssetError);
});
