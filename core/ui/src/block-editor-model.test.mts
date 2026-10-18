import assert from 'node:assert/strict';
import test from 'node:test';
import { validateBlockTreeResponse, type BlockTree } from '@platform/api-client';
import { applyBlockCommand, applyBlockCommands, blockChildren, createBlockTreeAuthoringPolicy, canMovePageBuilderBlocks, canRemovePageBuilderBlocks, assertBlockTreeAuthoringTransition } from './block-editor-model.ts';

const tree: BlockTree = {
  post_id: '12', revision: 'A'.repeat(43), blocks: [
    { client_id: 'root', block_type: 'core.container', parent_client_id: null, sort_order: 0, metadata: {}, content: {} },
    { client_id: 'one', block_type: 'core.heading', parent_client_id: 'root', sort_order: 0, metadata: {}, content: { text: 'One' } },
    { client_id: 'two', block_type: 'core.text', parent_client_id: 'root', sort_order: 1, metadata: {}, content: { text: 'Two' } },
    { client_id: 'nested', block_type: 'core.text', parent_client_id: 'one', sort_order: 0, metadata: {}, content: { text: 'Nested' } },
  ],
};

test('inserts and updates blocks immutably with deterministic sibling order', () => {
  const inserted = applyBlockCommand(tree, {
    type: 'insert', parent_client_id: 'root', index: 1,
    block: { client_id: 'new', block_type: 'core.button', parent_client_id: null, sort_order: 99, metadata: {}, content: { text: 'New' } },
  });
  assert.equal(tree.blocks.length, 4);
  assert.deepEqual(blockChildren(inserted, 'root').map(({ client_id }) => client_id), ['one', 'new', 'two']);
  const updated = applyBlockCommand(inserted, { type: 'update', client_id: 'new', content: { href: '/new' } });
  assert.deepEqual(updated.blocks.find(({ client_id }) => client_id === 'new')?.content, { text: 'New', href: '/new' });
});

test('moves blocks without allowing descendant cycles and deletes subtrees', () => {
  const moved = applyBlockCommand(tree, { type: 'move', client_id: 'nested', parent_client_id: 'root', index: 0 });
  assert.equal(moved.blocks.find(({ client_id }) => client_id === 'nested')?.parent_client_id, 'root');
  assert.throws(() => applyBlockCommand(tree, { type: 'move', client_id: 'one', parent_client_id: 'nested' }), /itself or one of its descendants/u);
  const deleted = applyBlockCommand(tree, { type: 'delete', client_id: 'one' });
  assert.deepEqual(deleted.blocks.map(({ client_id }) => client_id), ['root', 'two']);
});

test('applies a bounded command sequence and fails on unknown references', () => {
  const result = applyBlockCommands(tree, [
    { type: 'update', client_id: 'one', content: { text: 'Updated' } },
    { type: 'move', client_id: 'two', parent_client_id: null },
  ]);
  assert.equal(result.blocks.find(({ client_id }) => client_id === 'one')?.content.text, 'Updated');
  assert.throws(() => applyBlockCommand(tree, { type: 'delete', client_id: 'missing' }), /does not exist/u);
});

test('duplicates a complete subtree and transforms only the selected block', () => {
  const duplicated = applyBlockCommand(tree, {
    type: 'duplicate', client_id: 'one', client_ids: { one: 'one-copy', nested: 'nested-copy' },
  });
  assert.deepEqual(blockChildren(duplicated, 'root').map(({ client_id }) => client_id), ['one', 'one-copy', 'two']);
  assert.equal(duplicated.blocks.find(({ client_id }) => client_id === 'nested-copy')?.parent_client_id, 'one-copy');
  const transformed = applyBlockCommand(duplicated, {
    type: 'transform', client_id: 'one-copy', block_type: 'core.text', content: { text: 'Transformed' },
  });
  assert.deepEqual(
    transformed.blocks.find(({ client_id }) => client_id === 'one-copy'),
    { client_id: 'one-copy', block_type: 'core.text', parent_client_id: 'root', sort_order: 1, metadata: {}, content: { text: 'Transformed' } },
  );
  assert.throws(
    () => applyBlockCommand(tree, { type: 'duplicate', client_id: 'one', client_ids: { one: 'two', nested: 'nested-copy' } }),
    /not unique/u,
  );
});

