import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { createElement, useEffect, useRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as jsxRuntime from 'react/jsx-runtime';

const sourceURL = new URL('./ContentWorkspace.tsx', import.meta.url);

test('permalink display uses the saved API path for plain, localized and subdirectory Sites', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const syntax = ts.createSourceFile('ContentWorkspace.tsx', source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const component = syntax.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === 'ContentPermalinkEditor');
  assert.ok(component);
  const compiled = ts.transpileModule(`export ${component.getText(syntax)}`, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const module = { exports: {} as Record<string, unknown> };
  vm.runInNewContext(`(function(require,module,exports){${compiled}\n})(require,module,module.exports)`, {
    module, require: (name: string) => name === 'react/jsx-runtime' ? jsxRuntime : assert.fail(name),
    useAdminTranslations: () => (message: string) => message, useEffect, useRef, Input: 'input', Button: 'button',
  });
  const Component = module.exports.ContentPermalinkEditor as (props: Record<string, unknown>) => ReturnType<typeof createElement>;
  for (const [siteURL, permalinkPath, expected] of [
    ['https://site.test', '/?p=42', 'https://site.test/?p=42'],
    ['https://site.test/subsite/', '/bangla/?p=42', 'https://site.test/subsite/bangla/?p=42'],
    ['https://site.test/subsite', '/2026/saved-address/', 'https://site.test/subsite/2026/saved-address/'],
  ]) {
    const props = { postId: '42', slug: 'unsaved-slug', slugInput: 'unsaved-slug', siteURL, permalinkPath, editing: false, onEdit() {} };
    const html = renderToStaticMarkup(createElement(Component, props));
    assert.ok(html.includes(expected)); assert.equal(html.includes('unsaved-slug'), false);
    assert.equal(renderToStaticMarkup(createElement(Component, { ...props, postId: undefined })), '');
    assert.equal(renderToStaticMarkup(createElement(Component, { ...props, permalinkPath: undefined })), '');
  }
});

test('uses the canonical title and permalink controls in Page settings and existing Post headings', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /function ContentPermalinkEditor/);
  assert.match(source, /__\('Permalink'\)/);
  assert.match(source, /content-slug/);
  assert.match(source, /onEdit/);
  assert.match(source, /onSave/);
  assert.match(source, /onCancel/);
  assert.match(source, /event\.key === 'Escape'/);
  assert.match(source, /className="h-11 min-w-48 flex-1/u);
  assert.match(source, /className="min-h-11 rounded-none px-2" onClick=\{onEdit\}/u);
  assert.match(source, /<RichContentEditor value=\{draft\.body_markdown\}/);
  assert.match(source, /<BlockEditorPanel ref=\{blockEditorRef\}/);
  assert.match(source, /resolvedContentType === 'page'/);
  assert.doesNotMatch(source, /await blockEditorRef\.current\?\.save\(\)/);
  assert.match(source, /getDraft\(\)/u);
  assert.match(source, /blocks: \{ revision: submittedBlocks\.revision, blocks: submittedBlocks\.blocks \}/u);
  assert.match(source, /onSaveDocument=/u);
  assert.match(source, /pageSettings=\{pageSettings\}/u);
  assert.match(source, /layout=\{resolvedContentType === 'page' \? 'canvas' : 'panels'\}/u);
  assert.match(source, /dirty \|\| blockDirty/u);
  assert.match(source, /<PostCategoriesPanel locale=\{draft\.locale\} value=\{draft\.category_term_ids\}/);
  assert.match(source, /<PostTagsPanel locale=\{draft\.locale\} value=\{draft\.tag_term_ids\}/);
  assert.match(source, /expected_category_term_ids/);
  assert.match(source, /expected_tag_term_ids/);
  assert.doesNotMatch(source, /id: 'address'/);
  assert.doesNotMatch(source, />← \{label\}s</);
  assert.match(source, /href=\{`\$\{listPath\}\/new\$\{listQuery\}`\}>\{__\('Add New'\)\}/);
  assert.match(source, /const pageSettings = <fieldset[^>]+>\{resetTranslationAction\}\{titleField\}\{permalinkField\}/u);
  assert.doesNotMatch(source, /const pageSettings = <fieldset[^>]+>\{documentActions\}/u);
  assert.match(source, /const documentActions = item \? <div className="theme-row">\s*\{resetTranslationAction\}/u);
});

