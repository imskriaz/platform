import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as field from '@platform/field';
import { validatePostFieldValuesResponse } from '@platform/api-client/post-field-values';
import { encodeFieldValueKey } from '@platform/ui/form-occurrences';
import { fieldValueAnswers } from '@platform/ui/form-occurrences';
import { hasRuntimeFieldSources } from '@platform/ui/field-sources';

type Node = { type: unknown; props: Record<string, unknown> };
const nodes = (value: unknown): Node[] => Array.isArray(value) ? value.flatMap(nodes) : value && typeof value === 'object' && 'props' in value ? [value as Node, ...nodes((value as Node).props.children)] : [];
const text = (value: unknown): string => typeof value === 'string' ? value : Array.isArray(value) ? value.map(text).join('') : value && typeof value === 'object' && 'props' in value ? text((value as Node).props.children) : '';
function receipt(answer = 'initial', revision = 'a'.repeat(43), postType = 'page') {
  return { schema: { context_key: 'post', schema_key: postType, revision: 's'.repeat(43), groups: [field.createFieldGroupDefinition({ key: 'details', label: 'Details', fields: [field.createFieldDefinition({ key: 'note', label: 'Note' })] })] }, revision, answers: [{ field_key: 'note', occurrence_path: [], value: answer }] };
}
class ApiError extends Error { constructor(public status: number) { super('request failed'); } }

