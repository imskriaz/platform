import type { AdminAsset } from '@platform/api-client';
import { validateContractSchema } from '@platform/api-client/validation';
import { isSafeThemeUrl } from '@platform/ui/theme-url';

export type PageImageSelection = Readonly<{ src: string; alt: string; decorative: false }>;

export function pageImageSelection(asset: unknown): PageImageSelection {
  validateContractSchema('AdminAsset', asset);
  const image = asset as AdminAsset;
  if (image.status !== 'active' || image.kind !== 'image' || !isSafeThemeUrl(image.content_url)) {
    throw new TypeError('Choose an available image.');
  }
  return { src: image.content_url, alt: image.alt_text, decorative: false };
}
