import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import type { BlockTree } from '@platform/api-client';
import * as extensions from '@platform/extensions';
import * as style from '@platform/extensions/block-style';
import * as model from './page-builder-model.ts';
import * as commands from './page-builder-commands.ts';
import * as document from './page-builder-document.ts';
import * as statistics from './page-builder-statistics.ts';
import * as blockTheme from './block-theme.ts';
import * as blockEditorModel from './block-editor-model.ts';

type Node = { type: unknown; props: Record<string, any> };
const nodes = (value: any): Node[] => Array.isArray(value) ? value.flatMap(nodes)
  : value?.props ? [value, ...(value.type === 'Dialog' && !value.props.open ? [] : nodes(value.props.children))] : [];
const text = (value: any): string => typeof value === 'string' ? value : Array.isArray(value) ? value.map(text).join('') : value?.props ? text(value.props.children) : '';
const sourceTree = (): BlockTree => ({ post_id: '42', revision: 'a'.repeat(43), blocks: [
  { metadata: {}, client_id: 'root', block_type: 'core.container', parent_client_id: null, sort_order: 0, content: {} },
  { metadata: {}, client_id: 'child', block_type: 'core.text', parent_client_id: 'root', sort_order: 0, content: { text: 'Retained text' } },
  { metadata: {}, client_id: 'sibling', block_type: 'core.text', parent_client_id: null, sort_order: 1, content: { text: 'Sibling' } },
] });

