import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import vm from 'node:vm';
import ts from 'typescript';

const toolbarURL = new URL('./PageEditorToolbar.tsx', import.meta.url);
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

async function loadToolbar(globals: Record<string, unknown> = {}, react: Record<string, unknown> = {}) {
  const compiled = ts.transpileModule(await readFile(toolbarURL, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const loaded = { exports: {} as Record<string, unknown> };
  const jsx = (type: unknown, props: Record<string, unknown>) => ({ type, props });
  const dependencies: Record<string, unknown> = {
    react,
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    '@platform/ui': new Proxy({}, { get: (_target, key) => key }),
    'lucide-react': new Proxy({}, { get: (_target, key) => key }),
    '@/components/SitePathProvider': { SiteLink: 'a' },
    './adminLocalization': { useAdminTranslations: () => (message: string) => message },
  };
  const execute = vm.runInNewContext(`(function(require,module,exports){${compiled}\n})`, globals) as
    (require: (name: string) => unknown, module: typeof loaded, exports: Record<string, unknown>) => void;
  execute((name) => dependencies[name] ?? assert.fail(`Unexpected dependency ${name}`), loaded, loaded.exports);
  return loaded.exports;
}

test('editor preferences reject malformed, oversized, partial and future values without coercion', async () => {
  const loaded = await loadToolbar();
  const parse = loaded.parsePageEditorPreferences as (value: string | null) => unknown;
  const valid = { version: 1, labels: false, topToolbar: true, spotlight: true };
  assert.equal(JSON.stringify(parse(JSON.stringify(valid))), JSON.stringify(valid));
  assert.equal(JSON.stringify(parse(null)), JSON.stringify({ version: 1, labels: true, topToolbar: false, spotlight: false }));
  for (const value of ['', '{', '[]', 'null', 'true', 'x'.repeat(257),
    JSON.stringify({ ...valid, version: 2 }), JSON.stringify({ ...valid, labels: 'false' }),
    JSON.stringify({ ...valid, extra: true }), JSON.stringify({ version: 1, labels: true }),
    JSON.stringify({ ...valid, ['__proto__']: {} })]) assert.equal(parse(value), undefined, value);
});

// Execute actual callbacks/effects; rendered focus, geometry and fullscreen
// acceptance remain the owning Playwright gate.
async function fixture(options: { stored?: string; storageBlocked?: boolean; distractionFree?: boolean; fullscreenEnabled?: boolean;
  saveDisabled?: boolean; disabled?: boolean; publish?: () => void; selectPageSettings?: () => void; help?: string;
  published?: boolean; dirty?: boolean; viewHref?: string; editorMode?: 'visual' | 'code'; modeChangeDisabled?: boolean; modeChange?: (mode: 'visual' | 'code') => void } = {}) {
  const state: unknown[] = [];
  const refs: { current: unknown }[] = [];
  const effects: (() => void | (() => void))[] = [];
  let stateIndex = 0;
  let refIndex = 0;
  let collectEffects = true;
  const listeners = new Map<string, (event: unknown) => void>();
  const changes: [string, boolean][] = [];
  const saved: string[] = [];
  class Target {
    inEditor = true;
    overlay = false;
    closest(selector: string): unknown { return selector === '[data-page-editor-shell]' ? root : this.overlay ? this : null; }
  }
  let entered = 0;
  const root = { contains: (target: unknown) => target === root || target instanceof Target && target.inEditor,
    requestFullscreen: async () => { entered++; } };
  const document = { fullscreenElement: null as unknown, activeElement: null as unknown, fullscreenEnabled: options.fullscreenEnabled ?? true,
    exitFullscreen: async () => {},
    addEventListener: (name: string, listener: (event: unknown) => void) => listeners.set(`document:${name}`, listener),
    removeEventListener: (name: string) => { listeners.delete(`document:${name}`); } };
  const localStorage = {
    getItem: () => { if (options.storageBlocked) throw new Error('blocked'); return options.stored ?? null; },
    setItem: (_key: string, value: string) => { if (options.storageBlocked) throw new Error('full'); saved.push(value); },
  };
  const window = { localStorage,
    addEventListener: (name: string, listener: (event: unknown) => void) => listeners.set(`window:${name}`, listener),
    removeEventListener: (name: string) => { listeners.delete(`window:${name}`); } };
  const loaded = await loadToolbar({ window, document, Element: Target, HTMLElement: Target }, {
    useState(initial: unknown) { const index = stateIndex++; if (!(index in state)) state[index] = initial;
      return [state[index], (next: unknown) => { state[index] = typeof next === 'function' ? next(state[index]) : next; }]; },
    useRef(initial: unknown) { const index = refIndex++; return refs[index] ??= { current: initial }; },
    useEffect(effect: () => void | (() => void)) { if (collectEffects) effects.push(effect); },
  });
  const props = { backHref: '/admin/pages', title: 'Example', dirty: options.dirty ?? true, saving: false, canUndo: true, canRedo: true,
    editorMode: options.editorMode, modeChangeDisabled: options.modeChangeDisabled, onEditorModeChange: options.modeChange,
    published: options.published ?? false, viewHref: options.viewHref, help: options.help,
    onSelectPageSettings: options.selectPageSettings,
    disabled: options.disabled ?? false, saveDisabled: options.saveDisabled ?? false, onPublish: options.publish,
    preview: false, settingsOpen: false, listView: false, outline: false, distractionFree: options.distractionFree ?? false,
    topToolbar: false, spotlight: false, onUndo() {}, onRedo() {}, onSave() {}, onTogglePreview() {}, onToggleSettings() {},
    onToggleListView() {}, onToggleOutline() {}, onDistractionFreeChange: (value: boolean) => changes.push(['focus', value]),
    onTopToolbarChange: (value: boolean) => { props.topToolbar = value; changes.push(['top', value]); },
    onSpotlightChange: (value: boolean) => { props.spotlight = value; changes.push(['spotlight', value]); } };
  const render = () => { stateIndex = 0; refIndex = 0; return nodes((loaded.PageEditorToolbar as (props: unknown) => unknown)(props)); };
  const initial = render();
  (initial.find((node) => 'data-page-editor-toolbar' in node.props)!.props.ref as { current: unknown }).current = new Target();
  let focusRestored = 0;
  (initial.find((node) => node.props['aria-label'] === 'More options')!.props.ref as { current: unknown }).current = { focus: () => focusRestored++ };
  const cleanup = effects.map((effect) => effect());
  collectEffects = false;
  const click = (label: string) => {
    const item = render().find((node) => typeof node.props.onClick === 'function' && text(node.props.children) === label);
    assert.ok(item, label);
    assert.equal(item.props.disabled ?? false, false, label);
    (item.props.onClick as () => void)();
  };
  const openMenu = () => (render().find((node) => node.props['aria-label'] === 'More options')!.props.onClick as () => void)();
  return { state, saved, changes, listeners, root, document, window, Target, render, click, openMenu,
    cleanup: () => cleanup.forEach((operation) => operation?.()), entered: () => entered, focusRestored: () => focusRestored };
}

test('code and visual mode dispatch one host action; unapplied edits block destructive mode transitions', async () => {
  const modes: string[] = [];
  for (const editorMode of ['visual', 'code'] as const) {
    const editor = await fixture({ editorMode, modeChange: (mode) => modes.push(mode) });
    try { editor.openMenu(); editor.click(editorMode === 'visual' ? 'Code editor' : 'Visual editor'); }
    finally { editor.cleanup(); }
  }
  assert.deepEqual(modes, ['code', 'visual']);
  const pending = await fixture({ editorMode: 'code', modeChangeDisabled: true, modeChange: (mode) => modes.push(mode) });
  try {
    pending.openMenu();
    for (const name of ['Visual editor', 'List view', 'Outline']) {
      assert.equal(pending.render().find((node) => text(node.props.children) === name && 'onClick' in node.props)?.props.disabled, true, name);
    }
    assert.equal(pending.render().find((node) => node.props['aria-label'] === 'Preview')?.props.disabled, true);
    assert.equal(pending.render().find((node) => node.props['aria-label'] === 'Settings')?.props.disabled, true);
    assert.deepEqual(modes, ['code', 'visual']);
  } finally { pending.cleanup(); }
});

test('distraction-free hides the document toolbar and exposes an explicit exit action', async () => {
  const editor = await fixture({ distractionFree: true });
  try {
    assert.equal((editor.render().find((node) => 'data-page-editor-toolbar' in node.props)?.props.style as { display: string }).display, 'none');
    editor.click('Leave distraction-free mode'); assert.deepEqual(editor.changes, [['top', false], ['spotlight', false], ['focus', false]]);
  } finally { editor.cleanup(); }
});

test('document title opens the owning Page settings action and respects disabled or absent capabilities', async () => {
  let selected = 0;
  const editable = await fixture({ selectPageSettings: () => selected++ });
  try { editable.click('Example'); assert.equal(selected, 1); }
  finally { editable.cleanup(); }
  const disabled = await fixture({ disabled: true, selectPageSettings: () => selected++ });
  try {
    const action = disabled.render().find((node) => node.props['aria-label'] === 'Page settings');
    assert.ok(action); assert.equal(action.props.disabled, true); assert.equal(selected, 1);
  } finally { disabled.cleanup(); }
  const readonly = await fixture();
  try { assert.equal(readonly.render().some((node) => node.props['aria-label'] === 'Page settings'), false); }
  finally { readonly.cleanup(); }
});

test('published Pages use one Update action and keep the saved frontend link available during recovery', async () => {
  let updates = 0;
  const href = 'https://site.test/subsite/bangla/?p=42';
  const edited = await fixture({ published: true, viewHref: href, publish: () => updates++ });
  try {
    assert.equal(edited.render().some((node) => node.props['aria-label'] === 'Save'), false);
    const primary = edited.render().find((node) => node.props.onClick && text(node.props.children) === 'Update');
    assert.equal(primary?.props.variant, 'default');
    assert.doesNotMatch(String(primary?.props.className), /(?:bg-|text-|border-\[)/u, 'Toolbar geometry must preserve the shared primary-action colors.');
    edited.click('Update'); assert.equal(updates, 1);
    const link = edited.render().find((node) => node.type === 'a' && text(node.props.children) === 'View Page');
    assert.ok(link); assert.equal(link.props.href, href);
    assert.equal(link.props.target, '_blank'); assert.equal(link.props.rel, 'noopener noreferrer');
    assert.equal(link.props['aria-label'], 'View Page'); assert.equal(link.props.title, 'View Page');
    assert.ok(nodes(link.props.children).some((node) => node.type === 'span' && node.props.className === 'hidden sm:inline'), 'The compact mobile icon retains its full accessible name.');
  } finally { edited.cleanup(); }
  for (const options of [{ dirty: false }, { saveDisabled: true }, { disabled: true }]) {
    const recovery = await fixture({ ...options, published: true, viewHref: href, publish: () => updates++ });
    try {
      assert.equal(recovery.render().find((node) => node.props.onClick && text(node.props.children) === 'Update')?.props.disabled, true);
      assert.equal(recovery.render().find((node) => node.type === 'a' && text(node.props.children) === 'View Page')?.props.href, href);
    } finally { recovery.cleanup(); }
  }
  for (const options of [{ published: false, viewHref: href }, { published: true }]) {
    const unavailable = await fixture(options);
    try { assert.equal(unavailable.render().some((node) => node.type === 'a' && text(node.props.children) === 'View Page'), false); }
    finally { unavailable.cleanup(); }
  }
});

test('document and view controls form two compact mobile groups with preserved status announcements', async () => {
  const editor = await fixture({ published: true, viewHref: 'https://site.test/page', publish() {} });
  try {
    const tree = editor.render();
    const document = tree.find((node) => 'data-page-editor-document-actions' in node.props);
    const views = tree.find((node) => 'data-page-editor-view-actions' in node.props);
    assert.ok(document && views);
    assert.match(String(document.props.className), /w-full min-w-0/u);
    assert.match(String(views.props.className), /w-full min-w-0 flex-wrap items-center gap-1/u);
    assert.ok(nodes(document.props.children).some((node) => text(node.props.children) === 'Update' && node.props.onClick));
    assert.ok(nodes(views.props.children).some((node) => node.props['aria-label'] === 'More options'));
    const status = nodes(document.props.children).find((node) => node.props.role === 'status');
    assert.equal(status?.props['aria-live'], 'polite');
    assert.equal(text(status?.props.children), 'Unsaved changes');
    assert.ok(nodes(status?.props.children).some((node) => node.props.className === 'sr-only sm:not-sr-only'));
  } finally { editor.cleanup(); }
});

test('Help reuses the options menu and restores its trigger after dialog dismissal', async () => {
  const help = 'Enter the page title and content, then save a draft or publish it.';
  const editor = await fixture({ help });
  try {
    assert.equal(editor.render().some((node) => node.props.role === 'menuitem' && text(node.props.children) === 'Help'), false);
    editor.openMenu(); editor.click('Help');
    const tree = editor.render();
    assert.equal(tree.some((node) => node.props.role === 'menu'), false);
    const dialog = tree.find((node) => node.type === 'Dialog' && text(node.props.children).includes(help));
    assert.ok(dialog); assert.equal(dialog.props.open, true);
    const content = nodes(dialog.props.children).find((node) => node.type === 'DialogContent');
    assert.ok(content);
    let prevented = 0;
    (content.props.onCloseAutoFocus as (event: unknown) => void)({ preventDefault: () => prevented++ });
    assert.equal(prevented, 1); assert.equal(editor.focusRestored(), 2);
    (dialog.props.onOpenChange as (open: boolean) => void)(false);
    assert.equal(editor.render().find((node) => node.type === 'Dialog' && text(node.props.children).includes(help))?.props.open, false);
  } finally { editor.cleanup(); }
  const absent = await fixture();
  try { absent.openMenu(); assert.equal(absent.render().some((node) => node.props.role === 'menuitem' && text(node.props.children) === 'Help'), false); }
  finally { absent.cleanup(); }
});

test('preferences hydrate modes, survive blocked storage and synchronize validated cross-tab changes', async () => {
  const stored = JSON.stringify({ version: 1, labels: false, topToolbar: true, spotlight: true });
  const control = await fixture({ stored });
  assert.deepEqual(control.changes, [['top', true], ['spotlight', true]]);
  control.openMenu(); control.click('Top toolbar');
  assert.equal(control.saved.length, 1);
  assert.deepEqual(JSON.parse(control.saved[0]!), { version: 1, labels: false, topToolbar: false, spotlight: true });
  const sync = control.listeners.get('window:storage')!;
  sync({ key: 'platform.page-editor.preferences', newValue: '{', storageArea: control.window.localStorage });
  sync({ key: 'another-preference', newValue: stored, storageArea: control.window.localStorage });
  sync({ key: 'platform.page-editor.preferences', newValue: stored, storageArea: {} });
  assert.equal(control.changes.length, 3);
  sync({ key: 'platform.page-editor.preferences', newValue: null, storageArea: control.window.localStorage });
  assert.deepEqual(control.changes.slice(-2), [['top', false], ['spotlight', false]]);
  control.cleanup(); assert.equal(control.listeners.size, 0);
  const blocked = await fixture({ storageBlocked: true });
  blocked.openMenu(); blocked.click('Spotlight mode');
  assert.deepEqual(blocked.changes, [['spotlight', true]]);
  assert.equal(blocked.saved.length, 0);
  assert.ok(blocked.render().some((node) => node.props.children === 'Preferences apply here, but could not be saved on this device.'));
  blocked.cleanup();
});

test('distraction-free Escape respects consumed keys, foreign editors and nested overlays', async () => {
  const control = await fixture({ distractionFree: true });
  const escape = control.listeners.get('window:keydown')!;
  let prevented = 0;
  const target = new control.Target();
  escape({ key: 'Escape', defaultPrevented: true, target, preventDefault: () => prevented++ });
  target.inEditor = false; escape({ key: 'Escape', target, preventDefault: () => prevented++ });
  target.inEditor = true; target.overlay = true; escape({ key: 'Escape', target, preventDefault: () => prevented++ });
  assert.equal(control.changes.filter(([mode]) => mode === 'focus').length, 0);
  target.overlay = false; escape({ key: 'Escape', target, preventDefault: () => prevented++ });
  assert.deepEqual(control.changes.at(-1), ['focus', false]); assert.equal(prevented, 1);
  control.cleanup();
});

test('fullscreen targets its editor, contains entry/exit failures and disables unsupported capability', async () => {
  const control = await fixture();
  control.openMenu(); control.click('Fullscreen'); await setImmediate();
  assert.equal(control.entered(), 1);
  control.document.fullscreenElement = control.root;
  control.listeners.get('document:fullscreenchange')!({});
  control.document.exitFullscreen = async () => { throw new Error('denied'); };
  control.openMenu(); control.click('Exit fullscreen'); await setImmediate();
  assert.ok(control.render().some((node) => node.props.role === 'alert' && node.props.children === 'Fullscreen could not be changed. Try again.'));
  control.document.fullscreenElement = null;
  control.listeners.get('document:fullscreenchange')!({});
  control.root.requestFullscreen = async () => { throw new Error('denied'); };
  control.openMenu(); control.click('Fullscreen'); await setImmediate();
  assert.ok(control.render().some((node) => node.props.role === 'alert'));
  control.cleanup();
  const unsupported = await fixture({ fullscreenEnabled: false });
  unsupported.openMenu();
  const fullscreen = unsupported.render().find((node) => node.props.role === 'menuitem' && text(node.props.children) === 'Fullscreen');
  assert.equal(fullscreen?.props.disabled, true);
  unsupported.cleanup();
});

test('options support wrapping arrows, Home/End, natural Tab and Escape focus restoration', async () => {
  const control = await fixture();
  control.openMenu();
  const menu = control.render().find((node) => node.props.role === 'menu')!;
  const items = Array.from({ length: 3 }, () => ({ focus() { control.document.activeElement = this; } }));
  control.document.activeElement = items[0]!;
  let consumed = 0;
  const key = (value: string) => (menu.props.onKeyDown as (event: unknown) => void)({ key: value,
    currentTarget: { querySelectorAll: () => items }, preventDefault: () => consumed++, stopPropagation() {} });
  key('ArrowUp'); assert.equal(control.document.activeElement, items[2]);
  key('Home'); assert.equal(control.document.activeElement, items[0]);
  key('End'); assert.equal(control.document.activeElement, items[2]);
  key('ArrowDown'); assert.equal(control.document.activeElement, items[0]);
  key('Tab'); assert.equal(consumed, 4);
  key('Escape'); assert.equal(control.focusRestored(), 1);
  assert.equal(control.render().some((node) => node.props.role === 'menu'), false);
  control.cleanup();
});

test('unavailable saves keep view controls usable and publish calls its document owner', async () => {
  let published = 0;
  const control = await fixture({ saveDisabled: true, publish: () => published++ });
  const buttons = control.render();
  assert.equal(buttons.find((node) => node.props['aria-label'] === 'Save')!.props.disabled, true);
  assert.equal(buttons.find((node) => text(node.props.children) === 'Publish' && node.props.onClick)!.props.disabled, true);
  for (const label of ['Preview', 'Settings', 'Undo']) assert.equal(buttons.find((node) => node.props['aria-label'] === label)!.props.disabled ?? false, false);
  control.cleanup();
  const editable = await fixture({ publish: () => published++ });
  editable.click('Publish'); assert.equal(published, 1); editable.cleanup();
  const locked = await fixture({ disabled: true });
  for (const label of ['Preview', 'Settings']) assert.equal(locked.render().find((node) => node.props['aria-label'] === label)!.props.disabled ?? false, false);
  assert.equal(locked.render().find((node) => node.props['aria-label'] === 'Undo')!.props.disabled, true);
  locked.cleanup();
});

test('duplicate fullscreen requests are suppressed and late failures do not write after unmount', async () => {
  const control = await fixture();
  let reject!: (error: Error) => void;
  let requested = 0;
  control.root.requestFullscreen = () => { requested++; return new Promise<void>((_resolve, failure) => { reject = failure; }); };
  control.openMenu();
  const action = control.render().find((node) => node.props.role === 'menuitem' && text(node.props.children) === 'Fullscreen')!.props.onClick as () => void;
  action(); action(); assert.equal(requested, 1);
  control.cleanup();
  const before = control.state.slice();
  reject(new Error('unmounted'));
  await setImmediate();
  assert.deepEqual(control.state, before);
});
