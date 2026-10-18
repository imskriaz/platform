import assert from 'node:assert/strict';
import test from 'node:test';
import { validateBlockTreeResponse } from './block-tree.ts';

const tree = { post_id: '12', revision: 'A'.repeat(43), blocks: [{ client_id: 'one', block_type: 'retired.card', parent_client_id: null, sort_order: 0, content: { opaque: { kept: true } }, metadata: {} }] };
test('complete responses preserve unavailable block data and require the requested owner', () => {
  validateBlockTreeResponse(tree, '12');
  assert.throws(() => validateBlockTreeResponse(tree, '13'), /response is incomplete/u);
  assert.deepEqual(tree.blocks[0]?.content, { opaque: { kept: true } });
});
test('partial and malformed replies never qualify as saved trees', () => {
  for (const reply of [null, {}, { ...tree, blocks: undefined }, { ...tree, revision: '' }, { ...tree, post_id: '0' }, { ...tree, post_id: '9223372036854775808' }, { ...tree, blocks: [{ ...tree.blocks[0], parent_client_id: 'missing' }] }, { ...tree, blocks: [{ ...tree.blocks[0], parent_client_id: 'one' }] }]) assert.throws(() => validateBlockTreeResponse(reply));
});

test('saved tree receipts require complete Core metadata even for unavailable Plugin content', () => {
  const valid = { ...tree, blocks: [{ ...tree.blocks[0], metadata: { name: 'Recovered', lock: { move: true, remove: false }, visibility: { mobile: false, tablet: true, desktop: true } } }] };
  validateBlockTreeResponse(valid);
  for (const metadata of [undefined, null, { visibility: { mobile: true } }, { lock: { move: true } }, { name: 'bad\nname' }, { private_note: 'secret' }]) {
    assert.throws(() => validateBlockTreeResponse({ ...tree, blocks: [{ ...tree.blocks[0], metadata }] }));
  }
  assert.deepEqual(valid.blocks[0].content, { opaque: { kept: true } });
});

test('sibling orders are unique within a parent while nested blocks may reuse an order', () => {
  const sibling = { ...tree.blocks[0], client_id: 'two' };
  assert.throws(() => validateBlockTreeResponse({ ...tree, blocks: [tree.blocks[0], sibling] }), /sibling order/u);
  validateBlockTreeResponse({ ...tree, blocks: [tree.blocks[0], { ...sibling, parent_client_id: 'one' }] });
});
