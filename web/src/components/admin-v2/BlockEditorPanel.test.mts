import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import type { BlockTree } from '@platform/api-client';
import { assertBlockTreeAuthoringTransition } from '../../../../core/ui/src/block-editor-model.ts';
import { validatePageBuilderTree } from '../../../../core/ui/src/page-builder-model.ts';
import { applyPageBuilderCommand, pageBuilderCommandIntent } from '../../../../core/ui/src/page-builder-commands.ts';
import { appendPageEditorHistory, type PageEditorHistory } from './pageEditorHistory.ts';
import { samePageBlocks } from './contentPersistence.ts';

const sourceURL = new URL('./BlockEditorPanel.tsx', import.meta.url);

test('uses the scoped catalog, schema inspector, revisioned tree, and active Theme preview', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const canvas = await readFile(new URL('../../../../core/ui/src/page-builder.tsx', import.meta.url), 'utf8');
  assert.match(source, /useBlockTypes/u);
  assert.match(source, /useAdminPostBlocks/u);
  assert.match(source, /useReplaceAdminPostBlocks/u);
  assert.match(canvas, /BlockInspector/u);
  assert.match(source, /createInstalledBlockTheme\(activeTheme\.blockTheme/u);
  assert.match(source, /revision: history\.present\.revision/u);
  assert.match(source, /const localizedDefinitions = definitions\.map/u);
  assert.match(source, /BlockConditionControls/u);
  assert.match(source, /definition=\{definition\} block=\{block\}/u);
  assert.doesNotMatch(source, /siteHref, tree, __|\[activeTheme, definitions, unavailableMessage, siteHref, tree, __\]/u, 'Draft edits cannot replace renderer component identities and remount nested inline editors.');
});

test('provides bounded history, keyboard movement, duplicate, transform, import, and complete states', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const canvas = await readFile(new URL('../../../../core/ui/src/page-builder.tsx', import.meta.url), 'utf8');
  assert.match(source, /MAX_HISTORY = PAGE_EDITOR_HISTORY_LIMIT/u);
  assert.match(source, /appendPageEditorHistory\(current, next, historyGroup\.current, group\)/u);
  assert.match(source, /\['z', 'y'\]\.includes\(event\.key\.toLowerCase\(\)\)/u);
  assert.match(source, /event\.stopPropagation\(\)/u);
  assert.match(canvas, /event\.altKey/u);
  assert.match(canvas, /type: 'duplicate'/u);
  assert.match(source, /type: 'transform'/u);
  assert.match(source, /Import Markdown/u);
  assert.match(source, /LoadingState/u);
  assert.match(source, /ErrorState/u);
  assert.match(source, /Another author saved blocks first/u);
  assert.match(source, /Compare latest/u);
  assert.match(source, /Discard local draft/u);
  assert.match(source, /Block changes saved/u);
  assert.match(canvas, /data-builder-panel/u);
  assert.match(source, /previewViewport/u);
  assert.match(canvas, /Page block canvas/u);
  assert.match(source, /onSaveDocument/u);
  assert.match(source, /getDraft:/u);
  assert.match(source, /onDraftChange/u);
  assert.match(source, /samePageBlocks\(result\.data\.blocks, submittedDraft\.blocks\)/u);
});

