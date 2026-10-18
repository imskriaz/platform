import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = await readFile(new URL('./FormEditorWorkspace.tsx', import.meta.url), 'utf8')
  + await readFile(new URL('./FormWorkspaceHeader.tsx', import.meta.url), 'utf8');

test('uses the compact Gutenberg-style form work surface with connected views', () => {
  assert.match(source, /useSearchParams/);
  assert.match(source, /editorSectionFromSearch/);
  assert.match(source, /params\.set\('section'/);
  assert.match(source, /id="form-switcher"/);
  assert.match(source, /placeholder=\{__\('Search forms'\)\}/);
  assert.match(source, /__\('Manage all forms'\)/);
  assert.doesNotMatch(source, />Edit<\/button>/);
  assert.doesNotMatch(source, /<AdminScreenMeta/);
  assert.match(source, /aria-label=\{__\('Form pages'\)\}/);
  assert.match(source, /showPageNavigation=\{false\}/);
  assert.match(source, /<SaveStateIcon/);
  assert.doesNotMatch(source, /<StatusBadge/);
  assert.doesNotMatch(source, /<MutationNotice/);
  assert.match(source, /__\('Settings'\).*<\/span><ChevronDown/);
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
  assert.match(source, /spam_protection: \{ honeypot: event\.target\.checked \}/);
  assert.match(source, /downloadFormDefinition/);
  assert.match(source, /setRecentFieldKeys\(readKeys\('platform\.form-builder\.recent-fields', 5\)\)/);
  assert.match(source, /setFavoriteFieldKeys\(readKeys\('platform\.form-builder\.favorite-fields', 20\)\)/);
  assert.doesNotMatch(source, /value="build">Build/);
  assert.doesNotMatch(source, />Preview</);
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
  assert.match(workspaceSource, /if \(!draft\) \{[\s\S]*?<ErrorState title=\{__\('Form unavailable'\)\}/u, 'A failed recovery read cannot hide an existing draft');
  assert.match(workspaceSource, /!saveInFlight\.current && !conflict/u, 'Further edits cannot dismiss a revision conflict');
  assert.match(workspaceSource, /update\.isPending \|\| reloading \|\| conflict/u, 'A conflict or recovery read cannot dispatch Save');
  assert.match(workspaceSource, /mounted\.current = false; reloadInFlight\.current\?\.abort\(\)/u, 'Unmount cancels the owned recovery request');
});