test('a queued autosave rechecks the current Page draft before admitting a write or changing its notice', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const syntax = ts.createSourceFile('ContentWorkspace.tsx', source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  let callback: ts.ArrowFunction | undefined;
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.expression.getText(syntax) === 'window.setTimeout' && node.arguments[0]
      && ts.isArrowFunction(node.arguments[0]) && node.arguments[0].getText(syntax).includes('const snapshotBlocks')) callback = node.arguments[0];
    ts.forEachChild(node, visit);
  };
  visit(syntax); assert.ok(callback);
  const compiled = ts.transpileModule(`export const timer = ${callback.getText(syntax)};`, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
  } }).outputText;
  const blocks = { post_id: '42', revision: 'a'.repeat(43), blocks: [] };
  for (const kind of ['missing', 'foreign', 'valid-empty', 'valid-content', 'post', 'stale-scope', 'offline', 'duplicate', 'admission'] as const) {
    const writes: unknown[] = []; const notices: string[] = [];
    const autosavePending = { current: kind === 'duplicate' ? Promise.resolve() : undefined as Promise<unknown> | undefined };
    const autosaveAbort = { current: undefined as AbortController | undefined };
    const module = { exports: {} as { timer?: () => void } };
    const snapshot = kind === 'missing' ? undefined : kind === 'foreign' ? { ...blocks, post_id: '99' }
      : kind === 'valid-content' ? { ...blocks, blocks: [{ metadata: {}, client_id: 'text', block_type: 'core.text', parent_client_id: null, sort_order: 0, content: { text: 'Latest' } }] } : blocks;
    vm.runInNewContext(`(function(module,exports){${compiled}\n})(module,module.exports)`, {
      module, autosaveScope: 'owner', scope: 'owner', scopeRef: { current: kind === 'stale-scope' ? 'other' : 'owner' },
      autosavePending, mutationAdmission: { current: kind === 'admission' }, navigator: { onLine: kind !== 'offline' },
      setAutosavePaused() {}, setAutosaveNotice: (notice: string) => notices.push(notice), setAutosaveEpoch() {},
      resolvedContentType: kind === 'post' ? 'post' : 'page', blockEditorRef: { current: { getDraft: () => snapshot } },
      AbortController, autosaveAbort, item: { id: '42', revision: blocks.revision }, baseRevision: blocks.revision,
      draft: { title: 'Page', slug: 'page', body_markdown: '' }, contentSlug: (value: string) => value,
      baseCategoryIds: [], baseTagIds: [], lastAutosaveSnapshot: { current: '' },
      writeAutosave: (command: unknown) => { writes.push(command); return Promise.resolve(); },
    });
    module.exports.timer!(); await autosavePending.current;
    const normal = ['valid-empty', 'valid-content', 'post'].includes(kind);
    assert.equal(writes.length, normal ? 1 : 0, kind);
    if (normal) {
      const command = writes[0] as { input: { snapshot: { blocks?: unknown } } };
      if (kind === 'post') assert.equal(command.input.snapshot.blocks, undefined);
      else assert.equal(JSON.stringify(command.input.snapshot.blocks), JSON.stringify({ revision: snapshot!.revision, blocks: snapshot!.blocks }));
    } else if (kind !== 'offline') { assert.equal(notices.length, 0, kind); assert.equal(autosaveAbort.current, undefined, kind); }
  }
});

test('durable Page autosave and uncertain publication use canonical recovery without reconnect writes', async () => {
  const source = await readFile(sourceURL, 'utf8');
  assert.match(source, /onDraftChange=\{setBlockDraft\}/u);
  assert.match(source, /networkMode: 'always'/u);
  assert.match(source, /autosaveAbort\.current\?\.abort\(\)/u);
  assert.match(source, /await autosavePending\.current/u);
  assert.match(source, /savedPostMatchesInput\(confirmed, recovery\.input, tree\)/u);
  assert.match(source, /restoreDraft\(\{ post_id: item\.id, \.\.\.snapshot\.blocks \}\)/u);
  assert.match(source, /confirmed\.revision !== latest\.revision/u);
  assert.match(source, /documentRecovery\) return false/u);
  assert.match(source, /if \(!navigator\.onLine\)/u);
  assert.doesNotMatch(source, /addEventListener\('online'/u);
});

