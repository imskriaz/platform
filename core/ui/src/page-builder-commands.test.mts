import assert from 'node:assert/strict';
import test from 'node:test';
import { validateBlockTreeResponse, type BlockTree } from '@platform/api-client';
import {
  applyPageBuilderCommand,
  applyPageBuilderCommands,
  applyPageBuilderStyle, exportPageBuilderStyleClipboard, parsePageBuilderStyleClipboard,
  canMovePageBuilderBlocks,
  canRemovePageBuilderBlocks,
  canUngroupPageBuilderBlock,
  pageBuilderCommandIntent,
  exportPageBuilderClipboard,
  groupPageBuilderSelection,
  importPageBuilderClipboard,
  insertPageBuilderBlock,
  movePageBuilderSelection,
  pageBuilderSiblingRange,
  parsePageBuilderClipboard,
  ungroupPageBuilderBlock,
} from './page-builder-commands.ts';
import { blockChildren, applyBlockCommand, assertBlockTreeAuthoringTransition } from './block-editor-model.ts';

const tree: BlockTree = { post_id: '12', revision: 'A'.repeat(43), blocks: [
  { client_id: 'root', block_type: 'core.container', parent_client_id: null, sort_order: 0, metadata: {}, content: {} },
  { client_id: 'first', block_type: 'core.heading', parent_client_id: 'root', sort_order: 0, metadata: {}, content: { text: 'Keep', unknown_plugin_value: { authored: true } } },
  { client_id: 'nested', block_type: 'plugin.unknown', parent_client_id: 'first', sort_order: 0, metadata: {}, content: { opaque: ['data'] } },
  { client_id: 'second', block_type: 'core.text', parent_client_id: 'root', sort_order: 1, metadata: {}, content: { text: 'Two' } },
  { client_id: 'third', block_type: 'core.button', parent_client_id: 'root', sort_order: 2, metadata: {}, content: { text: 'Three' } },
] };

const ids = (value: BlockTree, parent: string | null) => blockChildren(value, parent).map(({ client_id }) => client_id);

test('sibling ranges and contextual before/after/inside insertion use canonical order', () => {
  assert.deepEqual(pageBuilderSiblingRange(tree, 'second', 'first'), ['first', 'second']);
  const before = insertPageBuilderBlock(tree, {
    type: 'insert',
    block: { client_id: 'before', block_type: 'core.text', parent_client_id: null, sort_order: 99, metadata: {}, content: { text: 'Before' } },
    reference_client_id: 'third', position: 'before',
  });
  assert.deepEqual(ids(before, 'root'), ['first', 'second', 'before', 'third']);
  const after = applyPageBuilderCommand(tree, {
    type: 'insert',
    block: { client_id: 'after', block_type: 'core.text', parent_client_id: null, sort_order: 99, metadata: {}, content: { text: 'After' } },
    reference_client_id: 'first', position: 'after',
  });
  assert.deepEqual(ids(after, 'root'), ['first', 'after', 'second', 'third']);
  const inside = applyPageBuilderCommand(tree, {
    type: 'insert',
    block: { client_id: 'inside', block_type: 'core.text', parent_client_id: null, sort_order: 99, metadata: {}, content: { text: 'Inside' } },
    reference_client_id: 'first', position: 'inside',
  });
  assert.deepEqual(ids(inside, 'first'), ['nested', 'inside']);
});

test('multi-selection move, duplicate and remove are one immutable canonical operation', () => {
  const before = structuredClone(tree);
  const moved = movePageBuilderSelection(tree, { type: 'move', client_ids: ['first', 'second'], parent_client_id: null, index: 1 });
  assert.deepEqual(ids(moved, null), ['root', 'first', 'second']);
  assert.equal(moved.blocks.find(({ client_id }) => client_id === 'first')?.parent_client_id, null);
  assert.equal(moved.blocks.find(({ client_id }) => client_id === 'nested')?.parent_client_id, 'first');
  const duplicated = applyPageBuilderCommand(tree, {
    type: 'duplicate', client_ids: ['first', 'second'], client_id_map: { first: 'first-copy', nested: 'nested-copy', second: 'second-copy' },
  });
  assert.deepEqual(ids(duplicated, 'root'), ['first', 'second', 'first-copy', 'second-copy', 'third']);
  assert.equal(duplicated.blocks.find(({ client_id }) => client_id === 'nested-copy')?.parent_client_id, 'first-copy');
  assert.deepEqual(duplicated.blocks.find(({ client_id }) => client_id === 'first-copy')?.content, tree.blocks[1]?.content);
  const removed = applyPageBuilderCommand(tree, { type: 'remove', client_ids: ['first', 'second'] });
  assert.deepEqual(ids(removed, 'root'), ['third']);
  assert.deepEqual(tree, before, 'Commands must not mutate the fetched tree.');
});