async function fixture() {
  const slots: { value?: unknown; deps?: unknown[]; cleanup?: () => void }[] = [];
  let cursor = 0; let changed = false; let effects: (() => void)[] = [];
  const same = (left: unknown[] | undefined, right: unknown[]) => Boolean(left && left.length === right.length && left.every((item, index) => Object.is(item, right[index])));
  const react = {
    useCallback(callback: unknown) { return callback; },
    useState(initial: unknown) { const slot = slots[cursor++] ??= { value: typeof initial === 'function' ? initial() : initial }; return [slot.value, (next: unknown) => { const value = typeof next === 'function' ? next(slot.value) : next; if (!Object.is(value, slot.value)) { slot.value = value; changed = true; } }]; },
    useRef(initial: unknown) { return (slots[cursor++] ??= { value: { current: initial } }).value; },
    useMemo(calculate: () => unknown, deps: unknown[]) { const slot = slots[cursor++] ??= {}; if (!same(slot.deps, deps)) { slot.value = calculate(); slot.deps = deps; } return slot.value; },
    useEffect(effect: () => void | (() => void), deps: unknown[]) { const slot = slots[cursor++] ??= {}; if (!same(slot.deps, deps)) { slot.deps = deps; effects.push(() => { slot.cleanup?.(); slot.cleanup = effect() || undefined; }); } },
  };
  const query = { data: receipt() as unknown, error: undefined as unknown, isLoading: false, refetch: async (): Promise<{ data?: unknown; error?: unknown }> => ({ data: query.data, error: query.error }) };
  const calls: { variables: { postId: string; input: { revision: string; answers: unknown[] } }; callbacks: { onSuccess: (value: unknown) => void; onError: (error: unknown) => void; onSettled: () => void } }[] = [];
  let site = '/site'; let consent = true; let confirmations = 0; let online = true; let navigation: () => boolean = () => false;
  const props = { postId: '1', postType: 'page', disabled: false };
  const jsx = (type: unknown, properties: Record<string, unknown>) => ({ type, props: properties });
  const dependencies: Record<string, unknown> = {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' }, '@platform/field': field,
    '@platform/api-client/post-field-values': { validatePostFieldValuesResponse },
    '@platform/api-client': { ApiError, useAdminPostFields: (_postId: string, options: { retry: boolean; networkMode: string }) => {
      assert.equal(options.retry, false); assert.equal(options.networkMode, 'always'); return query;
    }, useUpdateAdminPostFields: () => ({ mutate: (variables: typeof calls[number]['variables'], callbacks: typeof calls[number]['callbacks']) => calls.push({ variables, callbacks }), reset() {} }) },
    '@platform/ui': { AdminSchemaForm: 'AdminSchemaForm', Button: 'Button', ErrorState: 'ErrorState', LoadingState: 'LoadingState', encodeFieldValueKey },
    '@/components/SitePathProvider': { useSiteBasePath: () => site }, '@platform/ui/form-occurrences': { fieldValueAnswers }, '@platform/ui/field-sources': { hasRuntimeFieldSources },
    './useUnsavedChanges': { useUnsavedChanges: (enabled: () => boolean) => { navigation = enabled; } }, './adminLocalization': { useAdminTranslations: () => (message: string) => message },
  };
  const compiled = ts.transpileModule(await readFile(new URL('./PostFieldsPanel.tsx', import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const loaded = { exports: {} as { PostFieldsPanel: (properties: typeof props) => unknown } };
  const execute = vm.runInNewContext(`(function(require,module,exports){${compiled}\n})`, { window: { confirm() { confirmations++; return consent; } }, navigator: { get onLine() { return online; } } }) as (require: (name: string) => unknown, module: typeof loaded, exports: typeof loaded.exports) => void;
  execute((name) => dependencies[name] ?? assert.fail(name), loaded, loaded.exports);
  const render = () => { let tree: Node[]; do { cursor = 0; changed = false; tree = nodes(loaded.exports.PostFieldsPanel(props)); const scheduled = effects; effects = []; scheduled.forEach(effect => effect()); } while (changed); return tree; };
  const form = () => { const node = render().find(node => node.type === 'AdminSchemaForm'); assert.ok(node); return node; };
  const edit = (answer: string) => { (form().props.onValuesChange as (values: Record<string, string>) => void)({ note: answer }); render(); };
  const save = () => { const node = form(); (node.props.onSubmit as (values: unknown) => void)(node.props.values); render(); };
  const reload = async () => { const node = render().find(node => node.type === 'Button' && text(node.props.children).includes('fields')); assert.ok(node); await (node.props.onClick as () => Promise<void>)(); render(); };
  return { props, query, calls, render, form, edit, save, reload, navigation: () => navigation(), text: () => text(render().map(node => node.props.children)), value: () => (form().props.values as Record<string, string>).note, consent: (value: boolean) => { consent = value; }, online: (value: boolean) => { online = value; }, confirmations: () => confirmations, site: (value: string) => { site = value; }, cleanup: () => slots.forEach(slot => slot.cleanup?.()) };
}

test('Post Field value drafts survive refetch, stale revisions, errors and rejected discard', async () => {
  const f = await fixture(); f.edit('unsaved'); assert.equal(f.navigation(), true);
  f.query.data = receipt('remote', 'b'.repeat(43)); f.render(); assert.equal(f.value(), 'unsaved'); assert.equal(f.form().props.disabled, true);
  f.save(); assert.equal(f.calls.length, 0);
  f.consent(false); await f.reload(); assert.equal(f.value(), 'unsaved'); assert.equal(f.confirmations(), 1);
  f.query.error = new Error('offline'); f.render(); assert.equal(f.value(), 'unsaved');
  f.consent(true); await f.reload(); assert.equal(f.value(), 'unsaved');
  f.query.error = undefined; await f.reload(); assert.equal(f.value(), 'remote'); assert.equal(f.navigation(), false);
});

test('Post Field saves fence duplicate calls and preserve edits made after dispatch at the saved revision', async () => {
  const f = await fixture(); f.edit('submitted'); f.save(); f.save(); assert.equal(f.calls.length, 1);
  f.edit('later'); f.query.data = receipt('cache refresh'); f.render(); assert.equal(f.value(), 'later');
  f.query.data = receipt('submitted', 'b'.repeat(43));
  f.calls[0]!.callbacks.onSuccess(f.query.data); f.calls[0]!.callbacks.onSettled(); f.render();
  assert.equal(f.value(), 'later'); assert.equal(f.navigation(), true);
  f.save(); assert.equal(f.calls[1]!.variables.input.revision, 'b'.repeat(43));
  f.query.data = receipt('later', 'c'.repeat(43));
  f.calls[1]!.callbacks.onSuccess(f.query.data); f.calls[1]!.callbacks.onSettled(); f.render();
  assert.equal(f.navigation(), false); assert.match(f.text(), /Post Fields saved/u);
});

test('foreign, partial and uncertain receipts retain values and require explicit authoritative reload', async () => {
  const f = await fixture(); f.edit('submitted'); f.save();
  f.calls[0]!.callbacks.onSuccess({ ...receipt('submitted', 'b'.repeat(43)), answers: [] }); f.calls[0]!.callbacks.onSettled(); f.render();
  assert.equal(f.value(), 'submitted'); f.save(); assert.equal(f.calls.length, 1); assert.match(f.text(), /save result is unavailable/u);
  await f.reload(); f.edit('new'); f.save();
  f.calls[1]!.callbacks.onError(new ApiError(409)); f.calls[1]!.callbacks.onSettled(); f.render(); assert.equal(f.value(), 'new');
  assert.match(f.text(), /changed/u); f.query.data = receipt('foreign', 'b'.repeat(43), 'post'); f.render(); assert.equal(f.value(), 'new'); assert.equal(f.form().props.disabled, true);
});

test('409 recovery retains drafts on unchanged reads, offline attempts and failures until an explicit fresh read', async () => {
  const f = await fixture(); f.edit('authored'); f.save();
  f.calls[0]!.callbacks.onError(new ApiError(409)); f.calls[0]!.callbacks.onSettled(); f.render();
  let reads = 0;
  f.query.refetch = async () => { reads++; return { data: f.query.data }; };
  await f.reload(); assert.equal(reads, 1); assert.equal(f.value(), 'authored'); assert.equal(f.navigation(), true);
  f.save(); assert.equal(f.calls.length, 1); assert.equal(f.form().props.disabled, true);
  f.online(false); await f.reload();
  assert.equal(reads, 1); assert.equal(f.value(), 'authored');
  assert.equal(f.render().find(node => node.props['aria-busy'] !== undefined)!.props['aria-busy'], false);
  f.online(true); f.render(); assert.equal(reads, 1); assert.equal(f.calls.length, 1);
  f.query.refetch = async () => ({ error: new Error('timeout') }); await f.reload();
  f.query.refetch = async () => ({ data: f.query.data }); await f.reload();
  assert.equal(f.value(), 'authored'); assert.equal(f.form().props.disabled, true);
  f.query.data = receipt('remote', 'b'.repeat(43)); await f.reload();
  assert.equal(f.value(), 'remote'); assert.equal(f.navigation(), false); assert.equal(f.calls.length, 1); f.cleanup();
});

test('an uncertain no-commit failure allows an explicitly confirmed discard to the unchanged authoritative values', async () => {
  const f = await fixture(); f.edit('authored'); f.save();
  f.calls[0]!.callbacks.onError(new ApiError(503)); f.calls[0]!.callbacks.onSettled(); f.render();
  f.consent(false); await f.reload(); assert.equal(f.value(), 'authored'); assert.equal(f.navigation(), true);
  f.consent(true); await f.reload();
  assert.equal(f.value(), 'initial'); assert.equal(f.navigation(), false); assert.equal(f.calls.length, 1); f.cleanup();
});

test('value recovery admits one read and rejects late owner, round-trip and unmounted receipts', async () => {
  for (const interruption of ['owner', 'return', 'unmount']) {
    const f = await fixture(); f.edit('authored'); f.query.error = new Error('unavailable'); f.render();
    let resolve!: (value: { data: unknown }) => void; let reads = 0;
    f.query.refetch = () => { reads++; return new Promise(done => { resolve = done; }); };
    const reload = f.render().find(node => node.type === 'Button' && text(node.props.children) === 'Reload fields')!.props.onClick as () => Promise<void>;
    const pending = reload(); await reload(); assert.equal(reads, 1);
    if (interruption === 'unmount') f.cleanup();
    else {
      f.props.postId = '2'; f.query.data = receipt('other'); f.query.error = undefined; f.render();
      if (interruption === 'return') { f.props.postId = '1'; f.query.data = receipt(); f.render(); }
    }
    resolve({ data: receipt('late', 'b'.repeat(43)) }); await pending;
    if (interruption === 'owner') assert.equal(f.render().some(node => node.type === 'AdminSchemaForm'), false);
    if (interruption === 'return') assert.equal(f.value(), 'authored');
    if (interruption !== 'unmount') { assert.equal(f.navigation(), true); f.cleanup(); }
  }
});

test('Post, Site, disabled and unmounted callbacks cannot mutate another owner or expose a previous draft', async () => {
  const f = await fixture(); const old = f.form(); f.props.disabled = true; f.render();
  (old.props.onSubmit as (values: unknown) => void)({ note: 'forbidden' }); assert.equal(f.calls.length, 0);
  f.props.disabled = false; f.render(); f.edit('owned'); f.save(); f.props.postId = '2'; f.query.data = receipt('other');
  assert.equal(f.render().some(node => node.type === 'AdminSchemaForm'), false);
  f.calls[0]!.callbacks.onSuccess(receipt('owned', 'b'.repeat(43))); f.calls[0]!.callbacks.onSettled(); f.render(); assert.match(f.text(), /previous Post/u);
  await f.reload(); assert.equal(f.value(), 'other'); f.edit('second'); f.save(); f.site('/elsewhere'); f.render();
  f.calls[1]!.callbacks.onSuccess(receipt('second', 'c'.repeat(43))); f.calls[1]!.callbacks.onSettled(); f.render(); assert.equal(f.render().some(node => node.type === 'AdminSchemaForm'), false);
  await f.reload(); f.edit('last'); f.save(); f.cleanup(); f.calls[2]!.callbacks.onSuccess(receipt('last', 'd'.repeat(43))); f.calls[2]!.callbacks.onSettled();
});


test('runtime source schemas accept the server-normalized receipt without inventing choice identities', async () => {
  const f = await fixture();
  const source = receipt();
  source.schema.groups[0]!.fields[0]!.suggestions = { enabled: true, mode: 'suggest', source: { type: 'entries', entries: [{ value: '1', label: 'One' }] }, mappings: [] };
  f.query.data = source; f.edit('selected');
  assert.equal(f.form().props.sourceRevision, source.schema.revision);
  assert.equal(typeof f.form().props.resolveSource, 'function');
  f.save(); assert.equal(f.calls.length, 1);
  const saved = structuredClone(source); saved.revision = 'b'.repeat(43); saved.answers[0]!.value = 'server-approved';
  f.query.data = saved;
  f.calls[0]!.callbacks.onSuccess(saved); f.calls[0]!.callbacks.onSettled(); f.render();
  assert.equal(f.value(), 'server-approved');
  assert.match(f.text(), /Post Fields saved/u);
});
