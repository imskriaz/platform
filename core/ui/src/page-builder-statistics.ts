import type { Block, BlockTree } from '@platform/api-client';
import { BLOCK_TREE_LIMITS, validatePageBuilderTree } from './page-builder-model.ts';

/** An editorial estimate, not a persisted Site setting or a reader measurement. */
export const PAGE_BUILDER_READING_POLICY: Readonly<{ wordsPerMinute: number }> = Object.freeze({ wordsPerMinute: 200 });
export type PageBuilderDocumentStatistics = Readonly<{ characters: number; words: number; paragraphs: number; readingMinutes: number }>;
export type PageBuilderStatisticsOptions = Readonly<{ availableBlockTypes: ReadonlySet<string>; locale?: string }>;

/** Only authored registered Core text counts; opaque Plugin values remain unread. */
export function pageBuilderDocumentStatistics(tree: BlockTree, options: PageBuilderStatisticsOptions): PageBuilderDocumentStatistics {
  if (!tree || !Array.isArray(tree.blocks) || tree.blocks.length > BLOCK_TREE_LIMITS.blocks) throw new TypeError('The block tree exceeds its bound.');
  const textBlocks: Array<{ text: string; markdown: boolean; paragraph: boolean }> = [];
  const projected = { post_id: tree.post_id, revision: tree.revision, blocks: tree.blocks.map((block): Block => {
    if (!block || typeof block !== 'object') throw new TypeError('The block is invalid.');
    const skeleton = { client_id: block.client_id, block_type: block.block_type, parent_client_id: block.parent_client_id, sort_order: block.sort_order, metadata: block.metadata };
    const keys = options.availableBlockTypes.has(block.block_type) ? textKeys(block.block_type) : undefined;
    if (!keys) return { ...skeleton, content: {} };
    if (!block.content || typeof block.content !== 'object' || Array.isArray(block.content)) throw new TypeError('Block content must be an object.');
    let text = '';
    for (const key of keys) {
      const value = block.content[key];
      if (typeof value === 'string' && value !== '') { text = value; break; }
    }
    textBlocks.push({ text, markdown: block.block_type === 'core.rich-text', paragraph: block.block_type === 'core.text' });
    return { ...skeleton, content: { text } };
  }) };
  // Reuse canonical count/depth/content/identity bounds without traversing private fields.
  validatePageBuilderTree(projected);
  const segmenter = wordSegmenter(options.locale);
  let characters = 0; let words = 0; let paragraphs = 0;
  for (const block of textBlocks) {
    const authored = block.markdown ? markdownText(block.text) : { text: block.text.trim(), paragraphs: block.paragraph && block.text.trim() ? 1 : 0 };
    for (const _ of authored.text) characters += 1;
    words += countWords(authored.text, segmenter);
    paragraphs += authored.paragraphs;
  }
  return { characters, words, paragraphs, readingMinutes: Math.ceil(words / PAGE_BUILDER_READING_POLICY.wordsPerMinute) };
}

function textKeys(type: string): readonly string[] | undefined {
  if (type === 'core.heading') return ['text', 'heading'];
  if (type === 'core.text') return ['text'];
  if (type === 'core.button') return ['text', 'label'];
  if (type === 'core.rich-text') return ['markdown', 'text'];
  return undefined;
}

function wordSegmenter(locale?: string): Intl.Segmenter | undefined {
  try { return typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(locale, { granularity: 'word' }) : undefined; }
  catch { return undefined; }
}