test('group and ungroup preserve children, unknown content, and sparse sibling ordering', () => {
  const grouped = groupPageBuilderSelection(tree, {
    type: 'group', client_ids: ['first', 'second'], index: 0,
    group: { client_id: 'group', block_type: 'core.container', parent_client_id: null, sort_order: 77, metadata: {}, content: { authored: 'group' } },
  });
  assert.deepEqual(ids(grouped, 'root'), ['group', 'third']);
  assert.deepEqual(ids(grouped, 'group'), ['first', 'second']);
  assert.equal(grouped.blocks.find(({ client_id }) => client_id === 'nested')?.parent_client_id, 'first');
  assert.deepEqual(grouped.blocks.find(({ client_id }) => client_id === 'first')?.content, tree.blocks[1]?.content);
  assert.deepEqual(ids(ungroupPageBuilderBlock(grouped, 'group'), 'root'), ['first', 'second', 'third']);
  assert.throws(() => groupPageBuilderSelection(tree, { type: 'group', client_ids: ['first'], group: tree.blocks[0]! }), /at least two/u);
});

test('clipboard is versioned JSON only, remaps IDs on import, and never executes pasted data', () => {
  const serialized = exportPageBuilderClipboard(tree, ['first']);
  const clipboard = parsePageBuilderClipboard(serialized);
  assert.equal(clipboard.version, 1);
  assert.deepEqual(clipboard.blocks.map(({ client_id }) => client_id), ['first', 'nested']);
  const imported = importPageBuilderClipboard(tree, serialized, {
    parent_client_id: 'root', index: 2, client_id_map: { first: 'pasted', nested: 'pasted-nested' },
  });
  assert.deepEqual(ids(imported, 'root'), ['first', 'second', 'pasted', 'third']);
  assert.equal(imported.blocks.find(({ client_id }) => client_id === 'pasted-nested')?.parent_client_id, 'pasted');
  assert.throws(() => parsePageBuilderClipboard('<script>throw new Error("x")</script>'), /JSON/u);
  assert.throws(() => importPageBuilderClipboard(tree, serialized, {
    parent_client_id: 'root', client_id_map: { first: 'first', nested: 'nested-copy' },
  }), /not unique/u);
});

test('invalid, cyclic, over-capacity, and cross-parent selections fail atomically', () => {
  const before = structuredClone(tree);
  assert.throws(() => movePageBuilderSelection(tree, { type: 'move', client_ids: ['nested', 'second'], parent_client_id: null, index: 0 }), /share a parent/u);
  assert.throws(() => movePageBuilderSelection(tree, { type: 'move', client_ids: ['first'], parent_client_id: 'nested', index: 0 }), /itself/u);
  assert.throws(() => applyPageBuilderCommand(tree, { type: 'duplicate', client_ids: ['first'], client_id_map: { first: 'first-copy' } }), /Every duplicated block/u);
  assert.deepEqual(tree, before);
});



