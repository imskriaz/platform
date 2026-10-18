import { parseBlockStyle, type BlockStyle } from './block-style.ts';
import { THEME_LAYOUT_VIEWPORTS } from './theme-layout.ts';

export const BLOCK_METADATA_LIMITS = Object.freeze({ nameCharacters: 80, bytes: 4096 });
export type BlockMetadata = {
  name?: string;
  style?: BlockStyle;
  lock?: { move: boolean; remove: boolean };
  visibility?: Record<typeof THEME_LAYOUT_VIEWPORTS[number], boolean>;
};

/** Core authoring and visibility settings stay outside Plugin-owned content. */
export function parseBlockMetadata(value: unknown): BlockMetadata {
  object(value, ['name', 'lock', 'visibility', 'style']);
  const result: BlockMetadata = {};
  if (Object.hasOwn(value, 'name')) {
    if (typeof value.name !== 'string' || !value.name || value.name.length > BLOCK_METADATA_LIMITS.nameCharacters * 2 || value.name !== value.name.trim()
      || Array.from(value.name).length > BLOCK_METADATA_LIMITS.nameCharacters || /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(value.name)) invalid();
    result.name = value.name;
  }
  if (Object.hasOwn(value, 'lock')) {
    object(value.lock, ['move', 'remove'], true);
    if (typeof value.lock.move !== 'boolean' || typeof value.lock.remove !== 'boolean') invalid();
    result.lock = { move: value.lock.move, remove: value.lock.remove };
  }
  if (Object.hasOwn(value, 'visibility')) {
    const visibility = value.visibility;
    object(visibility, THEME_LAYOUT_VIEWPORTS, true);
    if (THEME_LAYOUT_VIEWPORTS.some((viewport) => typeof visibility[viewport] !== 'boolean')) invalid();
    result.visibility = { mobile: visibility.mobile as boolean, tablet: visibility.tablet as boolean, desktop: visibility.desktop as boolean };
  }
  if (Object.hasOwn(value, 'style')) result.style = parseBlockStyle(value.style);
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > BLOCK_METADATA_LIMITS.bytes) invalid();
  return result;
}

function invalid(): never { throw new TypeError('The block metadata is invalid.'); }
function object(value: unknown, keys: readonly string[], complete = false): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== null && Object.getPrototypeOf(prototype) !== null) invalid();
  const ownKeys = Reflect.ownKeys(value);
  if (ownKeys.length > keys.length || ownKeys.some((key) => typeof key !== 'string' || !keys.includes(key)
    || !Object.getOwnPropertyDescriptor(value, key)?.enumerable || !('value' in Object.getOwnPropertyDescriptor(value, key)!))
    || complete && keys.some((key) => !Object.hasOwn(value, key))) invalid();
}
