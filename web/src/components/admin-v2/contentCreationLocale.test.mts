import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { ApiError, type CreatePostInput, type UpdatePostInput } from '@platform/api-client';
import { beginPostCreation, pendingPostCreation, samePostCreation, completePostCreation, discardPostCreation, PostCreationRecoveryError } from './postCreationRecovery.ts';
import { contentSlug } from './contentModel.ts';

const source = await readFile(new URL('./ContentWorkspace.tsx', import.meta.url), 'utf8');
const parsed = ts.createSourceFile('ContentWorkspace.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function declaration(name: string): ts.FunctionDeclaration {
  let found: ts.FunctionDeclaration | undefined;
  const visit = (node: ts.Node) => {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) found = node;
    ts.forEachChild(node, visit);
  };
  visit(parsed); assert.ok(found, name); return found;
}

function discardCallback(): ts.ArrowFunction {
  const found: ts.ArrowFunction[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isArrowFunction(node) && node.getText(parsed).includes('discardPostCreation(scope, window.sessionStorage)')) found.push(node);
    ts.forEachChild(node, visit);
  };
  visit(parsed); assert.equal(found.length, 1); return found[0]!;
}

// Run actual callbacks without the locale-initialization effect. Browser gates
// own the rendered controls; these checks inspect real command/update arguments.
function creation(options: {
  locale?: string; selected?: string; primary?: string; storedLocale?: unknown;
  storedTitle?: string; failUpdate?: boolean; contentType?: 'page' | 'post';
} = {}) {
  const contentType = options.contentType ?? 'page';
  const scope = `user:site:${contentType}:new:`;
  const storageKey = `platform.postCreation.${scope}`;
  const entries = new Map<string, string>();
  const storage = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
  const draft = {
    locale: options.locale ?? '', translation_post_id: null, parent_post_id: null, menu_order: 0,
    template_key: 'default', post_format: 'standard', visibility: 'public', distribution_site_ids: [],
    title: 'Retained title', slug: 'retained-title', excerpt: '', body_markdown: '',
    status: 'draft', published_at: null, category_term_ids: [], tag_term_ids: [],
  };
  if (Object.hasOwn(options, 'storedLocale')) {
    const command = beginPostCreation(scope, {
      post_type: contentType, locale: 'en', parent_post_id: null, menu_order: 0,
      template_key: 'default', post_format: 'standard', translation_post_id: null,
      visibility: 'public', title: options.storedTitle ?? draft.title, slug: draft.slug,
      body_markdown: '', category_term_ids: [], tag_term_ids: [], distribution_site_ids: [],
    }, storage);
    storage.setItem(storageKey, JSON.stringify({ ...command, locale: options.storedLocale }));
  }
  const originalStored = storage.getItem(storageKey);
  const posts: CreatePostInput[] = [];
  const updates: { postId: string; input: UpdatePostInput }[] = [];
  const state = {
    draft: { ...draft }, recovery: false, dirty: true, notice: '', savingBlocks: false,
    provisional: undefined as { post: { id: string; locale: string } } | undefined,
    navigations: [] as string[],
  };
  const mutationAdmission = { current: false };
  const documentAbort = { current: undefined as AbortController | undefined };
  const context = {
    draft, selectedLanguage: options.selected ? { locale: options.selected } : undefined,
    editorOptions: { data: options.primary ? { primary_locale: options.primary } : undefined,
      refetch: async () => ({ data: options.primary ? { primary_locale: options.primary } : undefined }) },
    scope, scopeRef: { current: scope }, mutationAdmission, navigationDirty: { current: true },
    documentRecovery: undefined, checkingDocument: false, creatingTranslation: false, translationStarted: false,
    resolvedContentType: contentType, item: undefined, postId: undefined, requestedLocale: '', detail: { data: undefined }, label: 'Page',
    autosaveAbort: { current: undefined }, autosavePending: { current: undefined }, documentAbort,
    blockEditorRef: { current: undefined }, draftIdentity: { current: '' }, editorFeatures: { categories: false, tags: false },
    navigator: { onLine: true }, window: { sessionStorage: storage }, AbortController, ApiError,
    PostCreationRecoveryError, beginPostCreation, pendingPostCreation, samePostCreation, completePostCreation, discardPostCreation,
    contentSlug, contentError: (error: Error) => error.message,
    siteHref: (value: string) => value,
    create: { mutateAsync: async (input: CreatePostInput) => {
      posts.push(input);
      return { ...input, id: '7', revision: 'a'.repeat(43), status: 'draft', translations: [], inherited: false, published_at: null };
    } },
    update: { mutateAsync: async (input: { postId: string; input: UpdatePostInput }) => {
      updates.push(input);
      if (options.failUpdate) throw new ApiError(503, 'api_unavailable', 'Unavailable');
      return { ...input.input, id: input.postId, revision: 'b'.repeat(43), translations: [] };
    } },
    setDraft: (value: typeof draft | ((current: typeof draft) => typeof draft)) => { state.draft = typeof value === 'function' ? value(state.draft) : value; },
    setCreationRecoveryBlocked: (value: boolean) => { state.recovery = value; },
    setNotice: (value: string) => { state.notice = value; }, setDirty: (value: boolean) => { state.dirty = value; },
    setProvisionalItem: (value: typeof state.provisional) => { state.provisional = value; },
    setSavingBlocks: (value: boolean) => { state.savingBlocks = value; },
    navigate: (value: string) => { state.navigations.push(value); },
    setBlockDirty() {}, setBaseRevision() {}, setBaseCategoryIds() {}, setBaseTagIds() {}, setTranslationStarted() {}, setNewCreationOpen() {},
  };
  const compiled = ts.transpileModule(
    ['postUpdate', 'creationLocale', 'save', 'createEditorDraft'].map(name => declaration(name).getText(parsed)).join('\n')
      + `\nconst discard = ${discardCallback().getText(parsed)};\n({save,createEditorDraft,discard});`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } },
  ).outputText;
  const callbacks = vm.runInNewContext(compiled, context) as {
    save: (status: string) => Promise<boolean>; createEditorDraft: (featured: boolean) => Promise<string>; discard: () => void;
  };
  return { ...callbacks, state, posts, updates, storage, entries, scope, storageKey, originalStored, mutationAdmission, documentAbort };
}