test('rename, range locks and visibility are bounded atomic metadata edits outside opaque content', () => {
  const before = structuredClone(tree);
  const named = applyPageBuilderCommand(tree, { type: 'rename', client_id: 'nested', name: 'বাংলা 😀' });
  assert.equal(named.blocks.find(({ client_id }) => client_id === 'nested')?.metadata.name, 'বাংলা 😀');
  assert.deepEqual(named.blocks.find(({ client_id }) => client_id === 'nested')?.content, tree.blocks[2]?.content);
  const locked = applyPageBuilderCommand(named, { type: 'lock', client_ids: ['first', 'second'], lock: { move: true, remove: false } });
  const hidden = applyPageBuilderCommand(locked, { type: 'visibility', client_ids: ['first', 'second'], visibility: { mobile: false, tablet: true, desktop: false } });
  assert.deepEqual(hidden.blocks[1]?.metadata, { lock: { move: true, remove: false }, visibility: { mobile: false, tablet: true, desktop: false } });
  assert.deepEqual(tree, before);
  const reset = applyPageBuilderCommands(hidden, [{ type: 'rename', client_id: 'nested', name: null }, { type: 'lock', client_ids: ['first', 'second'], lock: null }, { type: 'visibility', client_ids: ['first', 'second'], visibility: null }]);
  assert.deepEqual(reset, tree);
  for (const name of ['', ' leading', 'trailing ', 'x'.repeat(81), 'a\u0000b', 'a\u007fb']) assert.throws(() => applyPageBuilderCommand(tree, { type: 'rename', client_id: 'first', name }), /metadata/u);
  assert.throws(() => applyPageBuilderCommand(tree, { type: 'lock', client_ids: ['first', 'missing'], lock: { move: true, remove: true } }), /selection/u);
  assert.throws(() => applyPageBuilderCommand(tree, { type: 'lock', client_ids: ['first', 'first'], lock: { move: true, remove: true } }), /selection/u);
  assert.throws(() => applyPageBuilderCommand(tree, { type: 'visibility', client_id: 'first', visibility: { mobile: false } as never }), /metadata/u);
});

test('source and descendant movement locks protect pointer, legacy move, ranges, grouping and ungrouping', () => {
  const locked = applyPageBuilderCommand(tree, { type: 'lock', client_id: 'nested', lock: { move: true, remove: false } });
  const before = structuredClone(locked);
  assert.equal(canMovePageBuilderBlocks(locked, ['first']), false);
  assert.equal(canMovePageBuilderBlocks(locked, ['second']), true);
  assert.equal(canMovePageBuilderBlocks(locked, ['missing']), false);
  assert.throws(() => applyBlockCommand(locked, { type: 'move', client_id: 'first', parent_client_id: null }), /locked/u);
  assert.throws(() => movePageBuilderSelection(locked, { type: 'move', client_ids: ['first', 'second'], parent_client_id: null, index: 0 }), /locked/u);
  assert.throws(() => groupPageBuilderSelection(locked, { type: 'group', client_ids: ['first', 'second'], group: { client_id: 'group', block_type: 'core.container', parent_client_id: null, sort_order: 0, content: {}, metadata: {} } }), /locked/u);
  assert.throws(() => ungroupPageBuilderBlock(locked, 'first'), /locked/u);
  assert.deepEqual(locked, before);
  const edited = applyPageBuilderCommand(locked, { type: 'transform', client_id: 'nested', block_type: 'core.text', content: { text: 'Editable' } });
  assert.deepEqual(edited.blocks[2]?.metadata, locked.blocks[2]?.metadata);
});

test('removal locks protect ancestor deletion and Cut while copying and locked-neighbor edits remain legal', () => {
  const locked = applyPageBuilderCommand(tree, { type: 'lock', client_id: 'nested', lock: { move: false, remove: true } });
  assert.equal(canRemovePageBuilderBlocks(locked, ['root']), false);
  assert.equal(canRemovePageBuilderBlocks(locked, ['second']), true);
  assert.throws(() => applyPageBuilderCommand(locked, { type: 'remove', client_ids: ['first', 'second'] }), /locked/u);
  assert.throws(() => applyBlockCommand(locked, { type: 'delete', client_id: 'root' }), /locked/u);
  assert.equal(parsePageBuilderClipboard(exportPageBuilderClipboard(locked, ['first'])).blocks.length, 2);
  // Ungroup preserves children, so a child's removal lock does not remove that child.
  assert.equal(canUngroupPageBuilderBlock(locked, 'first'), true);
  const ungrouped = ungroupPageBuilderBlock(locked, 'first');
  assert.equal(ungrouped.blocks.find(({ client_id }) => client_id === 'nested')?.parent_client_id, 'root');
  const groupLocked = applyPageBuilderCommand(tree, { type: 'lock', client_id: 'first', lock: { move: false, remove: true } });
  assert.equal(canUngroupPageBuilderBlock(groupLocked, 'first'), false);
  assert.throws(() => ungroupPageBuilderBlock(groupLocked, 'first'), /locked/u);
});

