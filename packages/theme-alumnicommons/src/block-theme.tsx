import type { ReactNode } from 'react';
import {
  createBlockTheme,
  type Block,
  type BlockRendererProps,
} from '@alumnicommons/ui/block-theme';

export const alumniCommonsBlockTheme = createBlockTheme('default-theme', ({ register_block_renderer }) => {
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
  return <div className="mx-auto w-full max-w-7xl px-4 sm:px-6">{children}</div>;
}

function Section({ children }: BlockRendererProps) {
  return <section className="py-10 sm:py-14">{children}</section>;
}

function Columns({ children }: BlockRendererProps) {
  return <div className="grid gap-6 md:grid-cols-2">{children}</div>;
}

function Heading({ block, children }: BlockRendererProps) {
  const level = headingLevel(block);
  const content = textContent(block, 'text') || textContent(block, 'heading') || 'Heading';
  const props = { className: 'text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl' };
  if (level === 1) return <h1 {...props}>{content}</h1>;
  if (level === 3) return <h3 {...props}>{content}</h3>;
  if (level === 4) return <h4 {...props}>{content}</h4>;
  if (level === 5) return <h5 {...props}>{content}</h5>;
  if (level === 6) return <h6 {...props}>{content}</h6>;
  return <h2 {...props}>{content}{children}</h2>;
}

function Text({ block, children }: BlockRendererProps) {
  return <p className="whitespace-pre-wrap text-base leading-7 text-slate-700">{textContent(block, 'text')}{children}</p>;
}

function RichText({ block, children }: BlockRendererProps) {
  return <div className="prose prose-slate max-w-none">{textContent(block, 'markdown') || textContent(block, 'text')}{children}</div>;
}

function Image({ block }: BlockRendererProps) {
  const src = textContent(block, 'src') || textContent(block, 'url');
  if (!safeUrl(src)) return null;
  return <img className="h-auto w-full rounded-xl" src={src} alt={textContent(block, 'alt')} loading="lazy" />;
}

function Button({ block, children }: BlockRendererProps) {
  const href = textContent(block, 'href') || '#';
  const label = textContent(block, 'text') || textContent(block, 'label') || 'Learn more';
  return <a className="inline-flex min-h-10 items-center rounded-md bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800" href={safeUrl(href) ? href : '#'}>{label}{children}</a>;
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

function safeUrl(value: string): boolean {
  return value === '#'
    || value.startsWith('/')
    || /^https?:\/\//u.test(value);
}

export type { ReactNode };
