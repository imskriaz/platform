import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { messageTranslator, type MessageTranslator } from '../lib/messageTranslator.ts';

type Mode = 'system' | 'light' | 'dark';
type Preview = { site_id: string; appearance_mode: Mode };
type Listener = (event?: { key: string; newValue: string | null }) => void;
type Slot = { value?: unknown; dependencies?: readonly unknown[]; cleanup?: () => void };

async function fixture(options: { stored?: string; denied?: boolean; dark?: boolean; preview?: Preview; siteID?: string } = {}) {
  const storageListeners = new Set<Listener>();
  const mediaListeners = new Set<Listener>();
  const writes: Array<{ key: string; value: string }> = [];
  let writeAttempts = 0;
  let stored = options.stored ?? null;
  let preview = options.preview ?? null;
  let siteID: string | undefined = options.siteID ?? '4';
  let mediaMatches = options.dark ?? false;
  let contextValue: { mode: Mode; setMode: (mode: Mode) => void };
  let cursor = 0;
  let dirty = false;
  const slots: Slot[] = [];
  let pending: Array<{ index: number; effect: () => void | (() => void); dependencies: readonly unknown[] }> = [];
  const react = {
    createContext: () => ({ Provider: 'AppearanceProvider' }),
    useContext: () => contextValue,
    useState: (initial: unknown) => {
      const index = cursor++;
      const slot = slots[index] ?? (slots[index] = { value: initial });
      return [slot.value, (value: unknown) => { if (!Object.is(slot.value, value)) { slot.value = value; dirty = true; } }];
    },
    useEffect: (effect: () => void | (() => void), dependencies: readonly unknown[]) => {
      const index = cursor++;
      const previous = slots[index]?.dependencies;
      if (!previous || previous.length !== dependencies.length || dependencies.some((value, offset) => !Object.is(value, previous[offset]))) pending.push({ index, effect, dependencies });
    },
    useSyncExternalStore: () => preview,
  };
  const media = {
    get matches() { return mediaMatches; },
    addEventListener(name: string, listener: Listener) { assert.equal(name, 'change'); mediaListeners.add(listener); },
    removeEventListener(name: string, listener: Listener) { assert.equal(name, 'change'); mediaListeners.delete(listener); },
  };
  const window = {
    localStorage: {
      getItem(key: string) { assert.equal(key, 'platform:appearance-mode'); if (options.denied) throw new Error('Storage denied'); return stored; },
      setItem(key: string, value: string) { writeAttempts++; if (options.denied) throw new Error('Storage denied'); stored = value; writes.push({ key, value }); },
    },
    matchMedia(query: string) { assert.equal(query, '(prefers-color-scheme: dark)'); return media; },
    addEventListener(name: string, listener: Listener) { assert.equal(name, 'storage'); storageListeners.add(listener); },
    removeEventListener(name: string, listener: Listener) { assert.equal(name, 'storage'); storageListeners.delete(listener); },
  };
  const dataset: { appearanceMode?: string; appearancePreference?: string } = {};
  const classes = new Set<string>(['existing-theme-class']);
  const classList = { toggle: (name: string, enabled: boolean) => enabled ? classes.add(name) : classes.delete(name) };
  const context = vm.createContext({ window, document: { documentElement: { dataset, classList } } });
  async function load(file: string, dependencies: Record<string, unknown>) {
    const source = await readFile(new URL(file, import.meta.url), 'utf8');
    const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    const module = { exports: {} as Record<string, unknown> };
    const execute = vm.runInContext(`(function(require,module,exports){${code}\n})`, context);
    execute((name: string) => dependencies[name] ?? assert.fail(`Unexpected dependency ${name}`), module, module.exports);
    return module.exports;
  }
  const previewHook = await load('../lib/useCustomiserPreview.ts', {
    react,
    './customiserPreview': { isCustomiserPreviewFrame: () => true, parseCustomiserPreview: () => assert.fail('Transport validation belongs to the preview hook tests.') },
  });
  const loaded = await load('./AppearanceMode.tsx', {
    react,
    'react/jsx-runtime': { jsx: (type: unknown, props: { value: typeof contextValue; children: unknown }) => {
      if (type === 'AppearanceProvider') { contextValue = props.value; return props.children; }
      return { type, props };
    } },
    'lucide-react': { Monitor: 'Monitor', Moon: 'Moon', Sun: 'Sun' },
    '@radix-ui/themes': { Theme: 'Theme' },
    '@platform/api-client': { useApiInfo: () => ({ data: siteID ? { site_id: siteID } : undefined }) },
    '@/lib/useCustomiserPreview': previewHook,
  }) as {
    AppearanceModeProvider: (props: { children: unknown }) => unknown;
    AppearanceModeControl: (props: { mode: Mode; onChange: (mode: Mode) => void; translate: MessageTranslator }) => {
      type: string; props: { 'aria-label': string; title: string; onClick: () => void; className: string };
    };
  };
  const render = () => {
    for (let pass = 0; pass < 10; pass++) {
      cursor = 0; dirty = false; pending = [];
      loaded.AppearanceModeProvider({ children: null });
      for (const { index, effect, dependencies } of pending) {
        slots[index]?.cleanup?.();
        slots[index] = { dependencies, cleanup: effect() || undefined };
      }
      if (!dirty) {
        if (dataset.appearanceMode) {
          assert.equal(classes.has('dark'), dataset.appearanceMode === 'dark');
          assert.equal(classes.has('light'), dataset.appearanceMode === 'light');
          assert.ok(classes.has('existing-theme-class'));
        }
        return;
      }
    }
    assert.fail('Appearance effects did not settle.');
  };
  render();
  return {
    dataset, writes, mediaListeners, storageListeners,
    preference: () => contextValue.mode,
    attempts: () => writeAttempts,
    stored: () => stored,
    control(translate: MessageTranslator) { return loaded.AppearanceModeControl({ mode: contextValue.mode, onChange(mode) { contextValue.setMode(mode); render(); }, translate }); },
    setMode(mode: Mode) { contextValue.setMode(mode); render(); },
    preview(value: Preview | null) { preview = value; render(); },
    site(value?: string) { siteID = value; render(); },
    systemDark(value: boolean) { mediaMatches = value; for (const listener of [...mediaListeners]) listener(); },
    storage(value: string | null, key = 'platform:appearance-mode') { for (const listener of [...storageListeners]) listener({ key, newValue: value }); render(); },
    unmount() { for (const slot of slots) slot.cleanup?.(); },
  };
}