test('locked stationary neighbors tolerate insertion, removal, normalization and explicit neighbor moves', () => {
  const locked = applyPageBuilderCommand(tree, { type: 'lock', client_id: 'second', lock: { move: true, remove: true } });
  const inserted = insertPageBuilderBlock(locked, { type: 'insert', block: { client_id: 'new', block_type: 'core.text', parent_client_id: 'root', sort_order: 0, content: {}, metadata: {} }, parent_client_id: 'root', index: 0 });
  assert.doesNotThrow(() => assertBlockTreeAuthoringTransition(locked, inserted));
  const removed = applyPageBuilderCommand(locked, { type: 'remove', client_ids: ['first'] });
  assert.doesNotThrow(() => assertBlockTreeAuthoringTransition(locked, removed));
  const command = { type: 'move' as const, client_ids: ['first'], parent_client_id: 'root', index: 2 };
  const moved = applyPageBuilderCommand(locked, command);
  assert.doesNotThrow(() => assertBlockTreeAuthoringTransition(locked, moved, pageBuilderCommandIntent(command, locked)));
  assert.throws(() => assertBlockTreeAuthoringTransition(locked, moved), /locked/u, 'An arbitrary replacement has no authority to infer the moved neighbor.');
});

test('duplicate and clipboard import clone metadata deeply without changing unavailable Plugin payloads', () => {
  const locked = applyPageBuilderCommands(tree, [{ type: 'rename', client_id: 'nested', name: 'Unavailable' }, { type: 'lock', client_id: 'nested', lock: { move: true, remove: true } }, { type: 'visibility', client_id: 'nested', visibility: { mobile: false, tablet: true, desktop: true } }]);
  const before = structuredClone(locked);
  const duplicated = applyPageBuilderCommand(locked, { type: 'duplicate', client_ids: ['first'], client_id_map: { first: 'copy', nested: 'copy-child' } });
  const copy = duplicated.blocks.find(({ client_id }) => client_id === 'copy-child')!;
  copy.metadata.lock!.move = false; copy.metadata.visibility!.mobile = true; copy.content.opaque = [];
  assert.deepEqual(locked, before);
  const pasted = importPageBuilderClipboard(locked, exportPageBuilderClipboard(locked, ['first']), { parent_client_id: null, client_id_map: { first: 'paste', nested: 'paste-child' } });
  pasted.blocks.find(({ client_id }) => client_id === 'paste-child')!.metadata.lock!.remove = false;
  assert.deepEqual(locked, before);
  const fragment = JSON.parse(exportPageBuilderClipboard(locked, ['first'])); delete fragment.blocks[0].metadata;
  assert.throws(() => parsePageBuilderClipboard(JSON.stringify(fragment)), /incomplete/u);
});

test('shared host admission rejects protected ancestor relocation, stale revision and implicit unlock atomically', () => {
  const locked = applyPageBuilderCommand(tree, { type: 'lock', client_id: 'nested', lock: { move: true, remove: true } });
  const before = structuredClone(locked);
  const replacement = structuredClone(locked);
  replacement.blocks[1]!.parent_client_id = null; replacement.blocks[1]!.sort_order = 1;
  assert.doesNotThrow(() => validateBlockTreeResponse(replacement));
  assert.throws(() => assertBlockTreeAuthoringTransition(locked, replacement), /locked/u);
  assert.throws(() => assertBlockTreeAuthoringTransition(locked, { ...locked, revision: 'B'.repeat(43) }), /revision/u);
  assert.throws(() => assertBlockTreeAuthoringTransition(locked, { ...locked, post_id: '99' }), /owner/u);
  const unlocked = applyPageBuilderCommand(locked, { type: 'lock', client_id: 'nested', lock: null });
  assert.throws(() => assertBlockTreeAuthoringTransition(locked, unlocked), /Unlock/u);
  assert.doesNotThrow(() => assertBlockTreeAuthoringTransition(locked, unlocked, { metadataClientIds: ['nested'] }));
  assert.deepEqual(locked, before);
});


