import { THEME_LAYOUT_VIEWPORTS } from './theme-layout.ts';

export const BLOCK_STYLE_OPTIONS = Object.freeze({
  align: Object.freeze(['start', 'center', 'end', 'wide', 'full'] as const),
  padding: Object.freeze(['none', 'component', 'section', 'gutter', 'card'] as const),
  margin: Object.freeze(['none', 'component', 'section', 'gutter', 'card'] as const),
  gap: Object.freeze(['none', 'component', 'section', 'gutter', 'card'] as const),
  typography: Object.freeze(['body', 'heading', 'mono'] as const),
  color: Object.freeze(['text', 'muted', 'primary', 'secondary', 'accent'] as const),
  background: Object.freeze(['none', 'background', 'surface', 'primary', 'secondary', 'accent'] as const),
  border: Object.freeze(['none', 'standard'] as const), radius: Object.freeze(['none', 'control', 'card'] as const), shadow: Object.freeze(['none', 'card'] as const),
} as const);
export type BlockStyleValues = { [Key in keyof typeof BLOCK_STYLE_OPTIONS]?: typeof BLOCK_STYLE_OPTIONS[Key][number] };
export type BlockStyle = BlockStyleValues & { responsive?: Partial<Record<typeof THEME_LAYOUT_VIEWPORTS[number], BlockStyleValues>> };
export const BLOCK_STYLE_LIMITS = Object.freeze({ bytes: 3072, clipboardBytes: 4096 });

function invalid(): never { throw new TypeError('The block style is invalid.'); }
function object(value: unknown, keys: readonly string[]): asserts value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== null && Object.getPrototypeOf(prototype) !== null) invalid();
  const ownKeys = Reflect.ownKeys(value);
  if (ownKeys.length > keys.length || ownKeys.some((key) => typeof key !== 'string' || !keys.includes(key)
    || !Object.getOwnPropertyDescriptor(value, key)?.enumerable || !('value' in Object.getOwnPropertyDescriptor(value, key)!))) invalid();
}
function values(value: unknown): BlockStyleValues {
  object(value, Object.keys(BLOCK_STYLE_OPTIONS));
  const result: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== 'string' || !(BLOCK_STYLE_OPTIONS[key as keyof BlockStyleValues] as readonly string[]).includes(entry)) invalid();
    result[key] = entry;
  }
  return result as BlockStyleValues;
}

/** Semantic choices only: CSS expressions, arbitrary units and owner content are never accepted. */
export function parseBlockStyle(value: unknown): BlockStyle {
  object(value, [...Object.keys(BLOCK_STYLE_OPTIONS), 'responsive']);
  const { responsive, ...base } = value;
  const result: BlockStyle = values(base);
  if (Object.hasOwn(value, 'responsive')) {
    object(responsive, THEME_LAYOUT_VIEWPORTS);
    result.responsive = {};
    for (const viewport of THEME_LAYOUT_VIEWPORTS) if (Object.hasOwn(responsive, viewport)) result.responsive[viewport] = values(responsive[viewport]);
  }
  if (new TextEncoder().encode(JSON.stringify(result)).byteLength > BLOCK_STYLE_LIMITS.bytes) invalid();
  return result;
}

/** API/editor catalog capabilities own which semantic choices a registered block can accept. */
export function validateBlockStyleSupports(value: unknown, supports: readonly string[]): BlockStyle {
  const style = parseBlockStyle(value);
  const check = (row: BlockStyleValues) => {
    for (const key of Object.keys(row)) {
      const capability = key === 'align' ? 'align' : ['padding', 'margin', 'gap'].includes(key) ? 'spacing' : 'style';
      if (!supports.includes(capability)) throw new TypeError('This block does not support the selected style.');
    }
  };
  const { responsive, ...base } = style; check(base);
  if (responsive) {
    if (!supports.includes('responsive')) throw new TypeError('This block does not support responsive styles.');
    for (const row of Object.values(responsive)) check(row);
  }
  return style;
}
