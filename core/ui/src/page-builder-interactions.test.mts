import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import type { BlockTree } from '@platform/api-client';
import * as model from './page-builder-model.ts';
import * as commands from './page-builder-commands.ts';
import * as document from './page-builder-document.ts';
import * as statistics from './page-builder-statistics.ts';
import * as extensions from '@platform/extensions';
import * as style from '@platform/extensions/block-style';
import * as blockTheme from './block-theme.ts';
import * as blockEditorModel from './block-editor-model.ts';

type ElementTree = { type: unknown; props: Record<string, any> };
const nodes = (value: any): ElementTree[] => Array.isArray(value) ? value.flatMap(nodes) : value?.props ? [value, ...nodes(value.props.children)] : [];
const text = (value: any): string => typeof value === 'string' ? value : Array.isArray(value) ? value.map(text).join('') : value?.props ? text(value.props.children) : '';
const tree: BlockTree = { post_id: '42', revision: 'a'.repeat(43), blocks: [
  { metadata: {}, client_id: 'root', block_type: 'core.container', parent_client_id: null, sort_order: 0, content: {} },
  { metadata: {}, client_id: 'child', block_type: 'core.text', parent_client_id: 'root', sort_order: 0, content: { text: 'Before' } },
] };

async function fixture(component: 'PageBuilder' | 'DocumentCodeEditor' = 'DocumentCodeEditor', overrides: Record<string, unknown> = {}, environment: Record<string, unknown> = {}) {
  const source = await readFile(new URL('./page-builder.tsx', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(`${source}\nexport { DocumentCodeEditor };`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const state: any[] = []; const refs: { current: any }[] = []; const effects: (() => unknown)[] = [];
  let at = 0; let refAt = 0; let mounting = true;
  let builderContext: any;
  const react = {
    createContext: () => ({ Provider: 'provider' }), useContext: () => builderContext,
    useMemo: (fn: () => unknown) => fn(), useId: () => 'move-hint',
    useRef(initial: unknown) { return refs[refAt++] ??= { current: initial }; },
    useState(initial: unknown) { const index = at++; if (!(index in state)) state[index] = typeof initial === 'function' ? initial() : initial;
      return [state[index], (value: unknown) => { state[index] = typeof value === 'function' ? value(state[index]) : value; }]; },
    useEffect(fn: () => unknown) { if (mounting) effects.push(fn); },
  };
  const jsx = (type: unknown, props: Record<string, unknown>) => ({ type, props });
  const primitives = new Proxy({}, { get: (_target, key) => key });
  const dependencies: Record<string, unknown> = { 'lucide-react': primitives, react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    '@platform/extensions': extensions, '@platform/extensions/block-style': style, './block-theme.ts': blockTheme,
    './block-editor-model.ts': blockEditorModel,
    './page-builder-model.ts': model, './page-builder-commands.ts': commands, './page-builder-document.ts': document,
    './page-builder-statistics.ts': statistics, './page-builder.css': {},
    './block-inspector.tsx': primitives, './field-translation.tsx': primitives, './primitives.tsx': primitives,
    './dialog.tsx': primitives, './popover.tsx': primitives };
  const loaded = { exports: {} as Record<string, any> };
  const execute = vm.runInNewContext(`(function(require,module,exports){${compiled}\n})`, { structuredClone, performance, crypto, setTimeout, clearTimeout, ...environment }) as Function;
  execute((name: string) => dependencies[name] ?? assert.fail(`Unexpected dependency ${name}`), loaded, loaded.exports);
  const accepted: BlockTree[] = []; const validity: boolean[] = []; const modes: string[] = [];
  let rejected = false; let failures = 0;
  const props: any = { tree, definitions: [{ key: 'core.container' }, { key: 'core.text' }], registry: {}, context: {},
    selectedId: 'root', translate: (value: string) => value, defaults: () => ({}), onSelect() {}, onInsert() {},
    onChange: (next: BlockTree) => { if (rejected) return false; accepted.push(next); return true; },
    onEditValidityChange: (valid: boolean) => validity.push(valid), onError: () => failures++,
    onEditorModeChange: (mode: string) => modes.push(mode), ...overrides };
  const render = () => { at = 0; refAt = 0; const value = component === 'DocumentCodeEditor'
    ? loaded.exports.DocumentCodeEditor({ props, reportValidity: props.onEditValidityChange }) : loaded.exports.PageBuilder(props);
    mounting = false; const result = nodes(value);
    if (component === 'PageBuilder') builderContext = result.find((node) => node.props.value?.cutBlocks)?.props.value;
    return result; };
  const initial = render();
  if (component === 'DocumentCodeEditor') effects.forEach((effect) => effect());
  else (initial.find((node) => node.props['data-builder-panel'] === 'canvas')!.props.ref as { current: any }).current = { contains: () => true, focus() {} };
  const input = () => render().find((node) => node.type === 'textarea')!;
  const button = (label: string) => render().find((node) => 'onClick' in node.props && text(node.props.children) === label)!;
  const change = (value: string) => input().props.onChange({ currentTarget: { value } });
  const context = () => render().find((node) => node.props.value?.cutBlocks)?.props.value;
  return { props, accepted, validity, modes, effects, initial, render, input, button, change, context, rejected: () => { rejected = true; }, failures: () => failures };
}

test('inspector validity shares the existing save and command fence without clearing an inline editor fault', async () => {
  let report!: (valid: boolean) => void;
  const editor = await fixture('PageBuilder', { activePanel: 'inspector', renderInspector: (...args: any[]) => { report = args[4]; return 'Inspector'; } });
  const inspector = editor.render().find((node) => typeof node.type === 'function' && node.type.name === 'CanonicalInspector');
  assert.ok(inspector && typeof inspector.type === 'function'); inspector.type();
  report(false); assert.equal(editor.validity.at(-1), false);
  const context = editor.context(); context.reportEditValidity('child', false);
  report(true); assert.equal(editor.validity.at(-1), false);
  context.reportEditValidity('child', true); assert.equal(editor.validity.at(-1), true);
});

test('settings handoff retains an invalid inspector draft until repaired', async () => {
  const changed: string[] = [];
  const editor = await fixture('PageBuilder', { activePanel: 'inspector', pageSettings: 'Page settings', settingsMode: 'block', onSettingsModeChange: (mode: string) => changed.push(mode) });
  editor.context().reportEditValidity('inspector:root', false);
  editor.button('Page').props.onClick();
  assert.deepEqual(changed, []); assert.equal(editor.failures(), 1);
  assert.equal(editor.validity.at(-1), false);
  editor.context().reportEditValidity('inspector:root', true);
  editor.button('Page').props.onClick();
  assert.deepEqual(changed, ['page']);
});

test('leaving code restores focus to the selected node, empty canvas or retained settings without a history change', async () => {
  for (const target of ['selected', 'empty', 'inspector']) {
    const editor = await fixture('PageBuilder', { editorMode: 'visual', activePanel: target === 'inspector' ? 'inspector' : 'canvas' });
    const focused: string[] = [];
    const canvas = editor.initial.find((node) => node.props['data-builder-panel'] === 'canvas')!.props.ref.current;
    canvas.querySelector = () => target === 'empty' ? null : { focus: () => focused.push('selected') };
    canvas.focus = () => focused.push('empty');
    editor.initial.find((node) => node.props.className === 'platform-page-builder')!.props.ref.current = { querySelectorAll: () => [
      { getClientRects: () => [], focus: () => assert.fail('Hidden panel fields must not take focus') },
      { getClientRects: () => [{}], focus: () => focused.push('inspector') },
    ] };
    const effect = editor.effects.find((operation) => operation.toString().includes('previousEditorMode.current'));
    assert.ok(effect); effect(); assert.deepEqual(focused, []);
    editor.props.editorMode = 'code'; effect(); assert.deepEqual(focused, []);
    editor.props.editorMode = 'visual'; effect(); assert.deepEqual(focused, [target]);
    effect(); assert.deepEqual(focused, [target]); assert.equal(editor.accepted.length, 0);
    assert.equal(editor.props.activePanel, target === 'inspector' ? 'inspector' : 'canvas');
  }
});

test('code applies one immutable canonical change with stable identities; Cancel discards only staged source', async () => {
  const editor = await fixture(); const original = editor.input().props.value;
  assert.equal(editor.input().props.spellCheck, false, 'JSON editing must not inherit prose spellchecking.');
  assert.match(editor.input().props.className, /\bplatform-page-builder-code-input\b/u);
  const changed = JSON.parse(original); changed.blocks[1].content.text = 'After';
  editor.change(JSON.stringify(changed)); assert.equal(editor.validity.at(-1), false);
  editor.button('Apply changes').props.onClick();
  assert.equal(editor.accepted.length, 1); assert.equal(editor.accepted[0]?.post_id, '42');
  assert.equal(editor.accepted[0]?.revision, tree.revision); assert.equal(editor.accepted[0]?.blocks[1]?.content.text, 'After');
  assert.equal(editor.accepted[0]?.blocks[1]?.parent_client_id, 'root'); assert.deepEqual(editor.modes, ['visual']);
  assert.equal(editor.validity.at(-1), true); assert.equal(tree.blocks[1]?.content.text, 'Before');
  const cancelled = await fixture(); cancelled.change('{'); cancelled.button('Cancel').props.onClick();
  assert.equal(cancelled.accepted.length, 0); assert.equal(cancelled.validity.at(-1), true); assert.deepEqual(cancelled.modes, ['visual']);
});

test('malformed, foreign, stale, unknown and host-rejected code keeps the source and canonical draft', async () => {
  for (const fault of ['malformed', 'foreign', 'stale', 'unknown', 'rejected']) {
    const editor = await fixture(); const changed = JSON.parse(editor.input().props.value); changed.blocks[1].content.text = 'After';
    if (fault === 'foreign') changed.post_id = '99';
    if (fault === 'unknown') changed.blocks[1].block_type = 'plugin.unknown';
    if (fault === 'stale') editor.props.tree = { ...tree, revision: 'b'.repeat(43) };
    if (fault === 'rejected') editor.rejected();
    editor.change(fault === 'malformed' ? '<script>bad</script>' : JSON.stringify(changed));
    editor.button('Apply changes').props.onClick();
    assert.equal(editor.accepted.length, 0, fault); assert.equal(editor.modes.length, 0, fault);
    assert.equal(editor.validity.at(-1), false, fault); assert.ok(editor.render().some((node) => node.props.role === 'alert'), fault);
    assert.equal(tree.blocks[1]?.content.text, 'Before');
  }
});

test('disabled and partial catalogs expose code readonly without stripping unknown content', async () => {
  for (const fault of ['disabled', 'partial']) {
    const editor = await fixture();
    if (fault === 'disabled') editor.props.disabled = true;
    else editor.props.definitions = [{ key: 'core.container' }];
    assert.equal(editor.input().props.readOnly, true); assert.equal(editor.button('Apply changes').props.disabled, true);
    assert.deepEqual(JSON.parse(editor.input().props.value).blocks, tree.blocks); assert.equal(editor.accepted.length, 0);
    editor.button('Cancel').props.onClick(); assert.deepEqual(editor.modes, ['visual']);
  }
});

test('Cut exports a selected subtree before one removal; blocked clipboard and native fields never delete content', async () => {
  for (const fault of ['normal', 'clipboard', 'disabled', 'native', 'prevented', 'rejected']) {
    const editor = await fixture('PageBuilder'); let copied = ''; let prevented = false;
    if (fault === 'disabled') editor.props.disabled = true;
    if (fault === 'rejected') editor.rejected();
    const root = editor.render().find((node) => 'onCut' in node.props)!;
    root.props.onCut({ defaultPrevented: fault === 'prevented', target: { closest: () => fault === 'native' ? {} : null },
      clipboardData: { setData: (_type: string, value: string) => { if (fault === 'clipboard') throw new Error('Clipboard denied'); copied = value; } },
      preventDefault: () => { prevented = true; } });
    if (fault === 'normal') { assert.equal(JSON.parse(copied).blocks.length, 2); assert.equal(prevented, true);
      assert.equal(editor.accepted.length, 1); assert.deepEqual(editor.accepted[0]?.blocks, []); }
    else assert.equal(editor.accepted.length, 0, fault);
    assert.equal(tree.blocks.length, 2);
  }
});

test('contextual Cut deletes once only after a confirmed clipboard receipt for the same tree and selection', async () => {
  for (const fault of ['normal', 'denied', 'timeout', 'disabled', 'foreign', 'selection', 'locked', 'unmounted', 'rejected']) {
    let settle!: () => void; let deny!: () => void; let timeout!: () => void; let writes = 0;
    const clipboard = new Promise<void>((resolve, reject) => { settle = resolve; deny = () => reject(new Error('Clipboard denied')); });
    const owned = structuredClone(tree);
    if (fault === 'locked') owned.blocks[1]!.metadata = { lock: { move: false, remove: true } };
    const editor = await fixture('PageBuilder', { tree: owned }, {
      navigator: { clipboard: { writeText: (value: string) => { writes++; assert.equal(JSON.parse(value).blocks.length, 2); return clipboard; } } },
      setTimeout: (callback: () => void) => { timeout = callback; return 1; }, clearTimeout() {},
    });
    const pending = editor.context().cutBlocks(['root']);
    await editor.context().cutBlocks(['root']);
    if (fault === 'locked') { assert.equal(writes, 0); await pending; continue; }
    assert.equal(writes, 1, 'A duplicate action cannot write twice');
    if (fault === 'disabled') { editor.props.disabled = true; editor.render(); }
    if (fault === 'foreign') { editor.props.tree = { ...owned, post_id: '99' }; editor.render(); }
    if (fault === 'selection') { editor.props.selectedId = 'child'; editor.render(); }
    if (fault === 'unmounted') {
      const effect = editor.effects.find((fn) => fn.toString().includes('clipboardOperation.current'));
      assert.ok(effect); const cleanup = effect(); assert.equal(typeof cleanup, 'function'); (cleanup as () => void)();
    }
    if (fault === 'rejected') editor.rejected();
    if (fault === 'timeout') {
      timeout(); await pending;
      assert.equal(editor.accepted.length, 0);
      await editor.context().cutBlocks(['root']); assert.equal(writes, 1, 'An unsettled native write keeps duplicate admission busy');
      settle(); await clipboard; await Promise.resolve(); await Promise.resolve();
      assert.equal(editor.accepted.length, 0, 'A late receipt never deletes blocks');
      continue;
    }
    if (fault === 'denied') deny(); else settle();
    await pending;
    assert.equal(editor.accepted.length, fault === 'normal' ? 1 : 0, fault);
    assert.equal(owned.blocks.length, 2, 'Canonical source remains immutable');
    if (fault === 'denied') assert.ok(editor.render().some((node) => node.type === 'textarea' && node.props.readOnly), 'Clipboard rejection offers copy-only fallback');
  }
});


test('resource insertion handled by host stages configuration without generic insert or pending canvas focus', async () => {
  const handled: unknown[] = []; let generic = 0;
  const f = await fixture('PageBuilder', { definitions: [{ key: 'core.input', label: 'Input', category: 'Fields' }], onInsertResource: (definition: unknown, placement: unknown) => { handled.push({ definition, placement }); return true; }, onInsert: () => generic++ }, { document: { activeElement: null } });
  f.button('Input').props.onClick(); assert.equal(handled.length, 1); assert.equal(generic, 0); assert.equal(f.accepted.length, 0);
  f.props.disabled = true; f.button('Input').props.onClick(); assert.equal(handled.length, 1);
});
