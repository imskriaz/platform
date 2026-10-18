import assert from 'node:assert/strict';
import test from 'node:test';
import type { BlockTree, BlockTypeDefinition } from '@platform/api-client';
import { pageBuilderPatterns, insertPageBuilderPattern } from './page-builder-patterns.ts';
import { validatePageBuilderTree } from './page-builder-model.ts';

const tree: BlockTree = { post_id: '12', revision: 'A'.repeat(43), blocks: [] };
const catalog = ['section', 'heading', 'text', 'button', 'columns', 'container', 'form'].map((key): BlockTypeDefinition => ({ key: `core.${key}`, owner: 'core', category: 'Content', label: key, icon: key, supports: [], render_type: 'component' }));
const patterns = pageBuilderPatterns(catalog, (message) => `translated:${message}`);

test('all starter patterns use available registry types and translated content', () => {
  assert.deepEqual(patterns.map((pattern) => pattern.key), ['hero', 'features', 'cta', 'faq', 'form']);
  for (const pattern of patterns) {
    let index = 0;
    const result = insertPageBuilderPattern(tree, pattern, { id: () => `copy-${index++}`, parentClientId: null, formId: '42' });
    assert.equal(result.blocks.length, pattern.blocks.length);
    const saved = structuredClone(result);
    validatePageBuilderTree(result);
    assert.deepEqual(result, saved);
    assert.equal(result.post_id, tree.post_id);
    assert.equal(result.revision, tree.revision);
    assert.ok(result.blocks.every((block) => block.parent_client_id === null || result.blocks.some((parent) => parent.client_id === block.parent_client_id)));
    assert.match(pattern.label, /^translated:/u);
  }
  assert.equal(pageBuilderPatterns([], (message) => message).length, 0);
  assert.deepEqual(pageBuilderPatterns(catalog.filter((definition) => definition.key !== 'core.button'), (message) => message).map((pattern) => pattern.key), ['features', 'faq', 'form']);
});

test('patterns copy independently with fresh identities using canonical insertion', () => {
  let index = 0;
  const pattern = patterns[0]!;
  const first = insertPageBuilderPattern(tree, pattern, { id: () => `copy-${index++}`, parentClientId: null });
  const next = insertPageBuilderPattern(first, pattern, { id: () => `copy-${index++}`, parentClientId: first.blocks.find((block) => block.parent_client_id === null)!.client_id, index: 0 });
  assert.equal(next.blocks.length, pattern.blocks.length * 2);
  assert.equal(new Set(next.blocks.map((block) => block.client_id)).size, next.blocks.length);
  next.blocks.find((block) => block.client_id === `copy-${pattern.blocks.length + 1}`)!.content.text = 'edited';
  assert.equal(first.blocks.some((block) => block.content.text === 'edited'), false);
  assert.equal(pattern.blocks.some((block) => block.content.text === 'edited'), false);
  assert.equal(tree.blocks.length, 0);
});

test('form pattern requires an explicit bounded reference and copies no definition', () => {
  const pattern = patterns.find((candidate) => candidate.requiresForm)!;
  for (const formId of [undefined, '', '0', '-1', 'abc', '9223372036854775808']) {
    assert.throws(() => insertPageBuilderPattern(tree, pattern, { id: () => 'id', parentClientId: null, formId }), /valid form/u);
  }
  let index = 0;
  const result = insertPageBuilderPattern(tree, pattern, { id: () => `form-${index++}`, parentClientId: null, formId: '42' });
  assert.deepEqual(result.blocks.find((block) => block.block_type === 'core.form')?.content, { form_id: '42' });
});

test('rejects duplicate, invalid, missing-parent, excessive-depth and capacity-full insertion atomically', () => {
  const pattern = patterns[0]!;
  assert.throws(() => insertPageBuilderPattern(tree, pattern, { id: () => 'same', parentClientId: null }), /unique/u);
  let index = 0;
  assert.throws(() => insertPageBuilderPattern(tree, pattern, { id: () => `bad.${index++}`, parentClientId: null }), /identifiers/u);
  assert.throws(() => insertPageBuilderPattern(tree, pattern, { id: () => `valid-${index++}`, parentClientId: 'absent' }), /parent/u);
  const chain = { ...tree, blocks: Array.from({ length: 32 }, (_, position) => ({ client_id: `node-${position}`, block_type: 'core.container', parent_client_id: position ? `node-${position - 1}` : null, sort_order: 0, metadata: {}, content: {} })) };
  assert.throws(() => insertPageBuilderPattern(chain, pattern, { id: () => `deep-${index++}`, parentClientId: 'node-31' }), /nesting/u);
  const maximum = { ...tree, blocks: Array.from({ length: 500 }, (_, position) => ({ client_id: `node-${position}`, block_type: 'core.text', parent_client_id: null, sort_order: position, metadata: {}, content: {} })) };
  assert.throws(() => insertPageBuilderPattern(maximum, pattern, { id: () => `new-${index++}`, parentClientId: null }), /bound/u);
  assert.equal(maximum.blocks.length, 500);
  assert.equal(chain.blocks.length, 32);
});
