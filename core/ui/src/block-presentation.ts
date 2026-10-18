import type { CSSProperties } from 'react';
import { parseBlockStyle, type BlockStyle } from '@platform/extensions/block-style';
import type { BlockViewport } from './block-theme.ts';

const spacing = Object.freeze({ none: '0px', component: 'var(--site-component-gap)', section: 'var(--site-section-gap)', gutter: 'var(--site-page-gutter)', card: 'var(--site-card-padding)' } as const);

/** Each device overlays the base choices; all CSS values come from typed Site roles. */
export function blockPresentationStyle(value: BlockStyle, viewport: BlockViewport): CSSProperties {
  const parsed = parseBlockStyle(value); const { responsive, ...base } = parsed;
  const style = { ...base, ...responsive?.[viewport] };
  const result: CSSProperties & Record<`--${string}`, string | number> = { minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere' };
  if (style.align) {
    if (style.align === 'wide' || style.align === 'full') {
      result.width = '100%'; result.maxWidth = style.align === 'wide' ? 'var(--site-wide-width)' : '100%';
      result.marginInline = 'auto';
    } else { result.textAlign = style.align; result.justifyItems = style.align; }
  }
  if (style.padding) result.padding = spacing[style.padding];
  if (style.margin) result.marginBlock = spacing[style.margin];
  if (style.gap) { result.gap = spacing[style.gap]; result.display = 'grid'; if (style.gap !== 'component') result['--site-component-gap'] = spacing[style.gap]; }
  if (style.typography) {
    const font = style.typography === 'mono' ? 'var(--font-dm-mono), ui-monospace, monospace' : `var(--site-font-${style.typography})`;
    result.fontFamily = font;
    if (style.typography === 'heading') result['--site-font-body'] = font;
    if (style.typography === 'body') result['--site-font-heading'] = font;
    if (style.typography === 'mono') { result['--site-font-body'] = font; result['--site-font-heading'] = font; }
  }
  if (style.color) { const role = `var(--site-${style.color === 'muted' ? 'muted-text' : style.color})`; result.color = role; if (style.color === 'muted') result['--site-text'] = role; if (style.color === 'text') result['--site-muted-text'] = role; if (style.color !== 'text' && style.color !== 'muted') { result['--site-text'] = role; result['--site-muted-text'] = role; } }
  if (style.background) result.backgroundColor = style.background === 'none' ? 'transparent' : `var(--site-${style.background})`;
  if (style.border) { result.borderStyle = style.border === 'none' ? 'none' : 'solid'; result.borderWidth = style.border === 'none' ? 0 : 'var(--site-border-width)'; result.borderColor = 'var(--site-border)'; }
  if (style.radius) result.borderRadius = style.radius === 'none' ? 0 : `var(--site-${style.radius}-radius)`;
  if (style.shadow) result.boxShadow = style.shadow === 'none' ? 'none' : 'var(--site-card-shadow)';
  return result;
}