test('moves use canonical sparse sibling order when the reply array is unsorted', () => {
  const unordered: BlockTree = { ...tree, blocks: [
    { client_id: 'third', block_type: 'core.text', parent_client_id: 'root', sort_order: 30, metadata: {}, content: { text: 'Third' } },
    { ...tree.blocks[0]! },
    { client_id: 'first', block_type: 'core.text', parent_client_id: 'root', sort_order: 10, metadata: {}, content: { text: 'First' } },
    { client_id: 'second', block_type: 'core.text', parent_client_id: 'root', sort_order: 20, metadata: {}, content: { text: 'Second' } },
  ] };
  const before = structuredClone(unordered);
  const moved = applyBlockCommand(unordered, { type: 'move', client_id: 'first', parent_client_id: 'root', index: 1 });
  assert.deepEqual(blockChildren(moved, 'root').map((block) => [block.client_id, block.sort_order]), [['second', 0], ['first', 1], ['third', 2]]);
  assert.deepEqual(unordered, before, 'Canonical ordering must not mutate the fetched tree.');
  assert.deepEqual(moved.blocks.find((block) => block.client_id === 'third')?.content, before.blocks[0]?.content);
});


test('indexed render policy covers protected descendants without reading Plugin content on each row query', () => {
  const source: BlockTree = { ...tree, blocks: Array.from({ length: 500 }, (_, index) => ({
    client_id: `node-${index}`, block_type: 'plugin.opaque', parent_client_id: index ? 'node-0' : null,
    sort_order: index, content: { opaque: 'kept' }, metadata: index === 499 ? { lock: { move: true, remove: false } } : {},
  })) };
  const policy = createBlockTreeAuthoringPolicy(source);
  assert.equal(Object.isFrozen(policy), true);
  // Render affordances use the captured lock index, so private content need not be traversed again.
  Object.defineProperty(source.blocks[1]!.content, 'opaque', { enumerable: true, get() { throw new Error('Private content traversed by a row query.'); } });
  for (let index = 0; index < 500; index += 1) {
    assert.equal(policy.canMove([`node-${index}`]), index !== 0 && index !== 499);
    assert.equal(policy.canRemove([`node-${index}`]), true);
  }
  assert.equal(policy.canUngroup('node-0'), false);
  assert.equal(policy.canMove(['missing']), false);
  assert.equal(policy.canMove([]), false);
  assert.equal(policy.canRemove(['node-1', 'node-1']), false);
});

test('stale render snapshots never authorize movement after in-place source lock mutation', () => {
  const source = structuredClone(tree);
  const policy = createBlockTreeAuthoringPolicy(source);
  assert.equal(policy.canMove(['one']), true);
  source.blocks.find(({ client_id }) => client_id === 'nested')!.metadata = { lock: { move: true, remove: true } };
  // The old snapshot intentionally remains a render estimate; fresh admission sees current locks.
  assert.equal(policy.canMove(['one']), true);
  assert.equal(createBlockTreeAuthoringPolicy(source).canMove(['one']), false);
  assert.equal(canMovePageBuilderBlocks(source, ['one']), false);
  assert.equal(canRemovePageBuilderBlocks(source, ['one']), false);
  assert.throws(() => applyBlockCommand(source, { type: 'move', client_id: 'one', parent_client_id: null }), /locked/u);
  assert.throws(() => applyBlockCommand(source, { type: 'delete', client_id: 'one' }), /locked/u);
  const next = structuredClone(source);
  const relocated = next.blocks.find(({ client_id }) => client_id === 'one')!;
  relocated.parent_client_id = null; relocated.sort_order = 1;
  assert.doesNotThrow(() => validateBlockTreeResponse(next));
  assert.throws(() => assertBlockTreeAuthoringTransition(source, next), /locked/u);
  Reflect.deleteProperty(source.blocks[0]!, 'metadata');
  assert.throws(() => canMovePageBuilderBlocks(source, ['two']), /metadata|incomplete/u);
});