function countWords(text: string, segmenter?: Intl.Segmenter): number {
  let count = 0;
  if (segmenter) {
    try { for (const part of segmenter.segment(text)) if (part.isWordLike) count += 1; return count; }
    catch { count = 0; }
  }
  // Unicode words and individual Han characters give a bounded fallback without ASCII-only loss.
  for (const _ of text.matchAll(/\p{Script=Han}|[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu)) count += 1;
  return count;
}

function markdownText(markdown: string): { text: string; paragraphs: number } {
  const text: string[] = [];
  const comment = { open: false };
  let fence: { marker: string; length: number } | undefined;
  let paragraph = false; let paragraphs = 0;
  for (const line of markdown.split(/\r?\n/u)) {
    const marker = comment.open ? null : /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(line);
    if (marker && (!fence || marker[1]![0] === fence.marker && marker[1]!.length >= fence.length && marker[2]!.trim() === '')) {
      fence = fence ? undefined : { marker: marker[1]![0]!, length: marker[1]!.length };
      paragraph = false; continue;
    }
    if (fence) { text.push(line); paragraph = false; continue; }
    if (paragraph && /^ {0,3}(?:=+|-+)\s*$/u.test(line)) { paragraphs -= 1; paragraph = false; continue; }
    if (/^ {0,3}\[[^\]\r\n]+\]:/u.test(line) || /^\s*(?:[-*_]\s*){3,}$/u.test(line)) { paragraph = false; continue; }
    const unquoted = line.replace(/^(?: {0,3}> ?)+/u, '');
    const structural = /^ {0,3}(?:#{1,6}(?:\s|$)|(?:[-+*]|\d{1,9}[.)])\s)/u.test(unquoted);
    let withoutPrefix = unquoted.replace(/^ {0,3}(?:#{1,6}(?:\s+|$)|(?:[-+*]|\d{1,9}[.)])\s+)/u, '');
    if (/^ {0,3}#{1,6}(?:\s|$)/u.test(unquoted)) withoutPrefix = withoutPrefix.replace(/\s+#+\s*$/u, '');
    const visible = inlineMarkdownText(withoutPrefix, comment).trim();
    text.push(visible);
    if (!visible || structural) paragraph = false;
    else if (!paragraph) { paragraphs += 1; paragraph = true; }
  }
  return { text: text.join('\n').trim(), paragraphs };
}

/** A linear text projection: labels/code stay, destinations/formatting/tag attributes do not. */
function inlineMarkdownText(source: string, comment: { open: boolean }): string {
  const output: string[] = [];
  const brackets: Array<{ outputStart: number; image: boolean }> = [];
  let code = 0;
  for (let index = 0; index < source.length; index += 1) {
    if (comment.open) {
      const end = source.indexOf('-->', index);
      if (end < 0) break;
      comment.open = false; index = end + 2; continue;
    }
    const char = source[index]!;
    if (char === '`') {
      let end = index; while (source[end + 1] === '`') end += 1;
      const length = end - index + 1;
      if (!code) code = length; else if (code === length) code = 0; else output.push(source.slice(index, end + 1));
      index = end; continue;
    }
    if (code) { output.push(char); continue; }
    if (char === '\\' && index + 1 < source.length && /^[\x21-\x7e]$/u.test(source[index + 1]!) && !/[a-zA-Z0-9]/u.test(source[index + 1]!)) { output.push(source[++index]!); continue; }
    if (char === '<') {
      if (source.startsWith('<!--', index)) { comment.open = true; index += 3; continue; }
      let end = index + 1;
      while (end < source.length && source[end] !== '<' && source[end] !== '>') end += 1;
      if (source[end] === '>') {
        const tag = source.slice(index + 1, end);
        if (/^(?:https?:\/\/|mailto:)/u.test(tag) || /^[^ <>@]+@[^ <>@]+\.[^ <>@]+$/u.test(tag)) { output.push(tag); index = end; continue; }
        if (/^(?:\/?[a-zA-Z][^<>]*|!--[\s\S]*--)$/u.test(tag)) { index = end; continue; }
      }
      if (end > index + 1) { output.push(source.slice(index, end)); index = end - 1; continue; }
    }
    if (char === '[') { brackets.push({ outputStart: output.length, image: index > 0 && source[index - 1] === '!' }); continue; }
    if (char === ']' && brackets.length) {
      const bracket = brackets.pop()!;
      const next = source[index + 1];
      if (next === '(') {
        let depth = 1; let end = index + 2;
        for (; end < source.length && depth; end += 1) {
          if (source[end] === '\\') { end += 1; continue; }
          if (source[end] === '(') depth += 1; else if (source[end] === ')') depth -= 1;
        }
        if (!depth) { if (bracket.image) output.length = Math.max(0, bracket.outputStart - 1); index = end - 1; continue; }
        // An unterminated target consumes the remaining literal tail once.
        output.push(source.slice(index + 1)); break;
      } else if (next === '[') {
        const end = source.indexOf(']', index + 2);
        if (end >= 0) { if (bracket.image) output.length = Math.max(0, bracket.outputStart - 1); index = end; continue; }
        output.push(source.slice(index + 1)); break;
      }
      continue;
    }
    if (char === '~' && source[index + 1] === '~') { while (source[index + 1] === '~') index += 1; continue; }
    if (char === '*' || char === '_' && !(/[\p{L}\p{N}]/u.test(source[index - 1] ?? '') && /[\p{L}\p{N}]/u.test(source[index + 1] ?? ''))) continue;
    output.push(char);
  }
  return output.join('');
}
