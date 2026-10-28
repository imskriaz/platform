import * as React from 'react';
import type { ReactNode } from 'react';
import {
  createBlockTheme,
  type Block,
  type BlockRendererProps,
} from '@platform/ui/block-theme';
import { SafeMarkdown } from '@platform/ui/safe-markdown';
import { isSafeThemeUrl } from '@platform/ui/theme-url';

// Keep the block renderer key aligned with the compiled Site theme manifest.
export const communityBlockTheme = createBlockTheme('community', ({ register_block_renderer }) => {
  register_block_renderer('core.container', Container);
  register_block_renderer('core.section', Section);
  register_block_renderer('core.columns', Columns);
  register_block_renderer('core.heading', Heading);
  register_block_renderer('core.text', Text);
  register_block_renderer('core.rich-text', RichText);
  register_block_renderer('core.image', Image);
  register_block_renderer('core.button', Button);
  register_block_renderer('core.query', Passthrough);
  register_block_renderer('core.post-card', Passthrough);
  register_block_renderer('core.form', Passthrough);
  register_block_renderer('core.input', Passthrough);
});

function Container({ children }: BlockRendererProps) {
  return <div className="mx-auto w-full max-w-[var(--site-wide-width)] px-[var(--site-page-gutter)]">{children}</div>;
}

function Section({ children }: BlockRendererProps) {
  return <section className="py-[var(--site-section-gap)]">{children}</section>;
}

function Columns({ children, context }: BlockRendererProps) {
  return <div className={`grid gap-[var(--site-component-gap)] ${context.viewport === 'mobile' ? 'grid-cols-1' : 'grid-cols-2'}`}>{children}</div>;
}

function Heading({ block, children, context }: BlockRendererProps) {
  const level = headingLevel(block);
  const content = textContent(block, 'text') || textContent(block, 'heading') || 'Heading';
  const props = { className: `font-bold tracking-tight text-[var(--site-text)] ${context.viewport === 'mobile' ? 'text-2xl' : 'text-3xl'}` };
  if (level === 1) return <><h1 {...props}>{content}</h1>{children}</>;
  if (level === 3) return <><h3 {...props}>{content}</h3>{children}</>;
  if (level === 4) return <><h4 {...props}>{content}</h4>{children}</>;
  if (level === 5) return <><h5 {...props}>{content}</h5>{children}</>;
  if (level === 6) return <><h6 {...props}>{content}</h6>{children}</>;
  return <><h2 {...props}>{content}</h2>{children}</>;
}

function Text({ block, children }: BlockRendererProps) {
  return <><p className="whitespace-pre-wrap text-base leading-7 text-[var(--site-muted-text)]">{textContent(block, 'text')}</p>{children}</>;
}

function RichText({ block, children, context }: BlockRendererProps) {
  return <div className="whitespace-pre-wrap text-base leading-7 text-[var(--site-muted-text)]"><SafeMarkdown source={textContent(block, 'markdown') || textContent(block, 'text')} siteHref={context.siteHref} />{children}</div>;
}

function Image({ block, children }: BlockRendererProps) {
  const src = textContent(block, 'src') || textContent(block, 'url');
  const decorative = block.content.decorative === true;
  const alt = textContent(block, 'alt').trim();
  if (!isSafeThemeUrl(src) || (!decorative && !alt)) return <>{children}</>;
  return <><img className="h-auto w-full rounded-[var(--site-card-radius)]" src={src} alt={decorative ? '' : alt} loading="lazy" />{children}</>;
}

function Button({ block, children }: BlockRendererProps) {
  const href = textContent(block, 'href');
  const label = textContent(block, 'text') || textContent(block, 'label') || 'Learn more';
  if (!isSafeThemeUrl(href)) return <>{children}</>;
  return <><a className="inline-flex min-h-[var(--site-control-height)] items-center rounded-[var(--site-control-radius)] bg-[var(--site-primary)] px-[var(--site-button-padding)] py-2 text-sm font-semibold text-[var(--site-on-primary)] hover:bg-[var(--site-link)]" href={href}>{label}</a>{children}</>;
}

function Passthrough({ children }: BlockRendererProps) {
  return <>{children}</>;
}

function textContent(block: Block, key: string): string {
  const value = block.content[key];
  return typeof value === 'string' ? value : '';
}

function headingLevel(block: Block): 1 | 2 | 3 | 4 | 5 | 6 {
  const value = block.content.level;
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6 ? value as 1 | 2 | 3 | 4 | 5 | 6 : 2;
}

export type { ReactNode };
