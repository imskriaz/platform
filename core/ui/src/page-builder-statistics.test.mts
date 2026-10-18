import assert from 'node:assert/strict';
import test from 'node:test';
import type { Block, BlockTree } from '@platform/api-client';
import { BLOCK_TREE_LIMITS } from './page-builder-model.ts';
import { PAGE_BUILDER_READING_POLICY, pageBuilderDocumentStatistics } from './page-builder-statistics.ts';

const availableBlockTypes = new Set(['core.heading', 'core.text', 'core.button', 'core.rich-text', 'core.image', 'core.container']);
const block = (type: string, content: Block['content'], index = 0): Block => ({ client_id: `block_${index}`, block_type: type, parent_client_id: null, sort_order: index, content, metadata: {} });
const tree = (blocks: Block[] = []): BlockTree => ({ post_id: '12', revision: 'A'.repeat(43), blocks });
const statistics = (blocks: Block[], locale = 'en') => pageBuilderDocumentStatistics(tree(blocks), { availableBlockTypes, locale });

test('counts authored Core text once, excludes URLs/alt/configuration and retains the input', () => {
  const input = tree([
    block('core.heading', { text: 'First heading', heading: 'Duplicate alias', level: 2 }, 0),
    block('core.text', { text: 'One paragraph\nwith another line.', internal: 'Not authored text' }, 1),
    block('core.button', { text: 'Continue reading', label: 'Another duplicate', href: 'https://private.test/secret' }, 2),
    block('core.image', { src: 'https://private.test/image', alt: 'Do not count image metadata' }, 3),
  ]);
  const before = structuredClone(input);
  const result = pageBuilderDocumentStatistics(input, { availableBlockTypes, locale: 'en' });
  assert.deepEqual(result, { characters: Array.from('First headingOne paragraph\nwith another line.Continue reading').length, words: 9, paragraphs: 1, readingMinutes: 1 });
  assert.deepEqual(input, before);
});

test('uses one fallback alias only and ignores empty placeholders', () => {
  const result = statistics([
    block('core.heading', { text: '', heading: 'Fallback heading' }, 0),
    block('core.button', { text: '', label: 'Fallback button' }, 1),
    block('core.rich-text', { markdown: '', text: 'Fallback paragraph' }, 2),
    block('core.text', { text: ' \n\t ' }, 3),
    block('core.heading', { text: '' }, 4),
  ]);
  assert.deepEqual(result, { characters: 'Fallback headingFallback buttonFallback paragraph'.length, words: 6, paragraphs: 1, readingMinutes: 1 });
  assert.deepEqual(statistics([]), { characters: 0, words: 0, paragraphs: 0, readingMinutes: 0 });
});

test('projects visible Markdown labels/text/code without destinations, image alt, syntax or fence languages', () => {
  const markdown = '## Heading\n\nA **bold** [link](https://private.test/secret "title") and ![hidden alt](image.png).\nSecond line with `code_value`.\n\n> Quoted *words*.\n\n```javascript\nconst value = 1;\n```\n\n[link]: https://never-count.test';
  const visible = 'Heading\n\nA bold link and .\nSecond line with code_value.\n\nQuoted words.\n\nconst value = 1;';
  assert.deepEqual(statistics([block('core.rich-text', { markdown })]), { characters: Array.from(visible).length, words: 14, paragraphs: 2, readingMinutes: 1 });
  assert.deepEqual(statistics([block('core.rich-text', { markdown: '~~strike~~ <strong data-secret="never count">bold</strong> [nested label](https://example.test/(a))' })]),
    { characters: 'strike bold nested label'.length, words: 4, paragraphs: 1, readingMinutes: 1 });
  assert.deepEqual(statistics([block('core.rich-text', { markdown: 'Heading\n=======\n\nA paragraph.' })]),
    { characters: 'Heading\n\nA paragraph.'.length, words: 3, paragraphs: 1, readingMinutes: 1 });
  assert.deepEqual(statistics([block('core.rich-text', { markdown: 'Visible <!--private\nhidden--> words' })]),
    { characters: 'Visible\nwords'.length, words: 2, paragraphs: 1, readingMinutes: 1 });
});

