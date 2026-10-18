import assert from 'node:assert/strict';
import test from 'node:test';
import type { BlockTree } from '@platform/api-client';
import { BLOCK_TREE_LIMITS, movePageBuilderBlock, pageBuilderMoveTarget, validatePageBuilderTree } from './page-builder-model.ts';

const tree: BlockTree = { post_id: '12', revision: 'A'.repeat(43), blocks: [
  { client_id: 'root', block_type: 'core.container', parent_client_id: null, sort_order: 4, metadata: {}, content: {} },
  { client_id: 'child', block_type: 'retired.card', parent_client_id: 'root', sort_order: 7, metadata: {}, content: { id: 'authored', children: ['authored'], unknown: null } },
  { client_id: 'text', block_type: 'core.text', parent_client_id: 'root', sort_order: 19, metadata: {}, content: { text: 'বাংলা' } },
  { client_id: 'other', block_type: 'core.section', parent_client_id: null, sort_order: 20, metadata: {}, content: {} },
] };

test('canonical validation retains unknown nodes, authored fields, metadata and sparse order without rewriting IDs', () => {
  const before = structuredClone(tree);
  validatePageBuilderTree(tree);
  assert.deepEqual(tree, before);
  assert.equal(movePageBuilderBlock(tree, 'text', { parentClientId: 'root', index: 1 }), tree, 'No-op movement must not create history');
});

test('before/after movement accounts for removing the source and normalizes only accepted command output', () => {
  assert.deepEqual(pageBuilderMoveTarget(tree, 'child', 'text', 'after'), { parentClientId: 'root', index: 1 });
  const moved = movePageBuilderBlock(tree, 'child', pageBuilderMoveTarget(tree, 'child', 'text', 'after'));
  assert.deepEqual(moved.blocks.filter((block) => block.parent_client_id === 'root').map((block) => [block.client_id, block.sort_order]), [['text', 0], ['child', 1]]);
  assert.deepEqual(moved.blocks.find((block) => block.client_id === 'child')?.content, tree.blocks[1]?.content);
  assert.equal(moved.post_id, tree.post_id); assert.equal(moved.revision, tree.revision);
  assert.equal(tree.blocks[1]?.sort_order, 7);
  assert.deepEqual(pageBuilderMoveTarget(moved, 'child', 'text', 'before'), { parentClientId: 'root', index: 0 });
});

test('nested/top-level moves preserve every stable ID and arbitrary content', () => {
  const moved = movePageBuilderBlock(tree, 'text', pageBuilderMoveTarget(tree, 'text', 'other', 'inside'));
  assert.equal(moved.blocks.find((block) => block.client_id === 'text')?.parent_client_id, 'other');
  const top = movePageBuilderBlock(moved, 'text', pageBuilderMoveTarget(moved, 'text', null, 'inside'));
  assert.equal(top.blocks.find((block) => block.client_id === 'text')?.parent_client_id, null);
  assert.deepEqual(top.blocks.map((block) => block.client_id).sort(), tree.blocks.map((block) => block.client_id).sort());
  assert.deepEqual(top.blocks.find((block) => block.client_id === 'child')?.content, tree.blocks[1]?.content);
});

test('invalid/cyclic/missing moves are atomic and cannot select or introduce another identity', () => {
  const before = structuredClone(tree);
  for (const [source, target] of [['root', 'child'], ['root', 'root'], ['missing', 'root'], ['child', 'missing']]) {
    assert.throws(() => pageBuilderMoveTarget(tree, source!, target!, 'inside'));
  }
  for (const index of [-1, 3, NaN, Infinity, 0.5]) assert.throws(() => movePageBuilderBlock(tree, 'text', { parentClientId: 'other', index }));
  assert.throws(() => pageBuilderMoveTarget(tree, 'text', null, 'before'));
  assert.deepEqual(tree, before);
});

test('maximum count and depth are canonical bounds, including reparenting a subtree deeper', () => {
  const maximum: BlockTree = { ...tree, blocks: Array.from({ length: BLOCK_TREE_LIMITS.blocks }, (_, index) => ({ client_id: `node-${index}`, block_type: 'core.text', parent_client_id: null, sort_order: index, metadata: {}, content: { text: String(index) } })) };
  validatePageBuilderTree(maximum);
  validatePageBuilderTree(movePageBuilderBlock(maximum, 'node-0', pageBuilderMoveTarget(maximum, 'node-0', 'node-499', 'after')));
  assert.throws(() => validatePageBuilderTree({ ...maximum, blocks: [...maximum.blocks, { ...maximum.blocks[0]!, client_id: 'extra' }] }));
  const chain = (length: number): BlockTree => ({ ...tree, blocks: Array.from({ length }, (_, index) => ({ client_id: `node-${index}`, block_type: 'core.container', parent_client_id: index ? `node-${index - 1}` : null, sort_order: 0, metadata: {}, content: {} })) });
  validatePageBuilderTree(chain(BLOCK_TREE_LIMITS.depth));
  assert.throws(() => validatePageBuilderTree(chain(BLOCK_TREE_LIMITS.depth + 1)));
  const baseline = chain(BLOCK_TREE_LIMITS.depth);
  baseline.blocks.push({ client_id: 'extra', block_type: 'core.container', parent_client_id: null, sort_order: 1, metadata: {}, content: {} });
  assert.throws(() => pageBuilderMoveTarget(baseline, 'extra', 'node-31', 'inside'));
  assert.equal(baseline.blocks.at(-1)?.parent_client_id, null);
});

test('partial metadata, malformed identities/order/parents and lossy or executable content fail without execution', () => {
  for (const patch of [{ client_id: 'bad.id' }, { parent_client_id: 'absent' }, { parent_client_id: 'child' }, { sort_order: -1 }, { sort_order: 501 }, { block_type: 'bad key' }]) assert.throws(() => validatePageBuilderTree({ ...tree, blocks: [{ ...tree.blocks[1]!, ...patch }, ...tree.blocks.filter((block) => block.client_id !== 'child')] }));
  assert.throws(() => validatePageBuilderTree({ ...tree, blocks: [tree.blocks[0]!, tree.blocks[0]!] }));
  assert.throws(() => validatePageBuilderTree({ post_id: tree.post_id, revision: tree.revision } as BlockTree));
  assert.throws(() => validatePageBuilderTree({ ...tree, post_id: '0' }));
  let executed = false;
  const accessor = Object.defineProperty({}, 'bad', { enumerable: true, get: () => { executed = true; return 'changed'; } });
  const cyclic: Record<string, unknown> = {}; cyclic.self = cyclic;
  for (const content of [null, [], { bad: undefined }, { bad: NaN }, { bad: () => 'run' }, { bad: 1n }, { bad: new Date() }, { bad: Array(1) }, accessor, { toJSON: () => { executed = true; return {}; } }, cyclic, { text: '界'.repeat(34_000) }]) assert.throws(() => validatePageBuilderTree({ ...tree, blocks: [{ ...tree.blocks[0]!, content: content as Record<string, unknown> }] }));
  assert.equal(executed, false);
});


test('pointer target and single movement reject protected descendants without mutating the tree', () => {
  const locked: BlockTree = { ...tree, blocks: tree.blocks.map((block) => ({ ...block, metadata: block.client_id === 'child' ? { lock: { move: true, remove: false } } : {} })) };
  const before = structuredClone(locked);
  assert.throws(() => pageBuilderMoveTarget(locked, 'root', 'other', 'after'), /locked/u);
  assert.throws(() => movePageBuilderBlock(locked, 'child', { parentClientId: null, index: 1 }), /locked/u);
  assert.deepEqual(locked, before);
});
