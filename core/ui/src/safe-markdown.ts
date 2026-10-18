import { createElement, Fragment, type ReactNode } from 'react';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmStrikethrough } from 'micromark-extension-gfm-strikethrough';
import { gfmTable } from 'micromark-extension-gfm-table';
import { gfmTaskListItem } from 'micromark-extension-gfm-task-list-item';
import { gfmStrikethroughFromMarkdown } from 'mdast-util-gfm-strikethrough';
import { gfmTableFromMarkdown } from 'mdast-util-gfm-table';
import { gfmTaskListItemFromMarkdown } from 'mdast-util-gfm-task-list-item';
import { BLOCK_TREE_LIMITS } from '@platform/extensions';
import { isSafeThemeUrl } from './theme-url.ts';

export const SAFE_MARKDOWN_LIMITS = Object.freeze({ bytes: BLOCK_TREE_LIMITS.contentBytes, nodes: 10_000, depth: 64 });
type Node = { type: string; value?: string; children?: Node[]; url?: string; title?: string | null; alt?: string | null; depth?: number; ordered?: boolean; start?: number | null; checked?: boolean | null; identifier?: string };
export type SafeMarkdownProps = Readonly<{ source: string; siteHref?: (path: string) => string }>;

function parseSafeMarkdown(source: string): { root: Node; definitions: Map<string, Node> } {
  if (typeof source !== 'string' || source.length > SAFE_MARKDOWN_LIMITS.bytes || new TextEncoder().encode(source).byteLength > SAFE_MARKDOWN_LIMITS.bytes) throw new TypeError('The Markdown exceeds its bound.');
  const root = fromMarkdown(source, { extensions: [gfmStrikethrough(), gfmTable(), gfmTaskListItem()], mdastExtensions: [gfmStrikethroughFromMarkdown(), gfmTableFromMarkdown(), gfmTaskListItemFromMarkdown()] }) as Node;
  const definitions = new Map<string, Node>();
  let count = 0;
  const audit = (node: Node, depth: number): void => {
    if (++count > SAFE_MARKDOWN_LIMITS.nodes || depth > SAFE_MARKDOWN_LIMITS.depth) throw new TypeError('The Markdown structure exceeds its bound.');
    if (node.type === 'definition' && node.identifier) definitions.set(node.identifier.toLowerCase(), node);
    for (const child of node.children ?? []) audit(child, depth + 1);
  };
  audit(root, 0);
  return { root, definitions };
}

export function validateSafeMarkdownSource(source: string): void { parseSafeMarkdown(source); }

/** CommonMark/GFM syntax creates allowlisted React elements; HTML and MDX never create behavior. */
export function SafeMarkdown({ source, siteHref = (path) => path }: SafeMarkdownProps): ReactNode {
  const { root, definitions } = parseSafeMarkdown(source);
  const url = (value: string | undefined) => {
    if (!value || !isSafeThemeUrl(value)) return undefined;
    const mapped = siteHref(value);
    return isSafeThemeUrl(mapped) ? mapped : undefined;
  };
  const render = (node: Node, key: string): ReactNode => {
    const children = (node.children ?? []).map((child, index) => render(child, `${key}-${index}`));
    const props = { key };
    switch (node.type) {
      case 'root': return createElement(Fragment, props, ...children);
      case 'text': return node.value ?? '';
      case 'paragraph': return createElement('p', { ...props, style: { marginBlock: 'var(--site-component-gap)' } }, ...children);
      case 'heading': return createElement(`h${Math.max(1, Math.min(6, node.depth ?? 2))}`, props, ...children);
      case 'strong': return createElement('strong', { ...props, style: { fontWeight: 700 } }, ...children);
      case 'emphasis': return createElement('em', { ...props, style: { fontStyle: 'italic' } }, ...children);
      case 'delete': return createElement('del', props, ...children);
      case 'inlineCode': return createElement('code', props, node.value);
      case 'code': return createElement('pre', props, createElement('code', null, node.value));
      case 'blockquote': return createElement('blockquote', { ...props, style: { borderInlineStart: '3px solid var(--site-border)', paddingInlineStart: 'var(--site-component-gap)' } }, ...children);
      case 'list': return createElement(node.ordered ? 'ol' : 'ul', { ...props, style: { listStyleType: node.ordered ? 'decimal' : 'disc', paddingInlineStart: '1.5em' }, ...(node.ordered && node.start ? { start: node.start } : {}) }, ...children);
      case 'listItem': return createElement('li', props, ...(typeof node.checked === 'boolean' ? [createElement('input', { type: 'checkbox', checked: node.checked, disabled: true, 'aria-hidden': true })] : []), ...children);
      case 'break': return createElement('br', props);
      case 'thematicBreak': return createElement('hr', props);
      case 'link': { const href = url(node.url); return href ? createElement('a', { ...props, href, title: node.title ?? undefined }, ...children) : createElement(Fragment, props, ...children); }
      case 'image': { const src = url(node.url); return src ? createElement('img', { ...props, src, alt: node.alt ?? '', title: node.title ?? undefined, loading: 'lazy', style: { maxWidth: '100%', height: 'auto' } }) : null; }
      case 'linkReference': case 'imageReference': { const definition = definitions.get(node.identifier?.toLowerCase() ?? ''); return definition ? render({ ...node, type: node.type === 'linkReference' ? 'link' : 'image', url: definition.url, title: definition.title }, key) : createElement(Fragment, props, ...children); }
      case 'table': {
        const rows = node.children ?? [];
        const row = (item: Node, index: number, header: boolean) => createElement('tr', { key: `${key}-row-${index}` }, ...(item.children ?? []).map((cell, column) => createElement(header ? 'th' : 'td', { key: `${key}-cell-${index}-${column}`, ...(header ? { scope: 'col' } : {}), style: { border: '1px solid var(--site-border)', padding: 'var(--site-component-gap)' } }, ...(cell.children ?? []).map((child, childIndex) => render(child, `${key}-${index}-${column}-${childIndex}`)))));
        return createElement('div', { ...props, style: { maxWidth: '100%', overflowX: 'auto' }, tabIndex: 0, role: 'group', 'aria-label': (rows[0]?.children ?? []).flatMap((cell) => (cell.children ?? []).map((child) => child.value ?? '')).join(' · ') }, createElement('table', { style: { borderCollapse: 'collapse', width: '100%' } }, createElement('thead', null, rows[0] ? row(rows[0], 0, true) : null), createElement('tbody', null, ...rows.slice(1).map((item, index) => row(item, index + 1, false)))));
      }
      case 'tableRow': return createElement('tr', props, ...children);
      case 'tableCell': return createElement('td', props, ...children);
      // Source HTML, scripts and MDX directives are never interpreted as elements or JavaScript.
      case 'html': return node.value ?? '';
      case 'definition': return null;
      default: return createElement(Fragment, props, ...children);
    }
  };
  return createElement('div', { className: 'platform-safe-markdown', style: { overflowWrap: 'anywhere', minWidth: 0 } }, render(root, 'markdown'));
}
