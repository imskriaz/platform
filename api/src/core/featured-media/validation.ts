import {
  FeaturedMediaAssetError,
  InvalidFeaturedMediaInputError,
} from './errors.ts';
import type {
  FeaturedMediaAssetRecord,
  NormalizedFeaturedMediaInput,
  ReplaceFeaturedMediaInput,
} from './types.ts';

export const MAXIMUM_FEATURED_MEDIA_ITEMS = 50;
const MAXIMUM_CAPTION_LENGTH = 1_000;
const REVISION = /^[A-Za-z0-9_-]{43}$/u;
const IDENTIFIER = /^[1-9][0-9]*$/u;

export function normalizeFeaturedMediaInput(input: ReplaceFeaturedMediaInput): NormalizedFeaturedMediaInput {
  if (!input || !['single', 'gallery', 'slideshow'].includes(input.presentation_mode)) {
    throw new InvalidFeaturedMediaInputError('Featured media presentation is invalid.');
  }
  if (input.revision !== null && (typeof input.revision !== 'string' || !REVISION.test(input.revision))) {
    throw new InvalidFeaturedMediaInputError('Featured media revision is invalid.');
  }
  if (!Array.isArray(input.items) || input.items.length === 0 || input.items.length > MAXIMUM_FEATURED_MEDIA_ITEMS) {
    throw new InvalidFeaturedMediaInputError('Featured media items exceed their bound.');
  }
  if (input.presentation_mode === 'single' && input.items.length !== 1) {
    throw new InvalidFeaturedMediaInputError('Single featured media requires exactly one item.');
  }
  if (input.presentation_mode !== 'single' && input.items.length < 2) {
    throw new InvalidFeaturedMediaInputError('Gallery and slideshow featured media require at least two items.');
  }
  const assetIds = new Set<string>();
  const items = input.items.map((item, sortOrder) => {
    if (!item || !IDENTIFIER.test(item.asset_id) || assetIds.has(item.asset_id)) {
      throw new InvalidFeaturedMediaInputError('Featured media asset identifiers must be unique and valid.');
    }
    assetIds.add(item.asset_id);
    if (item.poster_asset_id !== null && !IDENTIFIER.test(item.poster_asset_id)) {
      throw new InvalidFeaturedMediaInputError('Featured media poster identifier is invalid.');
    }
    if (item.poster_asset_id === item.asset_id) {
      throw new InvalidFeaturedMediaInputError('Featured media poster must be a different asset.');
    }
    if (typeof item.caption !== 'string') throw new InvalidFeaturedMediaInputError('Featured media caption is invalid.');
    const caption = item.caption.trim();
    if ([...caption].length > MAXIMUM_CAPTION_LENGTH || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(caption)) {
      throw new InvalidFeaturedMediaInputError('Featured media caption is invalid.');
    }
    const focalPoint = normalizeFocalPoint(item.focal_point);
    return {
      asset_id: item.asset_id,
      poster_asset_id: item.poster_asset_id,
      caption,
      focal_point: focalPoint,
      sort_order: sortOrder,
    };
  });
  return { revision: input.revision, presentation_mode: input.presentation_mode, items };
}

export function validateFeaturedMediaAssets(
  input: NormalizedFeaturedMediaInput,
  assets: ReadonlyMap<string, FeaturedMediaAssetRecord>,
): void {
  for (const item of input.items) {
    const asset = assets.get(item.asset_id);
    if (!asset || (!asset.mime_type.startsWith('image/') && !isVideo(asset.mime_type))) {
      throw new FeaturedMediaAssetError('Featured media requires an active Site image or video.');
    }
    if (item.poster_asset_id === null) continue;
    const poster = assets.get(item.poster_asset_id);
    if (!isVideo(asset.mime_type) || !poster?.mime_type.startsWith('image/')) {
      throw new FeaturedMediaAssetError('A video poster requires an active Site image.');
    }
  }
}

export function validateFeaturedMediaRevision(revision: string): void {
  if (typeof revision !== 'string' || !REVISION.test(revision)) {
    throw new InvalidFeaturedMediaInputError('Featured media revision is invalid.');
  }
}

function normalizeFocalPoint(value: { x: number; y: number } | null): { x: number; y: number } | null {
  if (value === null) return null;
  if (!value || typeof value !== 'object' || !Number.isFinite(value.x) || !Number.isFinite(value.y)
      || value.x < 0 || value.x > 1 || value.y < 0 || value.y > 1) {
    throw new InvalidFeaturedMediaInputError('Featured media focal point is invalid.');
  }
  return { x: value.x, y: value.y };
}

function isVideo(mimeType: string): boolean {
  return mimeType === 'video/mp4' || mimeType === 'video/webm';
}