test('autosave and revision recovery wait for the current Page tree and keep metadata unchanged when blocks reject', async () => {
  const source = await readFile(sourceURL, 'utf8');
  const syntax = ts.createSourceFile('ContentWorkspace.tsx', source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  let callback: ts.FunctionDeclaration | undefined, readiness: ts.Expression | undefined, review: ts.JsxElement | undefined;
  function visit(node: ts.Node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === 'loadSnapshot') callback = node;
    if (ts.isVariableDeclaration(node) && node.name.getText(syntax) === 'blockRecoveryPending') readiness = node.initializer;
    if (ts.isJsxElement(node) && node.openingElement.attributes.properties.some(attribute => ts.isJsxAttribute(attribute)
      && attribute.name.getText(syntax) === 'onClick' && attribute.initializer?.getText(syntax) === '{restoreAutosave}')) review = node;
    ts.forEachChild(node, visit);
  }
  visit(syntax); assert.ok(callback); assert.ok(readiness); assert.ok(review);
  const snapshot = { locale: 'en', title: 'Recovered title', slug: 'recovered', body_markdown: '', status: 'draft',
    blocks: { revision: 'A'.repeat(43), blocks: [] } };
  for (const kind of ['loading', 'foreign', 'pending', 'conflict', 'rejected', 'ready', 'post'] as const) {
    let draft = { title: 'Saved title' }, dirty = false, restorations = 0;
    const notices: string[] = [];
    const scope = { resolvedContentType: kind === 'post' ? 'post' : 'page', item: { id: '42' },
      blockDraft: kind === 'loading' ? undefined : { post_id: kind === 'foreign' ? '99' : '42' },
      pending: kind === 'pending', documentRecovery: kind === 'conflict' ? {} : undefined,
      blockEditorRef: { current: { restoreDraft: (tree: { post_id: string }) => { assert.equal(tree.post_id, '42'); restorations++; return kind !== 'rejected'; } } },
      setDraft: (update: (current: typeof draft) => typeof draft) => { draft = update(draft); },
      setDirty: (value: boolean) => { dirty = value; }, setNotice: (notice: string) => notices.push(notice),
      __: (message: string) => message, Button: 'button', restoreAutosave() {},
    };
    const context = vm.createContext(scope);
    const compiled = ts.transpileModule(`const blockRecoveryPending = ${readiness.getText(syntax)};\n${callback.getText(syntax)}`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInContext(compiled, context);
    const load = vm.runInContext('loadSnapshot', context) as (value: unknown, notice: string) => void;
    load(kind === 'post' ? { ...snapshot, blocks: undefined } : snapshot, 'Recovered');
    const ready = kind === 'ready' || kind === 'post';
    assert.equal(dirty, ready, kind);
    assert.equal(draft.title, ready ? 'Recovered title' : 'Saved title', kind);
    assert.equal(restorations, kind === 'ready' || kind === 'rejected' ? 1 : 0, kind);
    assert.deepEqual(notices, ready ? ['Recovered'] : kind === 'rejected' ? ['The saved blocks could not be loaded. Your changes remain in this editor.'] : [], kind);
    const module = { exports: {} as { Review?: () => ReturnType<typeof createElement> } };
    const button = ts.transpileModule(`export const Review = () => (${review.getText(syntax)});`, { compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
    } }).outputText;
    Object.assign(scope, { module, require: (name: string) => name === 'react/jsx-runtime' ? jsxRuntime : assert.fail(name) });
    vm.runInContext(`(function(require,module,exports){${button}\n})(require,module,module.exports)`, context);
    const markup = renderToStaticMarkup(createElement(module.exports.Review!));
    assert.equal(markup.includes('disabled=""'), ['loading', 'foreign', 'pending'].includes(kind), kind);
  }
  assert.match(source, /<ContentRevisionsPanel[^>]*disabled=\{pending \|\| Boolean\(documentRecovery\) \|\| blockRecoveryPending\}/u);
});

test('protects unsaved work and confirms only permanent content deletion', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /navigationDirty\.current = dirty \|\| blockDirty \|\| pending/u);
  assert.match(source, /useUnsavedChanges\(\(\) => navigationDirty\.current/u);
  assert.match(source, /__\(pending \? 'Deleting…' : 'Delete permanently'\)/u);
  assert.match(source, /__\('will be removed and cannot be restored\.'\)/u);
  assert.match(source, /__\('This translation and its blocks will be deleted\. The primary-language fallback will be restored\.'\)/u);
  assert.match(source, /onTrash=\{\(\) => save\('archived'\)\}/);
});