test('denied preference storage still applies system and explicit appearance modes', async () => {
  const f = await fixture({ denied: true, dark: true });
  assert.equal(f.preference(), 'system');
  assert.equal(f.dataset.appearanceMode, 'dark');
  assert.equal(f.dataset.appearancePreference, 'system');
  assert.equal(f.mediaListeners.size, 1);
  f.setMode('light');
  assert.equal(f.dataset.appearanceMode, 'light');
  assert.equal(f.dataset.appearancePreference, 'light');
  assert.equal(f.mediaListeners.size, 0);
  assert.equal(f.writes.length, 0);
  assert.equal(f.attempts(), 2);
  f.unmount();
  assert.equal(f.storageListeners.size, 0);
});

test('translated appearance controls cycle real preferences and persistence without changing their effect', async () => {
  const translate = messageTranslator({ locale: 'bn', text_domain: 'platform', plural_forms: 'nplurals=2; plural=(n != 1);', messages: {
    System: ['সিস্টেম'], Light: ['হালকা'], Dark: ['গাঢ়'],
    'Appearance: {mode}. Switch to {next}': ['চেহারা: {mode}। {next} মোডে যান'],
    'Appearance: {mode}': ['চেহারা: {mode}'],
  } });
  const f = await fixture({ stored: 'system' });
  for (const [mode, next, label, title] of [
    ['system', 'light', 'চেহারা: সিস্টেম। হালকা মোডে যান', 'চেহারা: সিস্টেম'],
    ['light', 'dark', 'চেহারা: হালকা। গাঢ় মোডে যান', 'চেহারা: হালকা'],
    ['dark', 'system', 'চেহারা: গাঢ়। সিস্টেম মোডে যান', 'চেহারা: গাঢ়'],
  ] as const) {
    assert.equal(f.preference(), mode);
    const writes = f.writes.length;
    const control = f.control(translate);
    assert.equal(control.type, 'button');
    assert.equal(control.props['aria-label'], label);
    assert.equal(control.props.title, title);
    assert.match(control.props.className, /\bh-11 w-11\b/u);
    assert.doesNotMatch(control.props.className, /\bsm:(?:h|w)-8\b/u);
    assert.equal(f.writes.length, writes, 'Rendering translated names cannot change the preference.');
    control.props.onClick();
    assert.equal(f.preference(), next);
    assert.equal(f.dataset.appearancePreference, next);
    assert.equal(f.stored(), next);
    assert.equal(f.writes.length, writes + 1, 'Each activation persists exactly one preference.');
  }
  f.unmount();
  assert.equal(f.mediaListeners.size, 0);
  assert.equal(f.storageListeners.size, 0);
});

