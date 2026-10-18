/* Dynamic VM state mirrors React hook values and intentionally crosses the component boundary. */
/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-function-type */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { validateContractSchema, validateOperationResponse } from '@platform/api-client/validation';

type Node = { type: unknown; props: Record<string, any> };
const nodes = (value: any): Node[] => Array.isArray(value) ? value.flatMap(nodes) : value?.props ? [value, ...nodes(value.props.children)] : [];
const text = (value: any): string => typeof value === 'string' ? value : Array.isArray(value) ? value.map(text).join('') : value?.props ? text(value.props.children) : '';
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
class ApiError extends Error { constructor(public status: number) { super('request failed'); } }
function note(index = 1, body = 'Original', revision = 'a'.repeat(43)) {
  return { id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`, post_id: '12', client_id: 'heading', author_user_id: '42', author_display_name: 'Author', body, reply_to: null as string | null, resolved: false, revision, created_at: '2026-10-15T00:00:00.000Z', updated_at: '2026-10-15T00:00:00.000Z' };
}

// Stateful hooks execute actual component callbacks/effects. Browser acceptance
// separately owns focus, keyboard, geometry and real HTTP/transaction receipts.
async function fixture() {
  const slots: { value?: any; deps?: unknown[]; cleanup?: () => void }[] = [];
  let cursor = 0, changed = false, effects: (() => void)[] = [], sequence = 1;
  const same = (a: unknown[] | undefined, b: unknown[]) => a?.length === b.length && a.every((value, index) => Object.is(value, b[index]));
  const react = {
    useState(initial: any) { const slot = slots[cursor++] ??= { value: typeof initial === 'function' ? initial() : initial }; return [slot.value, (next: any) => { const value = typeof next === 'function' ? next(slot.value) : next; if (!Object.is(value, slot.value)) { slot.value = value; changed = true; } }]; },
    useRef(initial: any) { return (slots[cursor++] ??= { value: { current: initial } }).value; },
    useEffect(effect: () => void | (() => void), deps: unknown[]) { const slot = slots[cursor++] ??= {}; if (!same(slot.deps, deps)) { slot.deps = deps; effects.push(() => { slot.cleanup?.(); slot.cleanup = effect() || undefined; }); } },
  };
  const props = { postId: '12', clientId: 'heading', disabled: false };
  let site = '/site', remote = [note()];
  const cache = new Map<number, any>(), replay = new Map<string, ReturnType<typeof note>>();
  const calls: { kind: string; variables: any }[] = [];
  let readFault: ((offset: number) => Promise<any>) | undefined;
  const page = (offset: number) => ({ items: copy(remote.slice(offset, offset + 50)), page: { limit: 50, offset, total: remote.length } });
  const query = (offset: number) => {
    if (!cache.has(offset)) cache.set(offset, { data: page(offset), error: undefined, isLoading: false, isError: false,
      refetch: async () => { const value = readFault ? await readFault(offset) : { data: page(offset) }; if (value.data) cache.get(offset).data = value.data; return value; } });
    return cache.get(offset);
  };
  const defaultWrite = async (kind: string, variables: any) => {
    if (kind === 'create') {
      const existing = replay.get(variables.input.command_key); if (existing) return copy(existing);
      const created = { ...note(++sequence, variables.input.body), post_id: variables.postId, client_id: variables.input.client_id, reply_to: variables.input.reply_to };
      remote.push(created); replay.set(variables.input.command_key, created); return copy(created);
    }
    const current = remote.find(item => item.id === variables.noteId);
    if (!current && kind === 'delete') return undefined;
    if (!current) throw new ApiError(404);
    if (current.revision !== (variables.input?.revision ?? variables.revision)) throw new ApiError(409);
    if (kind === 'delete') { remote = remote.filter(item => item.id !== current.id); return undefined; }
    Object.assign(current, variables.input, { revision: String.fromCharCode(98 + sequence++).repeat(43) }); return copy(current);
  };
  let write: (kind: string, variables: any) => Promise<any> = defaultWrite;
  const mutation = (kind: string) => ({ mutateAsync: (variables: any) => { calls.push({ kind, variables: copy(variables) }); return write(kind, variables); } });
  const jsx = (type: unknown, properties: any) => ({ type, props: properties });
  let commands = 0;
  const dependencies: Record<string, any> = {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    '@platform/api-client': { ApiError, useAdminBlockNotes: (_post: string, options: { offset: number }) => query(options.offset), useCreateAdminBlockNote: () => mutation('create'), useUpdateAdminBlockNote: () => mutation('update'), useDeleteAdminBlockNote: () => mutation('delete') },
    '@platform/api-client/validation': { validateContractSchema, validateOperationResponse },
    '@platform/api-client/post-creation-command': { createPostCommandKey: () => `command-${++commands}` },
    '@platform/ui': { Button: 'Button', ErrorState: 'ErrorState', LoadingState: 'LoadingState', Textarea: 'Textarea' },
    '@/components/SitePathProvider': { useSiteBasePath: () => site }, './adminLocalization': { useAdminTranslations: () => (message: string) => message }, './useUnsavedChanges': { useUnsavedChanges() {} },
  };
  const source = await readFile(new URL('./BlockAuthoringNotes.tsx', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const loaded = { exports: {} as { BlockAuthoringNotes: (properties: typeof props) => unknown } };
  const execute = vm.runInNewContext(`(function(require,module,exports){${compiled}\n})`, { window: { confirm: () => true } }) as Function;
  execute((name: string) => dependencies[name] ?? assert.fail(name), loaded, loaded.exports);
  const render = () => { let tree: Node[]; do { cursor = 0; changed = false; tree = nodes(loaded.exports.BlockAuthoringNotes(props)); const current = effects; effects = []; current.forEach(effect => effect()); } while (changed); return tree; };
  const button = (label: string) => { const found = render().find(node => node.type === 'Button' && text(node.props.children) === label); assert.ok(found, label); return found; };
  const textarea = () => { const found = render().find(node => node.type === 'Textarea'); assert.ok(found); return found; };
  const edit = (body: string) => { textarea().props.onChange({ currentTarget: { value: body } }); render(); };
  const settle = async () => { for (let index = 0; index < 16; index++) { await Promise.resolve(); render(); } };
  const click = async (label: string) => { const control = button(label); assert.notEqual(control.props.disabled, true, label); control.props.onClick(); await settle(); };
  return { props, render, button, textarea, edit, click, settle, calls, defaultWrite, remote: () => remote,
    setRemote: (value: typeof remote) => { remote = value; }, setWrite: (value: (kind: string, variables: any) => Promise<any>) => { write = value; }, setRead: (value: typeof readFault) => { readFault = value; }, site: (value: string) => { site = value; render(); }, unmount: () => slots.forEach(slot => slot.cleanup?.()) };
}

test('stale edits retain text, block writes until explicit complete reread, and save only at the refreshed fence', async () => {
  const f = await fixture(); await f.click('Edit note'); f.edit('Local author text');
  f.setRemote([note(1, 'Other author text', 'b'.repeat(43))]); await f.click('Save note');
  assert.equal(f.button('Save note').props.disabled, true); assert.equal(f.textarea().props.value, 'Local author text');
  assert.equal(f.textarea().props.readOnly, true); assert.ok(f.render().some(node => text(node.props.children).includes('This note changed.')));
  const writes = f.calls.length; await f.click('Reload notes'); assert.equal(f.calls.length, writes, 'Reload is read-only');
  assert.equal(f.textarea().props.value, 'Local author text'); assert.equal(f.textarea().props.readOnly, false);
  assert.ok(f.render().some(node => node.type === 'p' && text(node.props.children) === 'Other author text'));
  await f.click('Save note'); assert.equal(f.calls.at(-1)?.variables.input.revision, 'b'.repeat(43));
  assert.equal(f.remote()[0]?.body, 'Local author text'); assert.equal(f.textarea().props.value, '');
});

test('a committed create with a lost/partial/foreign receipt replays only the original command and immutable payload', async () => {
  for (const failure of ['lost', 'partial', 'foreign']) {
    const f = await fixture(); f.edit('Exact create text'); let first = true;
    f.setWrite(async (kind, variables) => { const result = await f.defaultWrite(kind, variables); if (first) { first = false; if (failure === 'lost') throw new Error('reply lost'); if (failure === 'partial') return { body: variables.input.body }; return { ...result, post_id: '99' }; } return result; });
    await f.click('Save note'); const original = copy(f.calls[0]!.variables);
    assert.equal(f.textarea().props.value, 'Exact create text'); assert.equal(f.textarea().props.readOnly, true);
    f.edit('Changed payload'); assert.equal(f.textarea().props.value, 'Exact create text'); assert.equal(f.button('Save note').props.disabled, true);
    await f.click('Reload notes'); assert.equal(f.button('Save note').props.disabled, false);
    assert.equal(f.textarea().props.value, 'Exact create text', 'Matching list text is not a creation receipt');
    await f.click('Save note'); assert.deepEqual(f.calls[1]!.variables, original); assert.equal(f.remote().filter(note => note.body === 'Exact create text').length, 1);
    assert.equal(f.textarea().props.value, '');
  }
});

test('unknown committed edit/resolve/delete reconcile through reads without a duplicate mutation', async () => {
  for (const action of ['edit', 'resolve', 'delete']) {
    const f = await fixture(); let first = true;
    f.setWrite(async (kind, variables) => { const result = await f.defaultWrite(kind, variables); if (first) { first = false; throw new Error('reply lost'); } return result; });
    if (action === 'edit') { await f.click('Edit note'); f.edit('Committed edit'); await f.click('Save note'); }
    else await f.click(action === 'resolve' ? 'Resolve thread' : 'Delete note');
    const count = f.calls.length; await f.click('Reload notes'); assert.equal(f.calls.length, count);
    assert.equal(f.textarea().props.value, ''); assert.equal(f.button('Save note').props.disabled, true);
    if (action === 'resolve') assert.equal(f.remote()[0]?.resolved, true);
    if (action === 'delete') assert.equal(f.remote().length, 0);
  }
});

test('removed edits and resolved replies keep copyable text and explicitly save a fresh root or cancel', async () => {
  for (const action of ['edit', 'reply']) {
    const f = await fixture(); await f.click(action === 'edit' ? 'Edit note' : 'Reply'); f.edit('Retained text');
    if (action === 'edit') f.setRemote([]);
    else { f.setRemote([{ ...note(), resolved: true }]); f.setWrite(async () => { throw new ApiError(409); }); }
    await f.click('Save note'); await f.click('Reload notes');
    assert.equal(f.textarea().props.value, 'Retained text'); assert.equal(f.textarea().props.readOnly, true);
    assert.equal(f.button('Save note').props.disabled, true); f.setWrite(f.defaultWrite);
    await f.click('Save as a new note'); assert.equal(f.remote().at(-1)?.body, 'Retained text'); assert.equal(f.remote().at(-1)?.reply_to, null);
    assert.equal(f.textarea().props.value, '');
  }
  const cancelled = await fixture(); await cancelled.click('Edit note'); cancelled.edit('Kept until cancel'); cancelled.setRemote([]);
  await cancelled.click('Save note'); await cancelled.click('Reload notes'); await cancelled.click('Cancel'); assert.equal(cancelled.textarea().props.value, '');
});

test('malformed, foreign, partial, inconsistent and denied recovery reads keep the mutation fence closed', async () => {
  for (const fault of ['partial', 'foreign', 'missing-row', 'changed-total', 'duplicate', 'denied']) {
    const f = await fixture(); await f.click('Edit note'); f.edit('Retained'); f.setRemote([note(1, 'Concurrent', 'b'.repeat(43))]); await f.click('Save note');
    f.setRead(async offset => {
      if (fault === 'denied') return { error: new ApiError(403) };
      if (fault === 'partial') return { data: { items: [] } };
      if (fault === 'foreign') return { data: { items: [{ ...note(), post_id: '99' }], page: { limit: 50, offset, total: 1 } } };
      return { data: { items: offset ? fault === 'duplicate' ? [note()] : [] : [note()], page: { limit: 50, offset, total: fault === 'changed-total' && offset ? 3 : 2 } } };
    });
    await f.click('Reload notes'); assert.equal(f.button('Save note').props.disabled, true); assert.equal(f.textarea().props.value, 'Retained'); assert.equal(f.calls.length, 1);
  }
});

test('recovery reads both bounded pages and finds a target after first-page compaction', async () => {
  const f = await fixture(); await f.click('Edit note'); f.edit('Retained second page text');
  const moved = note(1, 'Concurrent', 'b'.repeat(43)); f.setRemote([...Array.from({ length: 50 }, (_, index) => note(index + 2)), moved]);
  const expectedRevision = moved.revision;
  await f.click('Save note'); await f.click('Reload notes'); await f.click('Save note');
  assert.equal(f.calls.at(-1)?.variables.noteId, moved.id); assert.equal(f.calls.at(-1)?.variables.input.revision, expectedRevision);
});

test('confirmed capacity/input rejection preserves a healthy create command rather than inventing a missing thread', async () => {
  for (const status of [400, 403, 409]) {
    const f = await fixture(); f.edit('Retained root note'); f.setWrite(async () => { throw new ApiError(status); });
    await f.click('Save note'); const input = copy(f.calls[0]!.variables); await f.click('Reload notes');
    assert.equal(f.button('Save note').props.disabled, false); assert.equal(f.textarea().props.readOnly, true);
    assert.equal(f.render().some(node => node.type === 'Button' && text(node.props.children) === 'Save as a new note'), false);
    f.setWrite(f.defaultWrite); await f.click('Save note'); assert.deepEqual(f.calls[1]!.variables, input);
  }
});

test('pending duplicate callbacks, owner handoff, disable and unmount cannot write or clear another draft', async () => {
  for (const change of ['owner', 'disabled', 'unmount']) {
    const f = await fixture(); f.edit('Submitted text'); let resolve!: (value: unknown) => void;
    const result = new Promise(resolveValue => { resolve = resolveValue; }); f.setWrite(async () => result);
    const submit = f.button('Save note').props.onClick; submit(); submit(); assert.equal(f.calls.length, 1);
    const cancel = f.button('Cancel').props.onClick;
    if (change === 'owner') f.site('/other'); if (change === 'disabled') { f.props.disabled = true; f.render(); } if (change === 'unmount') f.unmount();
    submit(); cancel(); assert.equal(f.calls.length, 1);
    resolve(note(2, 'Submitted text')); await f.settle();
    if (change === 'owner') { assert.equal(f.textarea().props.value, ''); f.site('/site'); assert.equal(f.textarea().props.value, 'Submitted text'); }
  }
});