test('bounded command and intent admission reject malformed sequences before exposing partial edits', () => {
  const before = structuredClone(tree);
  assert.throws(() => applyPageBuilderCommands(tree, Array.from({ length: 501 }, () => ({ type: 'rename' as const, client_id: 'first', name: 'Valid' }))), /bound/u);
  assert.throws(() => applyPageBuilderCommands(tree, [{ type: 'rename', client_id: 'first', name: 'Valid' }, { type: 'rename', client_id: 'second', name: '' }]), /metadata/u);
  assert.throws(() => assertBlockTreeAuthoringTransition(tree, tree, { movedClientIds: ['first', 'first'] }), /intent/u);
  assert.throws(() => assertBlockTreeAuthoringTransition(tree, tree, { metadataClientIds: ['foreign'] }), /intent/u);
  assert.throws(() => insertPageBuilderBlock(tree, { type: 'insert', position: 'invalid' as never, block: tree.blocks[0]! }), /position/u);
  assert.deepEqual(tree, before);
});


test('clipboard validates exact raw block shape before cloning required metadata', () => {
  const valid = JSON.parse(exportPageBuilderClipboard(tree, ['first']));
  for (const key of ['client_id', 'block_type', 'parent_client_id', 'sort_order', 'content', 'metadata']) {
    const partial = structuredClone(valid); delete partial.blocks[0][key];
    assert.throws(() => parsePageBuilderClipboard(JSON.stringify(partial)), key === 'client_id' ? /identities/u : /incomplete/u);
  }
  const unknown = structuredClone(valid); unknown.blocks[0].future = { value: true };
  assert.throws(() => parsePageBuilderClipboard(JSON.stringify(unknown)), /incomplete/u);
  const malformed = structuredClone(valid); malformed.blocks[0].metadata = null;
  assert.throws(() => parsePageBuilderClipboard(JSON.stringify(malformed)), /metadata/u);
  const copied = parsePageBuilderClipboard(JSON.stringify(valid));
  copied.blocks[0]!.content.unknown_plugin_value = null;
  assert.deepEqual(valid.blocks[0].content.unknown_plugin_value, { authored: true });
  assert.deepEqual(tree.blocks[1]!.content.unknown_plugin_value, { authored: true });
});


test('style clipboard copies only semantic presentation and applies compatible ranges atomically', () => {
  const definitions = [...new Set(tree.blocks.map(({ block_type }) => block_type))].map((key) => ({ key, supports: ['align', 'spacing', 'responsive', 'style'] })) as never;
  const source = applyPageBuilderStyle(tree, ['first'], { align: 'center', padding: 'section', color: 'accent', responsive: { mobile: { padding: 'none' } } }, definitions);
  const text = exportPageBuilderStyleClipboard(source.blocks[1]!); const payload = JSON.parse(text);
  assert.deepEqual(Object.keys(payload).sort(), ['kind', 'style', 'version']); assert.doesNotMatch(text, /content|client_id|lock|visibility|name/u);
  const pasted = applyPageBuilderStyle(tree, ['second', 'third'], parsePageBuilderStyleClipboard(text), definitions);
  assert.deepEqual(pasted.blocks[3]!.metadata.style, source.blocks[1]!.metadata.style);
  assert.deepEqual(pasted.blocks[3]!.content, tree.blocks[3]!.content);
  pasted.blocks[3]!.metadata.style!.responsive!.mobile!.padding = 'card';
  assert.equal(source.blocks[1]!.metadata.style!.responsive?.mobile?.padding, 'none');
  const incompatible = [{ key: 'core.heading', supports: ['align'] }, { key: 'core.text', supports: [] }] as never;
  assert.throws(() => applyPageBuilderStyle(tree, ['first', 'second'], { align: 'end' }, incompatible), /does not support/u);
  assert.throws(() => applyPageBuilderStyle(tree, ['nested'], {}, []), /unavailable/u);
  assert.throws(() => applyPageBuilderStyle(tree, ['missing'], {}, definitions), /unavailable/u);
  const reset = applyPageBuilderStyle(source, ['first'], null, definitions); assert.deepEqual(reset, tree);
  for (const payload of ['bad', '{}', JSON.stringify({ version: 1, kind: 'block-style', style: {}, content: {} }), JSON.stringify({ version: 2, kind: 'block-style', style: {} }), JSON.stringify({ version: 1, kind: 'block-style', style: { color: 'red' } }), 'x'.repeat(4097)]) assert.throws(() => parsePageBuilderStyleClipboard(payload));
});