test('same-Site preview overrides the stored preference without changing storage and restores it on exit', async () => {
  const f = await fixture({ stored: 'dark', preview: { site_id: '4', appearance_mode: 'light' } });
  assert.equal(f.preference(), 'light');
  assert.equal(f.dataset.appearanceMode, 'light');
  assert.equal(f.stored(), 'dark');
  assert.equal(f.attempts(), 0);
  f.storage('system');
  assert.equal(f.preference(), 'light');
  assert.equal(f.attempts(), 0, 'Cross-tab preference updates cannot persist an unpublished preview.');
  f.preview({ site_id: '4', appearance_mode: 'system' });
  assert.equal(f.dataset.appearancePreference, 'system');
  f.systemDark(true);
  assert.equal(f.dataset.appearanceMode, 'dark');
  assert.equal(f.attempts(), 0);
  f.preview(null);
  assert.equal(f.preference(), 'system');
  assert.equal(f.stored(), 'system');
  assert.equal(f.writes.length, 1);
  f.unmount();
  assert.equal(f.mediaListeners.size, 0);
});

test('the existing preview hook rejects foreign and missing Site identity for appearance overrides', async () => {
  const f = await fixture({ stored: 'dark', preview: { site_id: '5', appearance_mode: 'light' } });
  assert.equal(f.preference(), 'dark');
  assert.equal(f.dataset.appearanceMode, 'dark');
  f.preview({ site_id: '4', appearance_mode: 'light' });
  assert.equal(f.preference(), 'light');
  const writesBeforeMissingSite = f.writes.length;
  f.site(undefined);
  assert.equal(f.preference(), 'dark');
  assert.equal(f.dataset.appearanceMode, 'dark');
  assert.equal(f.writes.length, writesBeforeMissingSite + 1);
  f.site('4');
  assert.equal(f.preference(), 'light');
  assert.equal(f.writes.length, writesBeforeMissingSite + 1);
  f.unmount();
});

test('system media subscriptions follow effective appearance and release on changes and unmount', async () => {
  const f = await fixture({ stored: 'system', dark: false });
  assert.equal(f.mediaListeners.size, 1);
  assert.equal(f.storageListeners.size, 1);
  f.systemDark(true);
  assert.equal(f.dataset.appearanceMode, 'dark');
  f.setMode('light');
  assert.equal(f.mediaListeners.size, 0);
  f.systemDark(true);
  assert.equal(f.dataset.appearanceMode, 'light');
  f.setMode('system');
  assert.equal(f.mediaListeners.size, 1);
  f.preview({ site_id: '4', appearance_mode: 'dark' });
  assert.equal(f.mediaListeners.size, 0);
  f.preview({ site_id: '4', appearance_mode: 'system' });
  assert.equal(f.mediaListeners.size, 1);
  f.unmount();
  assert.equal(f.mediaListeners.size, 0);
  assert.equal(f.storageListeners.size, 0);
});
