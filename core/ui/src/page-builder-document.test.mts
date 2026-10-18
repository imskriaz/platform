import assert from 'node:assert/strict';
import test from 'node:test';
import { exportPageBuilderDocument, replacePageBuilderDocument, pageBuilderDocumentIntent } from './page-builder-document.ts';
import { validateBlockTreeResponse, type BlockTree } from '@platform/api-client';

const tree: BlockTree = { post_id: '42', revision: 'a'.repeat(43), blocks: [
  { client_id: 'root', block_type: 'plugin.unknown', parent_client_id: null, sort_order: 0, metadata: {}, content: { unknown: { saved: ['kept'] } } },
  { client_id: 'child', block_type: 'core.text', parent_client_id: 'root', sort_order: 0, metadata: {}, content: { text: 'Before' } },
] };

test('document code preserves authority, identities, nesting and opaque content through one immutable replacement', () => {
  const before = structuredClone(tree);
  assert.deepEqual(replacePageBuilderDocument(tree, exportPageBuilderDocument(tree)), tree);
  const input = JSON.parse(exportPageBuilderDocument(tree)); input.blocks[1].content.text = 'After';
  const changed = replacePageBuilderDocument(tree, JSON.stringify(input));
  assert.equal(changed.post_id, tree.post_id); assert.equal(changed.revision, tree.revision);
  assert.equal(changed.blocks[1]?.content.text, 'After');
  assert.deepEqual(changed.blocks[0], tree.blocks[0]); assert.equal(changed.blocks[1]?.parent_client_id, 'root');
  assert.deepEqual(tree, before); changed.blocks[0]!.content.unknown = null; assert.deepEqual(tree, before);
  assert.deepEqual(replacePageBuilderDocument(tree, '{"version":1,"blocks":[]}').blocks, []);
});

test('malformed, foreign, partial, cyclic, duplicate and excessive document code cannot replace the draft', () => {
  const before = structuredClone(tree); const document = JSON.parse(exportPageBuilderDocument(tree));
  const invalid = ['<script>alert(1)</script>', '', 'null', '[]', '{}',
    JSON.stringify({ ...document, post_id: '99' }), JSON.stringify({ ...document, revision: 'b'.repeat(43) }),
    JSON.stringify({ ...document, version: 2 }), JSON.stringify({ ...document, blocks: [document.blocks[0], document.blocks[0]] }),
    JSON.stringify({ ...document, blocks: [{ ...document.blocks[0], parent_client_id: 'root' }] }),
    JSON.stringify({ ...document, blocks: [{ ...document.blocks[0], parent_client_id: 'missing' }] }),
    JSON.stringify({ ...document, blocks: [{ ...document.blocks[0], extra: true }] }),
    JSON.stringify({ version: 1, blocks: Array.from({ length: 501 }, (_, index) => ({ ...document.blocks[0], client_id: `block_${index}` })) }),
    ' '.repeat(1_000_001), JSON.stringify({ version: 1, blocks: [{ ...document.blocks[0], content: { text: 'x'.repeat(100_001) } }] }),
  ];
  for (const source of invalid) { assert.throws(() => replacePageBuilderDocument(tree, source)); assert.deepEqual(tree, before); }
  const full = { ...tree, blocks: Array.from({ length: 500 }, (_, index) => ({ ...tree.blocks[0]!, client_id: `block_${index}`, sort_order: index })) };
  assert.equal(replacePageBuilderDocument(full, exportPageBuilderDocument(full)).blocks.length, 500);
});


test('code metadata edits and explicit unlock retain prior lock protection for that atomic Apply', () => {
  const locked: BlockTree = { ...tree, blocks: tree.blocks.map((block) => ({ ...block, metadata: { lock: { move: true, remove: true } } })) };
  const before = structuredClone(locked);
  const document = JSON.parse(exportPageBuilderDocument(locked));
  document.blocks[0].metadata.name = 'Saved name';
  const named = replacePageBuilderDocument(locked, JSON.stringify(document));
  assert.equal(named.blocks[0]?.metadata.name, 'Saved name');
  assert.deepEqual(pageBuilderDocumentIntent(locked, named), { metadataClientIds: ['root'] });
  document.blocks[0].metadata.lock = { move: false, remove: false };
  const unlocked = replacePageBuilderDocument(locked, JSON.stringify(document));
  assert.equal(unlocked.blocks[0]?.metadata.lock?.remove, false);
  document.blocks = [];
  assert.throws(() => replacePageBuilderDocument(locked, JSON.stringify(document)), /locked/u);
  const movable = JSON.parse(exportPageBuilderDocument(locked));
  movable.blocks[1].metadata.lock = { move: false, remove: false };
  movable.blocks[1].parent_client_id = null; movable.blocks[1].sort_order = 1;
  assert.doesNotThrow(() => validateBlockTreeResponse({ ...locked, blocks: movable.blocks }));
  assert.throws(() => replacePageBuilderDocument(locked, JSON.stringify(movable)), /locked/u);
  const fullyUnlocked = JSON.parse(exportPageBuilderDocument(locked));
  for (const block of fullyUnlocked.blocks) block.metadata = {};
  const baseline = replacePageBuilderDocument(locked, JSON.stringify(fullyUnlocked));
  assert.deepEqual(replacePageBuilderDocument(baseline, '{"version":1,"blocks":[]}').blocks, []);
  const partial = JSON.parse(exportPageBuilderDocument(tree)); delete partial.blocks[0].metadata;
  assert.throws(() => replacePageBuilderDocument(tree, JSON.stringify(partial)), /Invalid document/u);
  assert.deepEqual(locked, before);
});