test('both creation entrypoints use selected or primary locale and preserve explicit locale intent', async () => {
  const choices = [
    [{ selected: 'bn', primary: 'en' }, 'bn'],
    [{ primary: 'en' }, 'en'],
    [{ locale: 'en-US', selected: 'bn', primary: 'en' }, 'en-US'],
  ] as const;
  for (const contentType of ['page', 'post'] as const) for (const [options, expected] of choices) {
    for (const entry of ['save', 'createEditorDraft'] as const) {
      const f = creation({ ...options, contentType });
      if (entry === 'save') assert.equal(await f.save('draft'), true); else assert.equal(await f.createEditorDraft(false), '7');
      assert.equal(f.posts.length, 1); assert.equal(f.posts[0]!.locale, expected); assert.equal(f.updates.length, 0);
      assert.equal(f.state.draft.locale, expected); assert.equal(f.state.draft.title, 'Retained title');
      assert.equal(f.mutationAdmission.current, false); assert.equal(f.state.savingBlocks, false);
      assert.equal(f.storage.getItem(f.storageKey), null);
    }
  }
});

test('immediate publication uses the same valid locale in its creation and follow-up update', async () => {
  for (const contentType of ['page', 'post'] as const) {
    const f = creation({ selected: 'bn', primary: 'en', contentType });
    assert.equal(await f.save('published'), true);
    assert.equal(f.posts[0]!.locale, 'bn'); assert.equal(f.updates[0]!.input.locale, 'bn');
    assert.equal(f.updates[0]!.input.status, 'published'); assert.equal(f.state.draft.locale, 'bn');
    assert.equal(f.documentAbort.current, undefined); assert.equal(f.mutationAdmission.current, false);
  }
});