test('the Page toolbar receives the owning help while Post screens retain their existing Help control', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const workspace = await readFile(new URL('./ContentWorkspace.tsx', import.meta.url), 'utf8');
  assert.match(source, /help\?: ReactNode/u);
  assert.match(source, /<PageEditorToolbar[\s\S]*?help=\{help\}/u);
  assert.match(workspace, /<BlockEditorPanel[\s\S]*?help=\{__\(`/u);
  assert.match(workspace, /resolvedContentType !== 'page' && <AdminScreenMeta help=/u);
});


// Execute the actual host admission callback; Core owns structural policy, browser gates own DOM behavior.
async function admission(tree: BlockTree) {
  const source = await readFile(sourceURL, 'utf8');
  const parsed = ts.createSourceFile('BlockEditorPanel.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let callback: ts.FunctionDeclaration | undefined;
  let restoreCallback: ts.ArrowFunction | undefined;
  function visit(node: ts.Node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'changeTree') callback = node;
    if (ts.isPropertyAssignment(node) && node.name.getText(parsed) === 'restoreDraft' && ts.isArrowFunction(node.initializer)) restoreCallback = node.initializer;
    ts.forEachChild(node, visit);
  }
  visit(parsed); assert.ok(callback); assert.ok(restoreCallback);
  const history: PageEditorHistory = { past: [], present: tree, future: [] };
  const scope = {
    latestHistory: { current: history }, mounted: { current: true }, currentOwner: { current: tree.post_id }, historyGroup: { current: undefined }, postId: tree.post_id,
    disabled: false, documentSaving: false, replace: { isPending: false, reset() {} }, saving: { current: false }, selectedId: undefined,
    editValidity: { current: true }, catalog: { data: { items: [] }, error: undefined as Error | undefined }, structuredClone,
    validatePageBuilderTree, assertBlockTreeAuthoringTransition, samePageBlocks, appendPageEditorHistory,
    setHistory() {}, setNotice() {}, setValidationError() {}, setLatestConflict() {}, setSelectedId() {}, __: (message: string) => message,
  };
  const context = vm.createContext(scope);
  vm.runInContext(ts.transpileModule(callback.getText(parsed), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  vm.runInContext(ts.transpileModule(`const restoreDraft = ${restoreCallback.getText(parsed)};`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return { scope, change: vm.runInContext('changeTree', context) as (next: BlockTree, group?: string, intent?: Parameters<typeof assertBlockTreeAuthoringTransition>[2], recovery?: boolean) => boolean,
    restore: vm.runInContext('restoreDraft', context) as (snapshot: BlockTree) => boolean };
}

test('host admission rejects protected replacement and stale/foreign drafts before recording history', async () => {
  const tree: BlockTree = { post_id: '12', revision: 'A'.repeat(43), blocks: [
    { client_id: 'protected', block_type: 'plugin.unavailable', parent_client_id: null, sort_order: 0, content: { opaque: ['retained'] }, metadata: { lock: { move: true, remove: true } } },
    { client_id: 'neighbor', block_type: 'core.text', parent_client_id: null, sort_order: 1, content: { text: 'Before' }, metadata: {} },
  ] };
  const { scope, change } = await admission(tree);
  const before = structuredClone(tree);
  assert.equal(change(null as unknown as BlockTree), false);
  assert.equal(change({ post_id: tree.post_id } as BlockTree), false);
  assert.equal(change({ ...tree, blocks: [] }), false);
  assert.equal(change({ ...tree, revision: 'B'.repeat(43) }), false);
  assert.equal(change({ ...tree, post_id: '99' }), false);
  assert.equal(scope.latestHistory.current.present, tree); assert.equal(scope.latestHistory.current.past.length, 0);
  const command = { type: 'move' as const, client_ids: ['neighbor'], parent_client_id: null, index: 0 };
  const moved = applyPageBuilderCommand(tree, command);
  assert.equal(change(moved), false);
  assert.equal(change(moved, undefined, pageBuilderCommandIntent(command, tree)), true);
  assert.equal(scope.latestHistory.current.past.length, 1);
  assert.deepEqual(tree, before);
});

test('host explicit metadata edits and trusted revision recovery share canonical history without bypassing pending guards', async () => {
  const tree: BlockTree = { post_id: '12', revision: 'A'.repeat(43), blocks: [{ client_id: 'protected', block_type: 'core.text', parent_client_id: null, sort_order: 0, content: {}, metadata: { lock: { move: true, remove: true } } }] };
  const { scope, change } = await admission(tree);
  const command = { type: 'lock' as const, client_id: 'protected', lock: null };
  const unlocked = applyPageBuilderCommand(tree, command);
  assert.equal(change(unlocked), false);
  assert.equal(change(unlocked, undefined, pageBuilderCommandIntent(command, tree)), true);
  assert.equal(scope.latestHistory.current.past.length, 1);
  assert.equal(change(tree, undefined, undefined, true), true);
  assert.equal(scope.latestHistory.current.past.length, 2);
  scope.mounted.current = false;
  assert.equal(change(unlocked, undefined, undefined, true), false);
  scope.mounted.current = true; scope.currentOwner.current = '99';
  assert.equal(change(unlocked, undefined, undefined, true), false);
  scope.currentOwner.current = tree.post_id;
  scope.documentSaving = true;
  assert.equal(change(unlocked, undefined, undefined, true), false);
  scope.documentSaving = false; scope.replace.isPending = true;
  assert.equal(change(unlocked, undefined, pageBuilderCommandIntent(command, tree)), false);
  scope.replace.isPending = false;
  assert.equal(change({ ...tree, blocks: [] }, undefined, undefined, true), true);
  assert.equal(scope.latestHistory.current.past.length, 3);
});

test('snapshot restoration accepts unchanged blocks without history and rejects unavailable or foreign admission', async () => {
  const tree: BlockTree = { post_id: '12', revision: 'A'.repeat(43), blocks: [
    { client_id: 'text', block_type: 'core.text', parent_client_id: null, sort_order: 0, content: { text: 'Saved' }, metadata: {} },
  ] };
  const { scope, restore } = await admission(tree);
  assert.equal(restore({ ...structuredClone(tree), revision: 'B'.repeat(43) }), true, 'Metadata-only recovery can reuse identical blocks and the current save revision.');
  assert.equal(scope.latestHistory.current.present, tree);
  assert.equal(scope.latestHistory.current.past.length, 0);
  const changed = structuredClone(tree); changed.blocks[0]!.content.text = 'Recovered';
  assert.equal(restore(changed), true);
  assert.equal(scope.latestHistory.current.past.length, 1);
  assert.equal(scope.latestHistory.current.present.blocks[0]!.content.text, 'Recovered');
  assert.equal(scope.latestHistory.current.present.revision, tree.revision);
  const previous = scope.latestHistory.current;
  const reject = (label: string) => {
    assert.equal(restore(structuredClone(previous.present)), false, `${label} must also reject an identical snapshot.`);
    assert.equal(restore(tree), false, label);
    assert.equal(scope.latestHistory.current, previous);
  };
  scope.disabled = true; reject('disabled'); scope.disabled = false;
  scope.documentSaving = true; reject('document pending'); scope.documentSaving = false;
  scope.replace.isPending = true; reject('blocks pending'); scope.replace.isPending = false;
  scope.saving.current = true; reject('in-flight save'); scope.saving.current = false;
  scope.mounted.current = false; reject('unmounted'); scope.mounted.current = true;
  scope.currentOwner.current = '99'; reject('owner changed'); scope.currentOwner.current = tree.post_id;
  scope.postId = '99'; reject('stale callback'); scope.postId = tree.post_id;
  scope.editValidity.current = false; reject('unapplied invalid edit'); scope.editValidity.current = true;
  scope.catalog.error = new Error('offline'); reject('catalog unavailable'); scope.catalog.error = undefined;
  Reflect.set(scope.catalog, 'data', undefined); reject('catalog loading'); scope.catalog.data = { items: [] };
  Reflect.set(scope.latestHistory, 'current', undefined);
  assert.equal(restore(tree), false, 'The initial remote tree has not loaded.');
  scope.latestHistory.current = previous;
  assert.equal(restore({ ...tree, post_id: '99' }), false);
  assert.equal(restore({ ...tree, blocks: [{ ...tree.blocks[0]!, metadata: null }] } as unknown as BlockTree), false);
  assert.equal(restore(null as unknown as BlockTree), false);
  assert.equal(scope.latestHistory.current, previous);
});

test('unchanged recovery clears a prior malformed snapshot alert without adding history', async () => {
  const tree: BlockTree = { post_id: '12', revision: 'A'.repeat(43), blocks: [] };
  const { scope, restore } = await admission(tree);
  let validation = '', notice = 'Previous save failed', conflict: BlockTree | undefined = tree, resets = 0;
  scope.setValidationError = (message = '') => { validation = message; };
  scope.setNotice = (message = '') => { notice = message; };
  scope.setLatestConflict = (value?: BlockTree) => { conflict = value; };
  scope.replace.reset = () => { resets++; };
  const history = scope.latestHistory.current;
  assert.equal(restore(null as unknown as BlockTree), false);
  assert.equal(validation, 'The block change is invalid.');
  assert.equal(restore(structuredClone(tree)), true);
  assert.equal(validation, ''); assert.equal(notice, ''); assert.equal(conflict, undefined); assert.equal(resets, 1);
  assert.equal(scope.latestHistory.current, history);
  assert.equal(history.past.length, 0);
});

test('draft readiness waits for the remote tree, catalog and valid staged edits before exposing recovery', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const syntax = ts.createSourceFile('BlockEditorPanel.tsx', source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  let effect: ts.ArrowFunction | undefined;
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node) && node.expression.getText(syntax) === 'useEffect' && node.arguments[0]
      && ts.isArrowFunction(node.arguments[0]) && node.arguments[0].getText(syntax).includes('onDraftChange?.')) effect = node.arguments[0];
    ts.forEachChild(node, visit);
  }
  visit(syntax); assert.ok(effect);
  const tree: BlockTree = { post_id: '12', revision: 'A'.repeat(43), blocks: [] };
  for (const kind of ['tree-loading', 'catalog-loading', 'catalog-error', 'invalid', 'ready'] as const) {
    const receipts: (BlockTree | undefined)[] = [];
    const context = vm.createContext({ tree: kind === 'tree-loading' ? undefined : tree, editValid: kind !== 'invalid',
      catalog: { data: kind === 'catalog-loading' ? undefined : { items: [] }, error: kind === 'catalog-error' ? new Error('offline') : undefined },
      structuredClone, onDraftChange: (draft: BlockTree | undefined) => receipts.push(draft) });
    const code = ts.transpileModule(`(${effect.getText(syntax)})();`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    vm.runInContext(code, context);
    assert.equal(receipts.length, 1);
    if (kind === 'ready') { assert.deepEqual(receipts[0], tree); assert.notEqual(receipts[0], tree); }
    else assert.equal(receipts[0], undefined, kind);
  }
});