test('opaque unavailable/Plugin/configuration fields stay unread while known children count', () => {
  const opaque = block('retired.private', {}, 0);
  Object.defineProperty(opaque, 'content', { enumerable: true, get() { throw new Error('Private fields must not be inspected.'); } });
  const image = block('core.image', {}, 1);
  Object.defineProperty(image, 'content', { enumerable: true, get() { throw new Error('Non-text metadata must not be inspected.'); } });
  const child = { ...block('core.text', { text: 'Known child' }, 2), parent_client_id: opaque.client_id };
  assert.deepEqual(statistics([opaque, image, child]), { characters: 11, words: 2, paragraphs: 1, readingMinutes: 1 });
  const unavailable = block('core.heading', {}, 0);
  Object.defineProperty(unavailable, 'content', { enumerable: true, get() { throw new Error('Unavailable fields must not be inspected.'); } });
  assert.deepEqual(pageBuilderDocumentStatistics(tree([unavailable]), { availableBlockTypes: new Set() }), { characters: 0, words: 0, paragraphs: 0, readingMinutes: 0 });
});

test('counts Unicode code points and uses locale word boundaries without counting emoji as words', () => {
  const text = 'বাংলা ভাষা';
  assert.deepEqual(statistics([block('core.text', { text })], 'bn'), { characters: Array.from(text).length, words: 2, paragraphs: 1, readingMinutes: 1 });
  const accented = 'e\u0301 👨‍👩‍👧‍👦 বাংলা';
  assert.deepEqual(statistics([block('core.text', { text: accented })], 'bn'), { characters: Array.from(accented).length, words: 2, paragraphs: 1, readingMinutes: 1 });
});

test('invalid locales and missing/failing segmentation use a deterministic Unicode fallback', () => {
  assert.equal(statistics([block('core.text', { text: 'বাংলা ভাষা' })], 'invalid_locale').words, 2);
  const descriptor = Object.getOwnPropertyDescriptor(Intl, 'Segmenter')!;
  try {
    Object.defineProperty(Intl, 'Segmenter', { ...descriptor, value: undefined });
    assert.equal(statistics([block('core.text', { text: 'বাংলা ভাষা 漢字' })]).words, 4);
    Object.defineProperty(Intl, 'Segmenter', { ...descriptor, value: class { segment() { throw new Error('Segmentation unavailable'); } } });
    assert.equal(statistics([block('core.text', { text: 'one two' })]).words, 2);
  } finally { Object.defineProperty(Intl, 'Segmenter', descriptor); }
});

test('reading time is an explicit frozen editorial policy with zero/exact/rounded-up results', () => {
  assert.equal(Object.isFrozen(PAGE_BUILDER_READING_POLICY), true);
  const rate = PAGE_BUILDER_READING_POLICY.wordsPerMinute;
  assert.equal(statistics([block('core.text', { text: 'word '.repeat(rate) })]).readingMinutes, 1);
  assert.equal(statistics([block('core.text', { text: 'word '.repeat(rate + 1) })]).readingMinutes, 2);
});

test('uses canonical maximum/count/depth/identity/content bounds and safely handles malformed Markdown', () => {
  const maximum = Array.from({ length: BLOCK_TREE_LIMITS.blocks }, (_, index) => block('core.text', { text: 'w' }, index));
  assert.deepEqual(statistics(maximum), { characters: 500, words: 500, paragraphs: 500, readingMinutes: 3 });
  assert.throws(() => statistics([...maximum, block('core.text', {}, 500)]), /bound/u);
  assert.throws(() => statistics([block('core.text', { text: 'x'.repeat(BLOCK_TREE_LIMITS.contentBytes) })]), /bound/u);
  assert.equal(statistics([block('core.text', { text: 'x'.repeat(BLOCK_TREE_LIMITS.contentBytes - 20) })]).characters, BLOCK_TREE_LIMITS.contentBytes - 20);
  assert.throws(() => statistics([block('core.text', {}), block('core.text', {})]), /unique/u);
  assert.throws(() => statistics([{ ...block('core.text', {}), parent_client_id: 'missing' }]), /parent/u);
  const tooDeep = Array.from({ length: BLOCK_TREE_LIMITS.depth + 1 }, (_, index) => ({ ...block('core.container', {}, index), parent_client_id: index ? `block_${index - 1}` : null }));
  assert.throws(() => statistics(tooDeep), /nesting/u);
  assert.equal(statistics([block('core.rich-text', { markdown: '<'.repeat(10_000) + '[label](' + '('.repeat(10_000) })]).words, 1);
  assert.throws(() => pageBuilderDocumentStatistics({ ...tree(), blocks: null } as unknown as BlockTree, { availableBlockTypes }), /bound/u);
});
