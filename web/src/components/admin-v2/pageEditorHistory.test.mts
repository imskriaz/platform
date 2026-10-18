import assert from 'node:assert/strict';
import test from 'node:test';
import type { BlockTree } from '@platform/api-client';
import { appendPageEditorHistory, PAGE_EDITOR_HISTORY_LIMIT, type PageEditorHistory } from './pageEditorHistory.ts';

const tree: BlockTree = { post_id: '12', revision: 'A'.repeat(43), blocks: [{ metadata: {}, client_id: 'title', block_type: 'core.heading', parent_client_id: null, sort_order: 0, content: { text: 'Original', custom: { retained: true } } }] };
const edit = (text: string): BlockTree => ({ ...tree, blocks: [{ ...tree.blocks[0]!, content: { ...tree.blocks[0]!.content, text } }] });
const initial: PageEditorHistory = { past: [], present: tree, future: [] };

test('each keystroke is canonical while a complete inline session is one undo step', () => {
  const first = appendPageEditorHistory(initial, edit('H'), undefined, 'session');
  const final = appendPageEditorHistory(first.history, edit('Hello'), first.group, 'session');
  assert.equal(final.history.present.blocks[0]!.content.text, 'Hello');
  assert.deepEqual(final.history.past, [tree]);
  assert.deepEqual(final.history.present.blocks[0]!.content.custom, { retained: true });
  assert.equal(initial.present.blocks[0]!.content.text, 'Original');
});

test('Escape removes only the cancelled session and retains preceding authored changes', () => {
  const earlier = appendPageEditorHistory(initial, edit('Earlier'));
  const typing = appendPageEditorHistory(earlier.history, edit('Typing'), earlier.group, 'session');
  const cancelled = appendPageEditorHistory(typing.history, edit('Earlier'), typing.group, 'session');
  assert.deepEqual(cancelled.history, earlier.history);
  assert.equal(cancelled.group, undefined);
});

test('structural commands, later sessions and redo branches retain independent history', () => {
  const typing = appendPageEditorHistory(initial, edit('Typing'), undefined, 'first');
  const structure = { ...typing.history.present, blocks: [...typing.history.present.blocks, { metadata: {}, client_id: 'new', block_type: 'core.text', parent_client_id: null, sort_order: 1, content: { text: '' } }] };
  const inserted = appendPageEditorHistory(typing.history, structure, typing.group);
  assert.equal(inserted.group, undefined);
  assert.equal(inserted.history.past.length, 2);
  const later = appendPageEditorHistory(inserted.history, { ...structure, blocks: structure.blocks.map((block) => block.client_id === 'title' ? { ...block, content: { ...block.content, text: 'Later' } } : block) }, undefined, 'second');
  assert.equal(later.history.past.length, 3);
  assert.equal(later.history.present.blocks.length, 2);
  const branched = appendPageEditorHistory({ ...initial, future: [edit('Discarded redo')] }, edit('New branch'));
  assert.deepEqual(branched.history.future, []);
});

test('long authoring sessions remain bounded and cannot cross document or revision fences', () => {
  let history = initial;
  for (let index = 0; index < PAGE_EDITOR_HISTORY_LIMIT + 20; index += 1) history = appendPageEditorHistory(history, edit(String(index))).history;
  assert.equal(history.past.length, PAGE_EDITOR_HISTORY_LIMIT);
  assert.equal(history.past[0]!.blocks[0]!.content.text, '19');
  assert.throws(() => appendPageEditorHistory(history, { ...edit('Foreign'), post_id: '13' }));
  assert.throws(() => appendPageEditorHistory(history, { ...edit('Stale'), revision: 'B'.repeat(43) }));
});
