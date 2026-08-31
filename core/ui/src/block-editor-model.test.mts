import assert from 'node:assert/strict';
import test from 'node:test';
import type { BlockTree } from '@platform/api-client';
import { applyBlockCommand, applyBlockCommands, blockChildren } from './block-editor-model.ts';

const tree: BlockTree = {
  post_id: '12', revision: 'A'.repeat(43), blocks: [
    { client_id: 'root', block_type: 'core.container', parent_client_id: null, sort_order: 0, content: {} },
    { client_id: 'one', block_type: 'core.heading', parent_client_id: 'root', sort_order: 0, content: { text: 'One' } },
    { client_id: 'two', block_type: 'core.text', parent_client_id: 'root', sort_order: 1, content: { text: 'Two' } },
    { client_id: 'nested', block_type: 'core.text', parent_client_id: 'one', sort_order: 0, content: { text: 'Nested' } },
  ],
};

test('inserts and updates blocks immutably with deterministic sibling order', () => {
  const inserted = applyBlockCommand(tree, {
    type: 'insert', parent_client_id: 'root', index: 1,
    block: { client_id: 'new', block_type: 'core.button', parent_client_id: null, sort_order: 99, content: { text: 'New' } },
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
    { client_id: 'one-copy', block_type: 'core.text', parent_client_id: 'root', sort_order: 1, content: { text: 'Transformed' } },
  );
  assert.throws(
    () => applyBlockCommand(tree, { type: 'duplicate', client_id: 'one', client_ids: { one: 'two', nested: 'nested-copy' } }),
    /not unique/u,
  );
});
