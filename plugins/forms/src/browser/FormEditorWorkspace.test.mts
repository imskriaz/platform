import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as React from 'react';

const source = await readFile(new URL('./FormEditorWorkspace.tsx', import.meta.url), 'utf8')
  + await readFile(new URL('./FormWorkspaceHeader.tsx', import.meta.url), 'utf8');

test('uses the compact Gutenberg-style form work surface with connected views', () => {
  assert.match(source, /useSearchParams/);
  assert.match(source, /editorSectionFromSearch/);
  assert.match(source, /params\.set\('section'/);
  assert.match(source, /id="form-switcher"/);
  assert.match(source, /placeholder=\{__\('Search forms'\)\}/);
  assert.match(source, /__\('Manage all forms'\)/);
  assert.doesNotMatch(source, />Edit<\/(?:button|Button)>/);
  assert.doesNotMatch(source, /<AdminScreenMeta/);
  assert.match(source, /aria-label=\{__\('Form pages'\)\}/);
  assert.match(source, /showPageNavigation=\{false\}/);
  assert.match(source, /<SaveStateIcon/);
  assert.doesNotMatch(source, /<StatusBadge/);
  assert.doesNotMatch(source, /<MutationNotice/);
  assert.match(source, /__\('Settings'\)/);
  assert.match(source, /__\('Form settings'\)/);
  assert.match(source, /__\('Confirmations'\)/);
  assert.match(source, /__\('Notifications'\)/);
  assert.match(source, /__\('Entries'\)/);
  assert.match(source, /'Save form'/);
  assert.match(source, /<FieldSchemaBuilder/);
  assert.match(source, /latestDraft\.current = draft/);
  assert.match(source, /addPage\(current\.schema/);
  assert.match(source, /fieldSubmissionSchemaIssues/);
  assert.match(source, /Resolve these field issues before publishing/);
  assert.match(source, /form-confirmation-message/);
  assert.match(source, /__\('Export definition'\)/);
  assert.match(source, /__\('Import definition'\)/);
  assert.match(source, /__\('Save as template'\)/);
  assert.match(source, /SaveTemplateDialog/);
  assert.match(source, /Add conditional confirmation/);
  assert.match(source, /All conditions/);
  assert.match(source, /Any condition/);
  assert.match(source, /SettingsScreen/);
  assert.match(source, /Enable honeypot spam protection/);
  assert.match(source, /spam_protection: \{ honeypot: checked === true \}/);
  assert.match(source, /downloadFormDefinition/);
  assert.match(source, /setRecentFieldKeys\(readKeys\('platform\.form-builder\.recent-fields', 5\)\)/);
  assert.match(source, /setFavoriteFieldKeys\(readKeys\('platform\.form-builder\.favorite-fields', 20\)\)/);
  assert.doesNotMatch(source, /value="build">Build/);
  assert.doesNotMatch(source, />Preview</);
  assert.doesNotMatch(source, /FormRespondentPreview|onSelect\('preview'\)|section === 'preview'/u);
});

const workspaceSource = await readFile(new URL('./FormEditorWorkspace.tsx', import.meta.url), 'utf8');
const workspaceTree = ts.createSourceFile('FormEditorWorkspace.tsx', workspaceSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function declaration(name: string): ts.Node {
  let found: ts.Node | undefined;
  const visit = (node: ts.Node) => {
    if ((ts.isVariableDeclaration(node) || ts.isFunctionDeclaration(node)) && node.name?.getText(workspaceTree) === name) found = node;
    ts.forEachChild(node, visit);
  };
  visit(workspaceTree); assert.ok(found, name); return found;
}

test('editor sections use the builder for removed preview and preserve supported settings links', () => {
  const javascript = ts.transpileModule(`const ${declaration('editorSections').getText(workspaceTree)};\n${declaration('editorSectionFromSearch').getText(workspaceTree)}\neditorSectionFromSearch;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  const readSection = vm.runInNewContext(javascript) as (search: URLSearchParams) => string;
  for (const section of ['edit', 'settings', 'confirmations', 'notifications', 'pdf']) assert.equal(readSection(new URLSearchParams({ section })), section);
  for (const section of ['preview', 'missing', '']) assert.equal(readSection(new URLSearchParams({ section })), 'edit');
});

test('Radix editor keeps native visual defaults and stable settings panel identities', () => {
  assert.match(workspaceSource, /from '@radix-ui\/themes'/u);
  assert.match(workspaceSource, /<TabNav\.Root/u);
  assert.match(workspaceSource, /<TabNav\.Link[^>]*active=.*asChild/u);
  for (const section of ['settings', 'confirmations', 'notifications', 'pdf']) {
    assert.ok(workspaceSource.includes(`<Tabs.Content value="${section}" forceMount hidden={section !== '${section}'}`));
  }
  assert.match(workspaceSource, /controls=\{formSettingsControls\}/u);
  assert.match(workspaceSource, /useMemo\(\(\) => localizeAdminSchema\(formSettingsSchema, __\), \[localizeAdminSchema, __\]\)/u, 'Settings controls retain their React identity while native popups are open.');
  assert.doesNotMatch(workspaceSource, /toolbarItemClass|NativeSelect|DialogContent|\bmin-h-11\b|rounded-\[|(?:bg|text|border)-\[var\(/u);
  assert.match(workspaceSource, /condition\.field_key && !fields\.some/u, 'An empty stale condition key must not create an invalid empty Radix Select item');
});

test('settings controls preserve schema values, accessibility, locks and validation with native Radix fields', () => {
  const registry = declaration('formSettingsControls') as ts.VariableDeclaration;
  const javascript = ts.transpileModule(`return ${registry.initializer!.getText(workspaceTree)};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
  }).outputText;
  const controls = new Function('React', 'Input', 'Textarea', 'Select', 'Checkbox', javascript)(React, 'input', 'textarea', { Root: 'select', Trigger: 'trigger', Content: 'content', Item: 'option' }, 'checkbox') as Record<string, (props: Record<string, unknown>) => React.ReactElement<Record<string, unknown>>>;
  let changed: unknown;
  const props = { controlId: 'name', describedBy: 'name-help', disabled: true, invalid: true, labelledBy: 'name-label', name: 'name',
    resolved: { readOnly: true, required: true, value: 'Saved value', general: { placeholder: 'Name' } }, options: [{ value: 'draft', label: 'Draft' }], onChange: (value: unknown) => { changed = value; } };
  for (const key of ['text_input', 'textarea']) {
    const control = controls[key]!(props).props;
    for (const [attribute, expected] of Object.entries({ id: 'name', name: 'name', 'aria-describedby': 'name-help', 'aria-invalid': true, 'aria-labelledby': 'name-label', disabled: true, readOnly: true, required: true, value: 'Saved value' })) assert.equal(control[attribute], expected);
    (control.onChange as (event: unknown) => void)({ currentTarget: { value: 'New value' } }); assert.equal(changed, 'New value');
  }
  const select = controls.select!(props).props;
  assert.equal(select.disabled, true); assert.equal(select.required, true); assert.equal(select.value, 'Saved value');
  (select.onValueChange as (value: string) => void)('draft'); assert.equal(changed, 'draft');
  const toggle = controls.toggle!({ ...props, resolved: { ...props.resolved, value: true } }).props;
  assert.equal(toggle.checked, true); assert.equal(toggle.disabled, true);
  (toggle.onCheckedChange as (value: boolean | string) => void)(false); assert.equal(changed, false);
  (toggle.onCheckedChange as (value: boolean | string) => void)('indeterminate'); assert.equal(changed, false);
});

test('template saves admit one request and ignore late replies after owner replacement or unmount', async () => {
  const submit = declaration('submit') as ts.VariableDeclaration;
  const javascript = ts.transpileModule(`(${submit.initializer!.getText(workspaceTree)})`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  for (const outcome of ['saved', 'failed', 'replaced', 'unmounted']) {
    const draft = { id: '7', schema: { groups: [] } };
    const templateSaving = { current: false }, templateMounted = { current: true }, templateOwner = { current: draft };
    const state = { requests: 0, closes: 0, pending: false, error: false };
    let accept!: () => void, fail!: (error: Error) => void;
    const context = { name: ' Reusable ', description: ' Layout ', draft, templateSaving, templateMounted, templateOwner,
      setPending: (value: boolean) => { state.pending = value; }, setError: (value: boolean) => { state.error = value; },
      onOpenChange: (value: boolean) => { assert.equal(value, false); state.closes++; },
      saveFormTemplate: async (input: unknown) => { state.requests++; assert.equal(JSON.stringify(input), JSON.stringify({ name: 'Reusable', description: 'Layout', schema: draft.schema })); return new Promise<void>((resolve, reject) => { accept = resolve; fail = reject; }); },
    };
    const save = vm.runInNewContext(javascript, context) as () => Promise<void>;
    const pending = save(); await save();
    assert.equal(state.requests, 1); assert.equal(state.pending, true); assert.equal(templateSaving.current, true);
    if (outcome === 'replaced') templateOwner.current = { ...draft, id: '8' };
    if (outcome === 'unmounted') templateMounted.current = false;
    if (outcome === 'failed') fail(new Error('unavailable')); else accept();
    await pending;
    assert.equal(templateSaving.current, false); assert.equal(state.closes, outcome === 'saved' ? 1 : 0);
    assert.equal(state.error, outcome === 'failed');
    if (outcome !== 'unmounted') assert.equal(state.pending, false);
    if (outcome === 'failed') {
      const retry = save(); assert.equal(state.requests, 2); accept(); await retry;
      assert.equal(state.closes, 1); assert.equal(state.error, false);
    }
  }
});

// Execute the actual recovery callback; the browser gate owns DOM and dialog focus.
function recovery() {
  const form = (revision: string, name: string) => ({ id: '7', revision: revision.repeat(43), name, description: '', submit_label: 'Send', confirmation_message: 'Thanks', status: 'published',
    save_and_continue: false, opens_at: null, closes_at: null, response_limit: null, retention_days: null,
    schema: { context_key: 'form', schema_key: 'form-7', revision: revision.repeat(43), groups: [] } });
  const original = form('a', 'My unsaved form');
  const latestDraft = { current: original };
  const mounted = { current: true }; const scope = { current: { owner: '/admin/forms/7', version: 0 } };
  const reloadInFlight = { current: undefined as AbortController | undefined };
  const state = { consent: true, online: true, confirmations: 0, reads: 0, resets: 0, cached: 0, reloading: false, error: false, saved: original, signal: undefined as AbortSignal | undefined };
  const query = { refetch: async (): Promise<{ data?: typeof original; error?: Error }> => { state.reads++; return { data: form('b', 'Server form') }; } };
  const context = {
    mounted, scope, owner: '/admin/forms/7', scopeVersion: 0, reloadInFlight, saveInFlight: { current: false }, latestDraft, formId: '7', dirty: true, conflict: true,
    AbortController,
    getAdminForm: async (id: string, signal: AbortSignal) => { assert.equal(id, '7'); state.signal = signal; const result = await query.refetch(); if (result.error) throw result.error; return result.data; },
    formQueryKeys: { adminDetail: (id: string) => ['forms', 'admin', 'detail', id] },
    queryClient: {
      async cancelQueries(options: { queryKey: string[]; exact: boolean }) { assert.deepEqual([...options.queryKey], ['forms', 'admin', 'detail', '7']); assert.equal(options.exact, true); },
      setQueryData(key: string[], value: typeof original) { assert.deepEqual([...key], ['forms', 'admin', 'detail', '7']); assert.equal(value.id, '7'); state.cached++; },
    },
    __: (value: string) => value, navigator: { get onLine() { return state.online; } },
    window: { confirm(message: string) { assert.equal(message, 'Discard your unsaved form changes?'); state.confirmations++; return state.consent; } },
    setReloading: (value: boolean) => { state.reloading = value; }, setReloadError: (value: boolean) => { state.error = value; },
    setDraft: (value: typeof original) => { state.saved = value; }, update: { reset() { state.resets++; } },
  };
  const reloadDeclaration = declaration('reload') as ts.VariableDeclaration;
  const compiled = ts.transpileModule(`${declaration('updateInput').getText(workspaceTree)}\n${declaration('sameForm').getText(workspaceTree)}\nconst reload = ${reloadDeclaration.initializer!.getText(workspaceTree)}; reload;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  const reload = vm.runInNewContext(compiled, context) as () => Promise<void>;
  return { reload, state, query, latestDraft, mounted, scope, original, form, reloadInFlight };
}

test('conflict reload confirms before reading and replaces only an authoritative newer Form', async () => {
  const editor = recovery(); editor.state.consent = false;
  await editor.reload(); assert.equal(editor.state.reads, 0); assert.equal(editor.state.saved, editor.original);
  editor.state.consent = true; await editor.reload();
  assert.equal(editor.state.reads, 1); assert.equal(editor.state.saved.name, 'Server form');
  assert.equal(editor.latestDraft.current, editor.state.saved); assert.equal(editor.state.resets, 1); assert.equal(editor.state.cached, 1);
  assert.equal(editor.state.reloading, false); assert.equal(editor.state.error, false);
});

test('failed, missing, malformed, foreign, stale and offline reloads retain the authored draft and conflict', async () => {
  const results = [
    async () => ({ error: new Error('unavailable') }),
    async () => { throw new Error('invalid_response'); },
    async () => ({}),
    async () => ({ data: { ...recovery().form('b', 'Foreign'), id: '8' } }),
    async () => ({ data: recovery().form('a', 'Stale') }),
  ];
  for (const refetch of results) {
    const editor = recovery(); editor.query.refetch = refetch;
    await editor.reload(); assert.equal(editor.state.saved, editor.original); assert.equal(editor.latestDraft.current, editor.original);
    assert.equal(editor.state.resets, 0); assert.equal(editor.state.cached, 0); assert.equal(editor.state.error, true); assert.equal(editor.state.reloading, false);
    editor.query.refetch = async () => ({ data: editor.form('c', 'Recovered') });
    await editor.reload(); assert.equal(editor.state.saved.name, 'Recovered');
  }
  const offline = recovery(); offline.state.online = false; await offline.reload();
  assert.equal(offline.state.reads, 0); assert.equal(offline.state.saved, offline.original); assert.equal(offline.state.error, true);
});

test('one reload admits one read and fences later edits, timeout, unmount and identity round trips', async () => {
  for (const interruption of ['edit', 'timeout', 'unmount', 'identity']) {
    const editor = recovery(); let resolve!: (value: { data: ReturnType<typeof editor.form> }) => void; let reject!: (error: Error) => void;
    editor.query.refetch = () => { editor.state.reads++; return new Promise((accept, fail) => { resolve = accept; reject = fail; }); };
    const pending = editor.reload(); await editor.reload();
    assert.equal(editor.state.reads, 1); assert.equal(editor.state.confirmations, 1); assert.equal(editor.state.reloading, true);
    if (interruption === 'edit') editor.latestDraft.current = { ...editor.original, name: 'Later edit' };
    if (interruption === 'timeout') reject(new Error('timeout'));
    if (interruption === 'unmount') { editor.mounted.current = false; editor.reloadInFlight.current?.abort(); editor.reloadInFlight.current = undefined; }
    if (interruption === 'identity') editor.scope.current = { ...editor.scope.current, version: 2 };
    if (interruption === 'timeout') await pending;
    resolve({ data: editor.form('b', 'Late reply') }); await pending;
    assert.equal(editor.state.saved, editor.original); assert.equal(editor.state.resets, 0);
    assert.equal(editor.state.cached, 0);
    if (interruption === 'timeout' || interruption === 'unmount') assert.equal(editor.state.signal?.aborted, true);
    if (interruption === 'edit') assert.equal(editor.latestDraft.current.name, 'Later edit');
    if (interruption === 'timeout' || interruption === 'edit') assert.equal(editor.state.error, true);
  }
  assert.match(workspaceSource, /if \(!draft\) \{[\s\S]*?<Callout\.Text>\{__\('Form unavailable'\)\}/u, 'A failed recovery read cannot hide an existing draft');
  assert.match(workspaceSource, /!saveInFlight\.current && !conflict/u, 'Further edits cannot dismiss a revision conflict');
  assert.match(workspaceSource, /update\.isPending \|\| reloading \|\| conflict/u, 'A conflict or recovery read cannot dispatch Save');
  assert.match(workspaceSource, /mounted\.current = false; reloadInFlight\.current\?\.abort\(\)/u, 'Unmount cancels the owned recovery request');
});