async function fixture(component: 'BlockToolbar' | 'ListView' | 'CanvasNode' | 'CanvasBreadcrumbs' = 'BlockToolbar', environment: Record<string, unknown> = {}) {
  const source = await readFile(new URL('./page-builder.tsx', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(`${source}\nexport { BlockToolbar, ListView, CanvasNode, CanvasBreadcrumbs };`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const state: any[] = []; const refs: { current: any }[] = []; const effects: (() => any)[] = [];
  let at = 0; let refAt = 0; let mounting = true;
  const applied: any[] = []; const accepted: BlockTree[] = []; const selected: string[] = [];
  let reject = false;
  const tree = sourceTree();
  const props = { tree, definitions: [{ key: 'core.container', label: 'Container', supports: ['align', 'spacing', 'responsive', 'style'] }, { key: 'core.text', label: 'Paragraph', supports: ['align', 'spacing', 'responsive', 'style'] }], selectedId: 'root',
    translate: (value: string) => value, defaults: () => ({}), disabled: false,
    onChange: (next: BlockTree) => { accepted.push(next); return true; },
    context: { mode: 'editor', viewport: 'desktop', values: {} }, registry: { renderer: () => 'LiveRenderer' } };
  const context: any = { props, selectedIds: ['root'], children: new Map([[null, [tree.blocks[0], tree.blocks[2]]], ['root', [tree.blocks[1]]]]), moveHint: 'hint',
    select: (id: string) => selected.push(id), selectPage() {}, copyBlocks() {}, cutBlocks() {}, openInserter() {},
    begin() {}, update() {}, finish() {}, cancel() {}, commitText() {}, reportEditValidity() {} };
  const react = {
    createContext: () => ({ Provider: 'provider' }), useContext: () => context,
    useMemo: (fn: () => unknown) => fn(), useId: () => 'hint',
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
  const execute = vm.runInNewContext(`(function(require,module,exports){${compiled}\n})`, { structuredClone, performance, crypto, TextEncoder, navigator: {}, setTimeout, clearTimeout, ...environment }) as Function;
  execute((name: string) => dependencies[name] ?? assert.fail(`Unexpected dependency ${name}`), loaded, loaded.exports);
  const apply = (command: any) => { applied.push(command); if (reject) return false; accepted.push(commands.applyPageBuilderCommand(props.tree, command)); return true; };
  const render = () => { at = 0; refAt = 0; context.policy = blockEditorModel.createBlockTreeAuthoringPolicy(props.tree);
    const value = loaded.exports[component](component === 'BlockToolbar' ? { apply, onInsert() {}, rowId: 'root', clientIds: context.selectedIds }
      : component === 'ListView' ? { apply, mode: 'list', onModeChange() {} }
        : component === 'CanvasNode' ? { block: props.tree.blocks[0] } : {});
    mounting = false; return nodes(value); };
  render();
  const cleanup = effects.map((effect) => effect()).filter((value) => typeof value === 'function');
  const button = (label: string) => {
    let result = render().find((node) => node.type === 'Button' && text(node.props.children) === label);
    if (!result) { render().find((node) => node.type === 'Popover')!.props.onOpenChange(true); result = render().find((node) => node.type === 'Button' && text(node.props.children) === label); }
    assert.ok(result, `Missing ${label} control`); return result;
  };
  const open = (label: string) => { render().find((node) => node.type === 'Popover')!.props.onOpenChange(true); button(label).props.onClick(); };
  const input = () => render().find((node) => node.type === 'Input')!;
  return { props, context, applied, accepted, render, button, open, input, reject: () => { reject = true; }, unmount: () => cleanup.forEach((fn) => fn()) };
}

test('List row context uses canonical single-history commands and rename preserves content, identity and unknown Plugin blocks', async () => {
  const editor = await fixture(); editor.props.tree.blocks[0]!.block_type = 'plugin.unknown';
  editor.open('Rename'); assert.equal(editor.input().props['aria-label'], 'Block name');
  editor.input().props.onChange({ currentTarget: { value: '  Hero 🌏  ' } });
  const apply = editor.button('Apply changes').props.onClick; apply(); apply();
  assert.equal(editor.accepted.length, 1);
  assert.equal(editor.accepted[0]?.blocks[0]?.metadata.name, 'Hero 🌏');
  assert.deepEqual(editor.accepted[0]?.blocks[0]?.content, {});
  assert.equal(editor.accepted[0]?.blocks[0]?.client_id, 'root');
  assert.equal(editor.accepted[0]?.blocks[0]?.block_type, 'plugin.unknown');
  assert.equal(editor.props.tree.blocks[0]?.metadata.name, undefined);
});

test('invalid rename, cancelled dialogs and stale/foreign/disabled/unmounted callbacks cannot mutate the draft', async () => {
  for (const fault of ['invalid', 'cancel', 'stale', 'foreign', 'disabled', 'selection', 'unmounted']) {
    const editor = await fixture(); editor.open('Rename');
    editor.input().props.onChange({ currentTarget: { value: fault === 'invalid' ? '🌏'.repeat(81) : 'Hero' } });
    const retained = editor.button('Apply changes').props.onClick;
    if (fault === 'cancel') { editor.button('Cancel').props.onClick(); editor.render(); }
    if (fault === 'stale') { editor.props.tree = { ...editor.props.tree, revision: 'b'.repeat(43) }; editor.render(); }
    if (fault === 'foreign') { editor.props.tree = { ...editor.props.tree, post_id: '99' }; editor.render(); }
    if (fault === 'disabled') { editor.props.disabled = true; editor.render(); }
    if (fault === 'selection') { editor.context.selectedIds = ['sibling']; editor.render(); }
    if (fault === 'unmounted') editor.unmount();
    retained(); assert.equal(editor.accepted.length, 0, fault);
  }
});

test('bulk locks and device visibility use one atomic command; host rejection keeps dialog drafts for retry', async () => {
  const locks = await fixture(); locks.context.selectedIds = ['root', 'sibling']; locks.open('Lock');
  const check = locks.render().find((node) => node.type === 'input' && node.props.type === 'checkbox')!;
  check.props.onChange({ currentTarget: { checked: true } }); locks.button('Apply changes').props.onClick();
  assert.equal(locks.accepted.length, 1);
  assert.ok(locks.accepted[0]?.blocks.filter((block) => ['root', 'sibling'].includes(block.client_id)).every((block) => block.metadata.lock?.move));
  const visibility = await fixture(); visibility.context.selectedIds = ['root', 'sibling']; visibility.open('Device visibility');
  visibility.render().filter((node) => node.type === 'input' && node.props.type === 'checkbox').forEach((node) => node.props.onChange({ currentTarget: { checked: false } }));
  visibility.reject(); visibility.button('Apply changes').props.onClick();
  assert.equal(visibility.accepted.length, 0);
  assert.ok(visibility.render().some((node) => node.type === 'Dialog' && node.props.open));
  assert.ok(visibility.render().filter((node) => node.type === 'input' && node.props.type === 'checkbox').every((node) => node.props.checked === false));
});

test('locked subtrees disable deletion, placement and movement while retaining copy, rename, visibility and unlock', async () => {
  const editor = await fixture(); editor.props.tree.blocks[1]!.metadata = { lock: { move: true, remove: true } };
  assert.equal(editor.button('Delete').props.disabled, true);
  assert.equal(editor.button('Placement').props.disabled, true);
  assert.equal(editor.button('Move down').props.disabled, true);
  assert.equal(editor.button('Cut blocks').props.disabled, true);
  assert.notEqual(editor.button('Copy blocks').props.disabled, true);
  assert.equal(editor.button('Lock').props.disabled, false);
  assert.equal(editor.button('Device visibility').props.disabled, false);
  assert.equal(editor.button('Rename').props.disabled, false);
});

test('clear-name and show actions remove only their optional metadata field, and no-op Apply closes without history', async () => {
  const named = await fixture(); named.props.tree.blocks[0]!.metadata = { name: 'Hero', lock: { move: true, remove: true } };
  named.open('Rename'); named.input().props.onChange({ currentTarget: { value: '' } }); named.button('Apply changes').props.onClick();
  assert.deepEqual(named.accepted[0]?.blocks[0]?.metadata, { lock: { move: true, remove: true } });
  const hidden = await fixture(); hidden.props.tree.blocks[0]!.metadata = { name: 'Hero', visibility: { mobile: false, tablet: false, desktop: false } };
  hidden.open('Show on all devices'); assert.deepEqual(hidden.accepted[0]?.blocks[0]?.metadata, { name: 'Hero' });
  const unchanged = await fixture(); unchanged.open('Rename'); unchanged.button('Apply changes').props.onClick();
  assert.equal(unchanged.accepted.length, 0);
  assert.equal(unchanged.render().some((node) => node.type === 'Dialog' && node.props.open), false);
});

test('Cancel restores the row trigger and a retained cancelled placement cannot move blocks', async () => {
  const editor = await fixture(); let focused = 0; let prevented = false;
  const trigger = editor.render().find((node) => node.type === 'Button' && node.props['aria-label'] === 'Block options for Container')!;
  trigger.props.ref.current = { isConnected: true, focus: () => focused++ };
  editor.open('Rename');
  const closeFocus = editor.render().find((node) => node.type === 'DialogContent')!.props.onCloseAutoFocus;
  editor.button('Cancel').props.onClick(); closeFocus({ preventDefault: () => { prevented = true; } });
  assert.equal(focused, 1); assert.equal(prevented, true);
  editor.open('Placement'); const retained = editor.button('Move to placement').props.onClick;
  editor.button('Cancel').props.onClick(); retained(); assert.equal(editor.accepted.length, 0);
});

test('renamed labels reach List rows, breadcrumbs, canvas accessibility and recoverable hidden placeholders', async () => {
  for (const component of ['ListView', 'CanvasBreadcrumbs', 'CanvasNode'] as const) {
    const editor = await fixture(component); editor.props.tree.blocks[0]!.metadata = { name: 'Hero', visibility: { mobile: true, tablet: true, desktop: false } };
    const rendered = editor.render();
    if (component === 'CanvasNode') {
      assert.equal(rendered.find((node) => node.props['data-builder-block'] === 'root')?.props['aria-label'], 'Hero');
      assert.equal(rendered.find((node) => node.props['data-builder-block'] === 'root')?.props['data-builder-hidden'], true);
      assert.equal(rendered.some((node) => node.type === 'LiveRenderer'), false);
      assert.ok(rendered.some((node) => text(node.props.children).includes('Hidden on this device')));
      const child = rendered.find((node) => node.props.block?.client_id === 'child');
      assert.equal(child?.props.ancestorHidden, true);
    } else assert.ok(rendered.some((node) => node.type === 'Button' && text(node.props.children) === 'Hero'));
  }
});


test('contextual style paste applies a compatible range once and preserves content/locks with manual fallback', async () => {
  const f = await fixture(); f.open('Paste styles');
  const input = f.render().find(({ type }) => type === 'textarea')!;
  input.props.onChange({ currentTarget: { value: JSON.stringify({ version: 1, kind: 'block-style', style: { align: 'center', padding: 'section' } }) } });
  const apply = f.button('Apply styles'); assert.equal(apply.props.disabled, false); apply.props.onClick(); apply.props.onClick();
  assert.equal(f.accepted.length, 1); assert.deepEqual(f.accepted[0]!.blocks[0]?.metadata.style, { align: 'center', padding: 'section' });
  assert.deepEqual(f.accepted[0]!.blocks[1]?.content, f.props.tree.blocks[1]?.content);
});

test('async style clipboard receipt cannot edit a changed tree, selection or unmounted toolbar', async () => {
  for (const fault of ['tree', 'selection', 'cancel', 'unmount', 'denied'] as const) {
    let resolve!: (value: string) => void; let reject!: (error: Error) => void;
    const pending = new Promise<string>((yes, no) => { resolve = yes; reject = no; });
    const f = await fixture('BlockToolbar', { navigator: { clipboard: { readText: () => pending } } });
    f.open('Paste styles');
    if (fault === 'tree') f.props.tree = structuredClone(f.props.tree);
    if (fault === 'selection') { f.context.selectedIds = ['child']; f.render(); }
    if (fault === 'cancel') f.button('Cancel').props.onClick();
    if (fault === 'unmount') f.unmount();
    if (fault === 'denied') reject(new Error('Denied')); else resolve(JSON.stringify({ version: 1, kind: 'block-style', style: { align: 'end' } }));
    await pending.catch(() => undefined); await Promise.resolve(); await Promise.resolve();
    assert.equal(f.accepted.length, 0, fault);
    const input = f.render().find(({ type }) => type === 'textarea');
    if (fault === 'tree' || fault === 'selection') assert.ok(!input?.props.value, 'Stale native receipt does not replace staged text.');
    if (fault === 'denied') assert.ok(f.render().some((node) => text(node.props.children).includes('Clipboard access failed. Paste')), 'Permission failure retains manual entry.');
  }
});


test('selected rich block writes canonical Markdown through one history group and rejects stale owner/selection', async () => {
  const f = await fixture('CanvasNode');
  f.props.tree.blocks[0]!.block_type = 'core.rich-text'; f.props.tree.blocks[0]!.content = { markdown: 'Before' };
  f.props.definitions.push({ key: 'core.rich-text', label: 'Rich text', supports: ['align', 'spacing', 'responsive', 'style'] });
  const edits: Array<{ next: BlockTree; group: string }> = []; let options: any;
  Object.assign(f.props, { renderRichText: (value: unknown) => { options = value; return { type: 'RichEditor', props: {} }; }, onChange: (next: BlockTree, group: string) => { edits.push({ next, group }); return true; } });
  f.render(); const first = options; first.onChange('**Authored**');
  assert.equal(edits[0]?.next.blocks[0]?.content.markdown, '**Authored**'); assert.match(edits[0]!.group, /^rich:/u);
  f.props.tree = edits[0]!.next; f.render(); options.onChange('*More*'); assert.equal(edits[1]?.group, edits[0]?.group);
  first.onChange('Stale'); assert.equal(edits.length, 2);
  f.props.selectedId = 'child'; f.render(); options.onChange('Deselected'); assert.equal(edits.length, 2);
  f.props.selectedId = 'root'; f.props.disabled = true; f.render(); options.onChange('Frozen'); assert.equal(edits.length, 2);
});

test('contextual host Notes and pattern actions retain canonical row selection and resource transforms stage without mutation', async () => {
  const f = await fixture(); const notes: unknown[] = []; const patterns: unknown[] = [];
  Object.assign(f.props, { onNotes: (ids: unknown) => notes.push(ids), onSavePattern: (ids: unknown) => patterns.push(ids) });
  f.open('Notes'); assert.deepEqual(notes, [['root']]); f.open('Save as pattern'); assert.deepEqual(patterns, [['root']]);
  f.props.disabled = true; f.open('Notes'); assert.equal(notes.length, 1);
});