test('drives post list columns and parent editing from the registered post type', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /useAdminPostTypes\(\)/);
  assert.match(source, /contentListFeatures\(definition\)/);
  assert.match(source, /features\.author/);
  assert.match(source, /features\.categories/);
  assert.match(source, /features\.tags/);
  assert.match(source, /features\.comments/);
  assert.match(source, /arrangeContentHierarchy\(list\.data\?\.items \?\? \[\], features\.hierarchical\)/);
  assert.match(source, /features\.hierarchical/);
  assert.match(source, /editorFeatures\.excerpt/);
  assert.match(source, /editorFeatures\.hierarchical && editorFeatures\.pageAttributes/);
  assert.match(source, /parent_candidates/);
  assert.match(source, /parent_post_id: draft\.parent_post_id/);
  assert.match(source, /menu_order: draft\.menu_order/);
  assert.match(source, /id="content-menu-order"/);
  assert.match(source, /aria-controls="publish-language-settings"/u);
  assert.match(source, /__\(editing \? 'OK' : 'Edit'\)/u);
  assert.match(source, /function PublishLanguage\(/u);
  assert.match(source, /id: 'sites', title: __\('Sites'\)/u);
  assert.match(source, /function DistributionSitesPanel\(/u);
  assert.doesNotMatch(source, /function PublishLanguageAndSites\(/u);
  assert.match(source, /item\.author_display_name/);
  assert.match(source, /item\.category_terms/);
  assert.match(source, /item\.tag_terms/);
  assert.match(source, /item\.comment_count/);
  assert.match(source, /contentListPreferenceKey\(contentType\)/);
  assert.match(source, /parseContentListPreferences\(stored\)/);
  assert.match(source, /serializeContentListPreferences\(pageSize, hiddenColumns\)/);
  assert.match(source, /locale: requestedLanguage \|\| undefined/u);
  const listCall = source.match(/const list = useAdminPosts\(([\s\S]*?)\n {2}\);/u)?.[1];
  assert.ok(listCall);
  assert.doesNotMatch(listCall.replace(/\/\/[^\n]*/gu, ''), /enabled:/u);
  assert.match(source, /useAdminLanguageSelection/u);
  assert.match(source, /primaryLocale: siteSettings\.data\?\.primary_locale \?\? null/u);
  assert.match(source, /selectedLanguage\?\.locale \?\? editorOptions\.data\.primary_locale/u);
  assert.match(source, /async function creationLocale\(\): Promise<string>/u);
  assert.match(source, /const refreshed = await editorOptions\.refetch\(\)/u);
  assert.match(source, /locale: normalizedDraft\.locale/u);
  assert.match(source, /const normalizedDraft = \{ \.\.\.draft, slug, locale: locale \|\| draft\.locale \};/u);
  assert.match(source, /postUpdate\(\{ \.\.\.created, \.\.\.normalizedDraft \}, 'draft', created\)/u);
  assert.match(source, /key === 'locale' \? \{\s*translation_post_id: null, parent_post_id: null, category_term_ids: \[\], tag_term_ids: \[\]/u);
  assert.match(source, /newPostTranslation\(fallbackSource, requestedLocale\)/u);
  assert.doesNotMatch(source, /listParameters\.set\('language'/u);
  assert.doesNotMatch(source, /key: 'address'/);
});

test('treats omitted translation arrays as an empty recovery-safe projection', async () => {
  const source = await readFile(new URL('./ContentWorkspace.tsx', import.meta.url), 'utf8');
  assert.match(source, /item\?\.translations\?\.find\(\(translation\)/u);
  assert.match(source, /item\.translations\?\.find\(\(translation\)/u);
});


test('all creation entry points use durable recovery and retain later edits after partial success', async () => {
  const source = await readFile(sourceURL, 'utf8');
  assert.equal((source.match(/beginPostCreation\(mutationScope, desiredCreation, window\.sessionStorage\)/gu) ?? []).length, 2);
  assert.equal((source.match(/create\.mutateAsync\(command\)/gu) ?? []).length, 2);
  assert.doesNotMatch(source, /create\.mutateAsync\(\{/u);
  assert.match(source, /pendingPostCreation\(scope, window\.sessionStorage\)/u);
  assert.match(source, /setProvisionalItem\(\{ scope: mutationScope, post: confirmedDraft, baselineRevision: detail\.data\?\.revision \}\)/u);
  const editorCreation = source.slice(source.indexOf('async function createEditorDraft('), source.indexOf('function createDraftForFeaturedMedia('));
  assert.match(editorCreation, /confirmedDraft = created;/u);
  assert.match(editorCreation, /setProvisionalItem\(\{ scope: mutationScope, post: confirmedDraft, baselineRevision: detail\.data\?\.revision \}\)/u);
  assert.match(editorCreation, /setBaseRevision\(confirmedDraft\.revision\)/u);
  assert.match(source, /confirmedDraft = await update\.mutateAsync/u);
  assert.match(source, /discardPostCreation\(scope, window\.sessionStorage\)/u);
  assert.match(source, /environment\.data\?\.user\.id/u);
  assert.match(source, /A previous save may already exist/u);
});
