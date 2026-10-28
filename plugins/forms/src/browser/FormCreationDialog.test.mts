import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { formCreationCommandPolicy } from '@platform/api-client/form-creation-command';
import { formCreationFragment, pendingFormCreation, pendingFormTemplate } from './creationRecovery.ts';
import { createDialogFocusHandlers } from '../../../../core/ui/src/dialog-focus.ts';

const source = await readFile(new URL('./FormCreationDialog.tsx', import.meta.url), 'utf8');
const tree = ts.createSourceFile('FormCreationDialog.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const component = tree.statements.find((node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node) && node.name?.text === 'FormCreationDialog');
assert.ok(component?.body);
const body = component.body.statements.slice(0, component.body.statements.findIndex(ts.isReturnStatement)).map(statement => statement.getText(tree)).join('\n');
const compiled = ts.transpileModule(`function dialog({ open, onOpenChange, onCreated }) { ${body}\nreturn { removeTemplate, close, run, pending, error, templateKey, setTemplateKey, abort }; }\ndialog;`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
}).outputText;

function handler<Value>(tag: string, attribute: string, context: Record<string, unknown>) {
  const expressions: ts.Expression[] = [];
  const visit = (node: ts.Node) => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(tree) === tag) {
      const property = node.attributes.properties.find((item) => ts.isJsxAttribute(item) && item.name.getText(tree) === attribute);
      if (property && ts.isJsxAttribute(property) && property.initializer && ts.isJsxExpression(property.initializer) && property.initializer.expression) expressions.push(property.initializer.expression);
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  const expression = expressions[0];
  assert.ok(expression, `${tag}.${attribute}`);
  const code = ts.transpileModule(`(${expression.getText(tree)})`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return vm.runInNewContext(code, context) as (value: Value) => void;
}

test('Radix template selection maps its blank item back to the existing empty template contract', () => {
  let selected: string | undefined;
  const select = handler<string>('Select.Root', 'onValueChange', { setTemplateKey: (value: string) => { selected = value; } });
  select('blank'); assert.equal(selected, '');
  select('contact-v1'); assert.equal(selected, 'contact-v1');
  select('user-550e8400-e29b-41d4-a716-446655440000'); assert.equal(selected, 'user-550e8400-e29b-41d4-a716-446655440000');
  assert.doesNotMatch(source, /className=|<Select\.Item value=""/u);
});

test('Radix dialog prevents Escape and outside dismissal immediately while a request owns the dialog', () => {
  for (const attribute of ['onEscapeKeyDown', 'onInteractOutside']) {
    const abort = { current: null as AbortController | null };
    const dismiss = handler<{ preventDefault: () => void }>('Dialog.Content', attribute, { abort });
    let prevented = false;
    const event = { preventDefault() { prevented = true; } };
    dismiss(event); assert.equal(prevented, false);
    abort.current = new AbortController();
    dismiss(event); assert.equal(prevented, true);
  }
});

function fixture() {
  const slots: { value: unknown; deps?: unknown[]; cleanup?: () => void }[] = [];
  let cursor = 0;
  let effects: (() => void)[] = [];
  const timers = new Map<number, () => void>();
  const listeners = new Map<string, () => void>();
  const key = 'user-550e8400-e29b-41d4-a716-446655440000';
  const state = {
    open: true, locationKey: 'first', address: new URL('https://example.test/admin/forms'), online: true, consent: true,
    confirmations: 0, deletes: 0, creates: 0, lookups: 0, closes: 0, invalidations: [] as string[][],
    signal: undefined as AbortSignal | undefined,
    remove: async (): Promise<unknown> => ({ deleted: true }),
  };
  const context = {
    AbortController, URL, URLSearchParams, formCreationCommandPolicy, formCreationFragment, pendingFormCreation, pendingFormTemplate, createDialogFocusHandlers,
    createFormCreationCommandKey: () => '019a0000-0000-7000-8000-000000000000', FormApiError: Error,
    useAdminTranslations: () => (message: string) => message,
    useLocation: () => ({ key: state.locationKey }),
    useQuery: () => ({ data: { items: [{ key, custom: true, label: 'Reusable' }] }, isFetching: false, isError: false }),
    useQueryClient: () => ({
      invalidateQueries: async (input: { queryKey: string[] }) => { state.invalidations.push([...input.queryKey]); },
      setQueryData: () => {},
    }),
    useState(initial: unknown) {
      const slot = slots[cursor++] ??= { value: initial };
      return [slot.value, (value: unknown) => { slot.value = value; }];
    },
    useRef(initial: unknown) { return (slots[cursor++] ??= { value: { current: initial } }).value; },
    useEffect(effect: () => (() => void) | void, deps: unknown[]) {
      const index = cursor++;
      const previous = slots[index];
      if (previous?.deps?.every((value, dependency) => Object.is(value, deps[dependency]))) return;
      const slot: { value: unknown; deps?: unknown[]; cleanup?: () => void } = slots[index] = { value: undefined, deps };
      effects.push(() => { previous?.cleanup?.(); slot.cleanup = effect() || undefined; });
    },
    navigator: { get onLine() { return state.online; } },
    window: {
      get location() { return state.address; },
      history: { state: null, replaceState(_state: unknown, _title: string, address: URL) { state.address = new URL(address); } },
      confirm() { state.confirmations++; return state.consent; },
      setTimeout(callback: () => void, duration: number) { assert.equal(duration, formCreationCommandPolicy.requestTimeoutMs); const id = timers.size + 1; timers.set(id, callback); return id; },
      clearTimeout(id: number) { timers.delete(id); },
      addEventListener(name: string, callback: () => void) { listeners.set(name, callback); },
      removeEventListener(name: string) { listeners.delete(name); },
    },
    deleteFormTemplate: async (template: string, signal: AbortSignal) => { assert.equal(template, key); state.deletes++; state.signal = signal; return state.remove(); },
    createForm: async () => { state.creates++; throw new Error('Unexpected creation'); },
    getAdminFormCreation: async () => { state.lookups++; throw new Error('Unconfirmed'); },
  };
  type Dialog = { removeTemplate: () => Promise<void>; close: () => void; run: (kind: 'create' | 'lookup', key: string | null) => Promise<void>; pending: string | null; error: string; templateKey: string; setTemplateKey: (key: string) => void; abort: { current: AbortController | null } };
  const dialog = vm.runInNewContext(compiled, context) as (props: unknown) => Dialog;
  const render = () => {
    cursor = 0;
    const result = dialog({ open: state.open, onOpenChange: (open: boolean) => { if (!open) state.closes++; }, onCreated: () => {} });
    const scheduled = effects; effects = []; scheduled.forEach(effect => effect());
    return result;
  };
  render(); render().setTemplateKey(key);
  return { state, render, key, timers, listeners, cleanup: () => slots.forEach(slot => slot.cleanup?.()) };
}

test('template deletion confirms once, locks creation and close immediately, then clears and refreshes only its accepted result', async () => {
  const f = fixture();
  f.state.consent = false; await f.render().removeTemplate();
  assert.equal(f.state.deletes, 0); assert.equal(f.render().templateKey, f.key);
  f.state.consent = true;
  let finish!: (value: unknown) => void;
  f.state.remove = () => new Promise(resolve => { finish = resolve; });
  const before = f.render();
  const pending = before.removeTemplate();
  await before.removeTemplate(); before.close();
  await before.run('create', null); await before.run('lookup', null);
  assert.equal(f.state.deletes, 1); assert.equal(f.state.confirmations, 2);
  assert.equal(f.state.closes, 0); assert.equal(f.state.creates, 0); assert.equal(f.state.lookups, 0);
  assert.equal(f.render().pending, 'delete'); assert.equal(f.timers.size, 1);
  finish({ deleted: true }); await pending;
  assert.equal(f.render().templateKey, ''); assert.equal(f.render().pending, null); assert.equal(f.render().error, '');
  assert.deepEqual(f.state.invalidations, [['forms', 'admin', 'templates']]);
  assert.equal(f.timers.size, 0); assert.equal(f.state.signal?.aborted, true);
  f.render().close(); assert.equal(f.state.closes, 1); f.cleanup();
});

test('offline, failed, cancelled and timed-out deletions retain selection for an explicit retry', async () => {
  const offline = fixture(); offline.state.online = false;
  await offline.render().removeTemplate();
  assert.equal(offline.state.deletes, 0); assert.equal(offline.render().templateKey, offline.key); assert.equal(offline.render().error, 'template'); offline.cleanup();
  for (const failure of ['rejected', 'cancel', 'timeout']) {
    const f = fixture();
    let finish!: (value: unknown) => void;
    f.state.remove = failure === 'rejected' ? async () => { throw new Error('Uncertain reply'); } : () => new Promise(resolve => { finish = resolve; });
    const pending = f.render().removeTemplate();
    if (failure !== 'rejected') {
      if (failure === 'cancel') f.render().abort.current?.abort();
      else [...f.timers.values()][0]!();
      finish({ deleted: true });
    }
    await pending;
    assert.equal(f.render().templateKey, f.key); assert.equal(f.render().pending, null); assert.equal(f.render().error, 'template');
    assert.equal(f.state.invalidations.length, 0); assert.equal(f.timers.size, 0);
    f.state.remove = async () => ({ deleted: true }); await f.render().removeTemplate();
    assert.equal(f.state.deletes, 2); assert.equal(f.render().templateKey, ''); f.cleanup();
  }
});

test('late deletion replies cannot change another route, closed dialog, recovery command or unmounted owner', async () => {
  for (const interruption of ['route', 'hash', 'closed', 'unmount']) {
    const f = fixture(); let finish!: (value: unknown) => void;
    f.state.remove = () => new Promise(resolve => { finish = resolve; });
    const pending = f.render().removeTemplate();
    if (interruption === 'route') { f.state.locationKey = 'second'; f.state.address = new URL('https://example.test/other'); f.render(); }
    if (interruption === 'hash') f.state.address.hash = 'form-create=019a0000-0000-7000-8000-000000000000';
    if (interruption === 'closed') { f.state.open = false; f.render(); }
    if (interruption === 'unmount') f.cleanup();
    finish({ deleted: true }); await pending;
    assert.equal(f.state.invalidations.length, 0); assert.equal(f.timers.size, 0);
    if (interruption === 'closed') assert.equal(f.render().templateKey, f.key);
    if (interruption === 'hash') assert.equal(f.render().templateKey, f.key);
    if (interruption !== 'unmount') f.cleanup();
    assert.equal(f.state.signal?.aborted, true);
  }
  const recovery = fixture();
  recovery.state.address.hash = 'form-create=invalid'; recovery.listeners.get('hashchange')!();
  recovery.render().setTemplateKey(recovery.key); await recovery.render().removeTemplate();
  assert.equal(recovery.state.deletes, 0); assert.equal(recovery.state.confirmations, 0); recovery.cleanup();
});

test('a cancelled owner cannot clear a replacement deletion or show an old failure after reopening', async () => {
  for (const failure of [false, true]) {
    const f = fixture(); let finish!: (value: unknown) => void; let fail!: (reason: Error) => void;
    f.state.remove = () => new Promise((resolve, reject) => { finish = resolve; fail = reject; });
    const original = f.render().removeTemplate();
    const oldFinish = finish; const oldFail = fail;
    f.state.open = false; f.render(); f.state.open = true; f.render();
    const replacement = f.render().removeTemplate();
    if (failure) oldFail(new Error('Old failure')); else oldFinish({ deleted: true });
    await original;
    assert.equal(f.render().pending, 'delete'); assert.equal(f.render().error, ''); assert.equal(f.render().templateKey, f.key);
    assert.equal(f.state.invalidations.length, 0);
    finish({ deleted: true }); await replacement;
    assert.equal(f.render().pending, null); assert.equal(f.render().templateKey, ''); assert.equal(f.state.invalidations.length, 1);
    assert.equal(f.timers.size, 0); f.cleanup();
  }
});
