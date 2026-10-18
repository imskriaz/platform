import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as field from '@platform/field';

type Tree = { type: unknown; props: Record<string, unknown> };
function nodes(value: unknown): Tree[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object' || !('props' in value)) return [];
  const tree = value as Tree;
  return [tree, ...nodes(tree.props.children)];
}
function text(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(text).join('');
  return value && typeof value === 'object' && 'props' in value ? text((value as Tree).props.children) : '';
}
function schema(key = 'post', label = 'Details', revision = 'a'.repeat(43)) {
  return { context_key: 'post', schema_key: key, revision,
    groups: [field.createFieldGroupDefinition({ key: 'details', label, fields: [] })] };
}
class ApiError extends Error { constructor(public status: number) { super('request failed'); } }

// Execute component callbacks and committed effects with stateful hook doubles.
// Browser acceptance owns DOM focus, portals and rendered geometry.
async function fixture(filename = 'PostFieldSchemaEditor.tsx') {
  const slots: { value?: unknown; deps?: unknown[]; cleanup?: () => void }[] = [];
  let cursor = 0; let changed = false;
  let effects: (() => void)[] = [];
  const same = (left: unknown[] | undefined, right: unknown[]) => Boolean(left && left.length === right.length && left.every((item, index) => Object.is(item, right[index])));
  const react = {
    useState(initial: unknown) {
      const slot = slots[cursor++] ??= { value: typeof initial === 'function' ? initial() : initial };
      return [slot.value, (next: unknown) => { const value = typeof next === 'function' ? next(slot.value) : next;
        if (!Object.is(value, slot.value)) { slot.value = value; changed = true; } }];
    },
    useRef(initial: unknown) { return (slots[cursor++] ??= { value: { current: initial } }).value; },
    useMemo(calculate: () => unknown, deps: unknown[]) {
      const slot = slots[cursor++] ??= {};
      if (!same(slot.deps, deps)) { slot.value = calculate(); slot.deps = deps; }
      return slot.value;
    },
    useCallback(callback: unknown, deps: unknown[]) { return react.useMemo(() => callback, deps); },
    useEffect(effect: () => void | (() => void), deps: unknown[]) {
      const slot = slots[cursor++] ??= {};
      if (!same(slot.deps, deps)) { slot.deps = deps; effects.push(() => { slot.cleanup?.(); slot.cleanup = effect() || undefined; }); }
    },
  };
  const query = { data: schema() as unknown, error: undefined as unknown, isLoading: false,
    refetch: async (): Promise<{ data?: unknown; error?: unknown }> => ({ data: query.data, error: query.error }) };
  const types = { data: { items: ['post', 'note'].map((key) => ({ active: true, definition: { key, labels: { name: key, singular_name: key } } })) },
    error: undefined as unknown, isLoading: false, refetch() {} };
  const calls: { variables: { postType: string; input: { revision: string; groups: unknown[] } }; callbacks: { onSuccess: (value: unknown) => void; onError: (error: unknown) => void; onSettled: () => void } }[] = [];
  let consent = true; let confirmations = 0; let sitePath = '/site'; let online = true; let navigation: () => boolean = () => false;
  let editing: { pending: boolean; canLeave: () => boolean } | undefined;
  const props = { postType: 'post', schemaLabel: 'Post Fields', onEditingStateChange: (state: typeof editing) => { editing = state; } };
  const jsx = (type: unknown, properties: Record<string, unknown>) => ({ type, props: properties });
  const dependencies: Record<string, unknown> = {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    '@platform/ui': new Proxy({}, { get: (_target, key) => key }), 'lucide-react': { Save: 'Save' }, '@platform/field': field,
    '@platform/ui/field-schema-builder': { FieldSchemaBuilder: 'FieldSchemaBuilder' },
    '@platform/api-client': { ApiError, useSitePostFields: (_postType: string, options: { retry: boolean; networkMode: string }) => {
      assert.equal(options.retry, false); assert.equal(options.networkMode, 'always'); return query;
    }, useSitePostTypes: () => types,
      useUpdateSitePostFields: () => ({ mutate: (variables: typeof calls[number]['variables'], callbacks: typeof calls[number]['callbacks']) => calls.push({ variables, callbacks }), reset() {} }) },
    '@/components/SitePathProvider': { useSiteBasePath: () => sitePath },
    './useUnsavedChanges': { useUnsavedChanges: (enabled: () => boolean) => { navigation = enabled; } },
    './adminLocalization': { useAdminTranslations: () => translate },
    './PostFieldSchemaEditor': { PostFieldSchemaEditor: 'PostFieldSchemaEditor' },
    './AdminPageHeader': { AdminPageHeader: 'AdminPageHeader' }, './AdminScreenMeta': { AdminHelpAction: 'AdminHelpAction' },
  };
  function translate(message: string) { return message; }
  const compiled = ts.transpileModule(await readFile(new URL(filename, import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const loaded = { exports: {} as Record<string, (props?: unknown) => unknown> };
  const execute = vm.runInNewContext(`(function(require,module,exports){${compiled}\n})`, {
    window: { confirm() { confirmations++; return consent; } },
    navigator: { get onLine() { return online; } },
  }) as (require: (name: string) => unknown, module: typeof loaded, exports: typeof loaded.exports) => void;
  execute((name) => dependencies[name] ?? assert.fail(`Unexpected dependency ${name}`), loaded, loaded.exports);
  const Component = loaded.exports[filename.replace('.tsx', '')];
  const render = (flush = true) => {
    let tree: Tree[];
    do { cursor = 0; changed = false; tree = nodes(Component(props));
      if (!flush) break;
      const scheduled = effects; effects = []; scheduled.forEach((effect) => effect());
    } while (changed);
    return tree;
  };
  const builder = () => render().find((node) => node.type === 'FieldSchemaBuilder');
  const button = (label: string) => { const node = render().find((item) => item.type === 'Button' && text(item.props.children) === label); assert.ok(node, label); return node; };
  const click = (label: string) => { const node = button(label); assert.equal(node.props.disabled ?? false, false, label); return (node.props.onClick as () => unknown)(); };
  const edit = (label: string) => { const node = builder(); assert.ok(node);
    const definition = node.props.definition as ReturnType<typeof schema>;
    (node.props.onChange as (value: unknown) => void)({ ...definition, groups: schema(props.postType, label).groups }); render(); };
  return { props, query, types, calls, render, builder, button, click, edit,
    editing: () => editing, navigation: () => navigation(), confirmations: () => confirmations,
    consent: (value: boolean) => { consent = value; }, sitePath: (value: string) => { sitePath = value; },
    online: (value: boolean) => { online = value; },
    cleanup: () => slots.forEach((slot) => slot.cleanup?.()), text: () => text(render().map((node) => node.props.children)),
  };
}

test('handoff hides the previous builder before current data arrives and rejects missing, partial and foreign schemas', async () => {
  const editor = await fixture();
  assert.equal(editor.builder()?.props.definition && (editor.builder()!.props.definition as { schema_key: string }).schema_key, 'post');
  editor.props.postType = 'note'; editor.query.data = undefined;
  assert.equal(editor.render(false).some((node) => node.type === 'FieldSchemaBuilder'), false);
  editor.render(); assert.equal(editor.builder(), undefined);
  for (const data of [schema('post'), { ...schema('note'), context_key: 'profile' }, { schema_key: 'note' }, { ...schema('note'), revision: '' }]) {
    editor.query.data = data; assert.equal(editor.builder(), undefined);
  }
  editor.query.data = schema('note', 'Notes');
  assert.equal((editor.builder()!.props.definition as { groups: { label: string }[] }).groups[0].label, 'Notes');
  editor.cleanup();
});

test('dirty drafts survive same-owner refetch, conflict, offline failure and reconnect until an explicit successful reload', async () => {
  const editor = await fixture(); editor.render(); editor.edit('Authored');
  editor.query.data = schema('post', 'Remote', 'b'.repeat(43)); editor.render();
  assert.equal((editor.builder()!.props.definition as { groups: { label: string }[] }).groups[0].label, 'Authored');
  assert.equal(editor.button('Publish Fields').props.disabled, true);
  editor.query.error = new Error('offline'); editor.render();
  assert.equal(editor.render().find((node) => node.type === 'fieldset')!.props.inert, true);
  assert.equal(editor.navigation(), true);
  editor.query.error = undefined; editor.render();
  editor.consent(false); await editor.click('Reload fields'); assert.equal(editor.confirmations(), 1);
  editor.consent(true); editor.query.refetch = async () => ({ error: new Error('timeout') });
  await editor.click('Reload fields');
  assert.equal((editor.builder()!.props.definition as { groups: { label: string }[] }).groups[0].label, 'Authored');
  editor.query.refetch = async () => ({ data: editor.query.data }); await editor.click('Reload fields');
  assert.equal((editor.builder()!.props.definition as { groups: { label: string }[] }).groups[0].label, 'Remote');
  assert.equal(editor.navigation(), false); editor.cleanup();
});

test('local handoff confirmation protects changes; forced handoff retains them behind an explicit discard gate', async () => {
  const editor = await fixture(); editor.render(); editor.edit('Authored'); editor.consent(false);
  assert.equal(editor.editing()!.canLeave(), false); assert.equal(editor.navigation(), true);
  editor.props.postType = 'note'; editor.query.data = schema('note');
  assert.equal(editor.builder(), undefined);
  await editor.click('Discard changes and load fields'); assert.equal(editor.builder(), undefined);
  editor.props.postType = 'post'; editor.query.data = schema(); editor.render();
  assert.equal((editor.builder()!.props.definition as { groups: { label: string }[] }).groups[0].label, 'Authored');
  editor.consent(true); assert.equal(editor.editing()!.canLeave(), true);
  editor.props.postType = 'note'; editor.query.data = schema('note');
  assert.equal((editor.builder()!.props.definition as { schema_key: string }).schema_key, 'note'); editor.cleanup();
});

test('publish freezes callbacks synchronously, dispatches once and acknowledges only the matching complete receipt', async () => {
  const editor = await fixture(); editor.render(); editor.edit('Authored');
  const oldBuilder = editor.builder()!; const publish = editor.button('Publish Fields').props.onClick as () => void;
  publish(); publish();
  (oldBuilder.props.onChange as (value: unknown) => void)(schema('post', 'Rejected while saving'));
  assert.equal(editor.calls.length, 1); assert.equal(editor.editing()!.canLeave(), false);
  assert.equal(editor.render().find((node) => node.type === 'fieldset')!.props.disabled, true);
  assert.equal(editor.navigation(), true);
  const saved = schema('post', 'Authored', 'b'.repeat(43)); editor.query.data = saved;
  editor.calls[0].callbacks.onSuccess(saved); editor.calls[0].callbacks.onSettled(); editor.render();
  assert.equal(editor.navigation(), false); assert.match(editor.text(), /Post Fields published\./u);
  publish(); assert.equal(editor.calls.length, 1, 'settled old callback cannot republish a clean draft');
  assert.equal(editor.button('Publish Fields').props.disabled, true);
  editor.edit('Another'); await editor.click('Publish Fields');
  editor.calls[1].callbacks.onSuccess(schema('note', 'Foreign')); editor.calls[1].callbacks.onSettled();
  assert.equal(editor.navigation(), true); assert.match(editor.text(), /could not be published/u); editor.cleanup();
});

test('409 requires reload and cannot be cleared by editing; ordinary request failure retains a retryable draft', async () => {
  const editor = await fixture(); editor.render(); editor.edit('Authored'); await editor.click('Publish Fields');
  editor.calls[0].callbacks.onError(new ApiError(409)); editor.calls[0].callbacks.onSettled(); editor.render();
  editor.edit('Adjusted'); assert.equal(editor.button('Publish Fields').props.disabled, true);
  editor.consent(true); await editor.click('Reload fields');
  assert.equal((editor.builder()!.props.definition as { groups: { label: string }[] }).groups[0].label, 'Adjusted');
  editor.edit('Still retained'); assert.equal(editor.button('Publish Fields').props.disabled, true);
  editor.query.data = schema('post', 'Remote', 'b'.repeat(43));
  await editor.click('Reload fields'); editor.edit('Retry'); await editor.click('Publish Fields');
  editor.calls[1].callbacks.onError(new ApiError(503)); editor.calls[1].callbacks.onSettled(); editor.render();
  assert.equal(editor.navigation(), true); assert.equal(editor.button('Publish Fields').props.disabled, false);
  await editor.click('Publish Fields'); assert.equal(editor.calls.length, 3); editor.cleanup();
});

test('offline schema recovery finishes without a read and preserves conflict through explicit reconnect', async () => {
  const editor = await fixture(); editor.render(); editor.edit('Authored'); await editor.click('Publish Fields');
  editor.calls[0].callbacks.onError(new ApiError(409)); editor.calls[0].callbacks.onSettled(); editor.render();
  let reads = 0;
  editor.query.refetch = async () => { reads++; return { data: editor.query.data }; };
  editor.online(false); await editor.click('Reload fields');
  assert.equal(reads, 0); assert.equal(editor.editing()!.pending, false);
  assert.equal(editor.button('Publish Fields').props.disabled, true); assert.equal(editor.navigation(), true);
  assert.equal((editor.builder()!.props.definition as { groups: { label: string }[] }).groups[0].label, 'Authored');
  editor.online(true); editor.render(); assert.equal(reads, 0); assert.equal(editor.calls.length, 1);
  await editor.click('Reload fields'); assert.equal(reads, 1);
  assert.equal(editor.button('Publish Fields').props.disabled, true);
  editor.query.data = schema('post', 'Remote', 'b'.repeat(43)); await editor.click('Reload fields');
  assert.equal(editor.navigation(), false); assert.equal(editor.calls.length, 1); editor.cleanup();
});

test('accepted publication survives a stale cache and rejects a reload of its superseded revision', async () => {
  const editor = await fixture(); editor.render(); editor.edit('Authored'); await editor.click('Publish Fields');
  const saved = schema('post', 'Authored', 'b'.repeat(43));
  editor.calls[0].callbacks.onSuccess(saved); editor.calls[0].callbacks.onSettled(); editor.render();
  assert.equal((editor.builder()!.props.definition as { revision: string }).revision, saved.revision);
  assert.equal(editor.navigation(), false);
  await editor.click('Reload fields');
  assert.equal((editor.builder()!.props.definition as { revision: string }).revision, saved.revision);
  assert.match(editor.text(), /Post Fields unavailable/u);
  editor.query.data = saved; editor.render();
  assert.equal((editor.builder()!.props.definition as { revision: string }).revision, saved.revision);
  editor.cleanup();
});

test('unchanged, partial and mismatched publication receipts never acknowledge or replace an authored draft', async () => {
  for (const receipt of [schema('post', 'Authored'), { schema_key: 'post', revision: 'b'.repeat(43) }, schema('post', 'Other', 'b'.repeat(43))]) {
    const editor = await fixture(); editor.render(); editor.edit('Authored'); await editor.click('Publish Fields');
    editor.calls[0].callbacks.onSuccess(receipt); editor.calls[0].callbacks.onSettled(); editor.render();
    assert.equal(editor.navigation(), true); assert.match(editor.text(), /could not be published/u);
    assert.equal((editor.builder()!.props.definition as { groups: { label: string }[] }).groups[0].label, 'Authored'); editor.cleanup();
  }
});

test('late receipts are ignored after type/site handoff, returning to an owner, and unmount', async () => {
  for (const handoff of ['type', 'site', 'return', 'unmount']) {
    const editor = await fixture(); editor.render(); editor.edit('Authored'); await editor.click('Publish Fields');
    if (handoff === 'site') editor.sitePath('/other');
    else if (handoff !== 'unmount') { editor.props.postType = 'note'; editor.query.data = schema('note'); }
    if (handoff !== 'unmount') editor.render();
    if (handoff === 'return') { editor.props.postType = 'post'; editor.query.data = schema(); editor.render(); }
    if (handoff === 'unmount') editor.cleanup();
    editor.calls[0].callbacks.onSuccess(schema('post', 'Authored', 'b'.repeat(43))); editor.calls[0].callbacks.onSettled();
    if (handoff !== 'unmount') { assert.doesNotMatch(editor.text(), /Post Fields published\./u); assert.equal(editor.navigation(), true); editor.cleanup(); }
  }
});

test('callbacks captured before a round trip cannot mutate or publish the returned owner', async () => {
  const editor = await fixture(); editor.render(); editor.edit('Authored');
  const change = editor.builder()!.props.onChange as (value: unknown) => void;
  const publish = editor.button('Publish Fields').props.onClick as () => void;
  editor.props.postType = 'note'; editor.query.data = schema('note'); editor.render();
  editor.props.postType = 'post'; editor.query.data = schema(); editor.render();
  change(schema('post', 'Late')); publish();
  assert.equal(editor.calls.length, 0);
  assert.equal((editor.builder()!.props.definition as { groups: { label: string }[] }).groups[0].label, 'Authored'); editor.cleanup();
});

test('reload admits one request, preserves edits on malformed results and fences a late owner receipt', async () => {
  const editor = await fixture(); editor.render(); editor.edit('Authored'); editor.query.error = new Error('offline'); editor.render();
  let resolve!: (value: { data?: unknown }) => void; let requests = 0;
  editor.query.refetch = () => { requests++; return new Promise((done) => { resolve = done; }); };
  const reload = editor.button('Reload fields').props.onClick as () => Promise<void>;
  const first = reload(); await reload(); assert.equal(requests, 1);
  resolve({ data: { schema_key: 'post' } }); await first; assert.equal(editor.navigation(), true);
  const second = reload(); editor.props.postType = 'note'; editor.query.data = schema('note'); editor.query.error = undefined; editor.render();
  resolve({ data: schema('post', 'Late') }); await second;
  assert.equal(editor.builder(), undefined); assert.equal(editor.navigation(), true); editor.cleanup();
});

test('workspace selector uses the editor guard and retains its editor through type-list refresh failure', async () => {
  const workspace = await fixture('PostFieldsWorkspace.tsx');
  const child = () => workspace.render().find((node) => node.type === 'PostFieldSchemaEditor')!;
  const select = () => workspace.render().find((node) => node.type === 'select')!;
  assert.equal(child().props.postType, 'post');
  const report = child().props.onEditingStateChange as (state: unknown) => void;
  report({ pending: false, canLeave: () => false });
  (select().props.onChange as (event: unknown) => void)({ target: { value: 'note' } });
  assert.equal(child().props.postType, 'post');
  report({ pending: true, canLeave: () => false }); assert.equal(select().props.disabled, true);
  workspace.types.error = new Error('offline'); assert.equal(child().props.postType, 'post');
  report({ pending: false, canLeave: () => true }); workspace.types.error = undefined;
  (select().props.onChange as (event: unknown) => void)({ target: { value: 'note' } });
  assert.equal(child().props.postType, 'note'); workspace.cleanup();
});