test('valid recovery replays its original command before later edits with a consistent locale', async () => {
  for (const entry of ['save', 'createEditorDraft'] as const) {
    const f = creation({ selected: 'bn', primary: 'en', storedLocale: 'bn', storedTitle: 'Original uncertain title' });
    if (entry === 'save') assert.equal(await f.save('draft'), true); else assert.equal(await f.createEditorDraft(false), '7');
    assert.equal(f.posts[0]!.title, 'Original uncertain title');
    assert.equal(f.posts[0]!.command_key, JSON.parse(f.originalStored!).command_key);
    assert.equal(f.posts[0]!.locale, 'bn'); assert.equal(f.updates.length, 1);
    assert.equal(f.updates[0]!.input.locale, 'bn'); assert.equal(f.updates[0]!.input.title, 'Retained title');
    assert.equal(f.state.draft.locale, 'bn'); assert.equal(f.storage.getItem(f.storageKey), null);
  }
});

test('failed publication or replay reconciliation retains the normalized draft and confirmed identity', async () => {
  for (const entry of ['save', 'createEditorDraft'] as const) {
    const f = creation({ selected: 'bn', primary: 'en', failUpdate: true,
      ...(entry === 'createEditorDraft' ? { storedLocale: 'bn', storedTitle: 'Original uncertain title' } : {}) });
    if (entry === 'save') assert.equal(await f.save('published'), false); else await assert.rejects(f.createEditorDraft(false), { code: 'api_unavailable' });
    assert.equal(f.posts.length, 1); assert.equal(f.updates[0]!.input.locale, 'bn');
    assert.equal(f.state.draft.locale, 'bn'); assert.equal(f.state.draft.title, 'Retained title');
    assert.equal(f.state.provisional?.post.id, '7'); assert.equal(f.state.dirty, true);
    assert.equal(f.state.navigations.length, 0); assert.ok(f.storage.getItem(f.storageKey));
    assert.equal(f.mutationAdmission.current, false); assert.equal(f.state.savingBlocks, false);
    assert.equal(f.documentAbort.current, undefined);
  }
});

test('missing locale cannot dispatch or reserve admission and keeps authored text', async () => {
  for (const entry of ['save', 'createEditorDraft'] as const) {
    const f = creation();
    if (entry === 'save') assert.equal(await f.save('draft'), false); else await assert.rejects(f.createEditorDraft(false), /Select a language/u);
    assert.equal(f.posts.length, 0); assert.equal(f.updates.length, 0); assert.equal(f.entries.size, 0);
    assert.equal(f.state.draft.title, 'Retained title'); assert.equal(f.state.navigations.length, 0);
    assert.equal(f.mutationAdmission.current, false); assert.equal(f.state.savingBlocks, false);
    assert.equal(f.documentAbort.current, undefined);
  }
});

test('malformed stored locale blocks both callbacks before dispatch until explicit discard', async () => {
  for (const storedLocale of ['', ' ', 'en_US', 'EN', 'en-usa', 3]) for (const entry of ['save', 'createEditorDraft'] as const) {
    const f = creation({ selected: 'bn', primary: 'en', storedLocale });
    if (entry === 'save') assert.equal(await f.save('draft'), false);
    else await assert.rejects(f.createEditorDraft(false), PostCreationRecoveryError);
    assert.equal(f.posts.length, 0); assert.equal(f.updates.length, 0); assert.equal(f.state.recovery, true);
    assert.equal(f.storage.getItem(f.storageKey), f.originalStored); assert.equal(f.state.draft.title, 'Retained title');
    assert.equal(f.mutationAdmission.current, false); assert.equal(f.state.savingBlocks, false);
    f.discard(); assert.equal(f.entries.size, 0); assert.equal(f.state.recovery, false);
    if (entry === 'save') assert.equal(await f.save('draft'), true); else assert.equal(await f.createEditorDraft(false), '7');
    assert.equal(f.posts.length, 1); assert.equal(f.posts[0]!.locale, 'bn'); assert.equal(f.state.recovery, false);
  }
});
