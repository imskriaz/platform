/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';
import { validateSafeMarkdownSource } from '@platform/ui/safe-markdown';
import { BLOCK_TREE_LIMITS } from '@platform/extensions';
import { validateBlockContent } from '@platform/api-client/block-tree';

type Node = { type: unknown; props: Record<string, any> };
const nodes = (value: any): Node[] => Array.isArray(value) ? value.flatMap(nodes) : value?.props ? [value, ...nodes(value.props.children)] : [];
async function fixture() {
  const source = await readFile(new URL('./RichContentEditorClient.tsx', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const state: any[] = []; const refs: any[] = []; let stateAt = 0; let refAt = 0; let effects: Array<() => unknown> = [];
  const react = { useState(initial: unknown) { const index = stateAt++; if (!(index in state)) state[index] = initial; return [state[index], (value: unknown) => { state[index] = typeof value === 'function' ? value(state[index]) : value; }]; }, useRef(initial: unknown) { return refs[refAt++] ??= { current: initial }; }, useEffect(fn: () => unknown) { effects.push(fn); } };
  const components = new Proxy({}, { get: (_target, key) => String(key).endsWith('Plugin') ? (config: unknown) => ({ key, config }) : key });
  const jsx = (type: unknown, props: Record<string, unknown>) => ({ type, props });
  const modules: Record<string, unknown> = { react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' }, '@mdxeditor/editor': components, '@mdxeditor/editor/style.css': {}, 'lucide-react': { ImageIcon: 'ImageIcon' }, './AssetPickerDialog': { AssetPickerDialog: 'AssetPickerDialog' }, './adminLocalization': { useAdminTranslations: () => (message: string) => message }, '@platform/extensions': { BLOCK_TREE_LIMITS }, '@platform/ui/safe-markdown': { validateSafeMarkdownSource }, '@platform/api-client/block-tree': { validateBlockContent: (value: unknown) => validateBlockContent(JSON.parse(JSON.stringify(value))) } };
  const loaded = { exports: {} as any }; vm.runInNewContext(`(function(require,module,exports){${code}})`, { TextEncoder })( (name: string) => modules[name] ?? assert.fail(`Unexpected module ${name}`), loaded, loaded.exports );
  const changes: string[] = []; const validity: boolean[] = []; const history: string[] = [];
  const props: any = { value: 'Before', embedded: true, ownerKey: '12:block', onChange: (value: string) => changes.push(value), onValidityChange: (valid: boolean) => validity.push(valid), onUndoRedo: (direction: string) => history.push(direction) };
  const render = () => { stateAt = 0; refAt = 0; effects = []; const tree = nodes(loaded.exports.RichContentEditorClient(props)); for (const effect of effects) effect(); return tree; };
  return { props, changes, validity, history, render, editor: () => render().find(({ type }) => type === 'MDXEditor')! };
}
test('embedded rich editor writes canonical authored Markdown and routes undo to host history', async () => {
  const f = await fixture(); const editor = f.editor();
  editor.props.onChange('Normalized', true); assert.deepEqual(f.changes, []);
  editor.props.onChange('**Authored**', false); assert.deepEqual(f.changes, ['**Authored**']);
  const surface = f.render().find(({ props }) => props.onKeyDownCapture)!; let prevented = 0;
  surface.props.onKeyDownCapture({ ctrlKey: true, key: 'z', preventDefault() { prevented++; }, stopPropagation() {} });
  surface.props.onKeyDownCapture({ metaKey: true, key: 'z', shiftKey: true, preventDefault() { prevented++; }, stopPropagation() {} });
  assert.deepEqual(f.history, ['undo', 'redo']); assert.equal(prevented, 2);
  const toolbar = editor.props.plugins.find((plugin: any) => plugin.key === 'toolbarPlugin');
  const wrapper = toolbar.config.toolbarContents();
  const conditional = nodes(wrapper).find(({ type }) => type === 'ConditionalContents')!;
  assert.equal(nodes(conditional.props.options.at(-1).fallback()).some(({ type }) => type === 'UndoRedo'), false);
});
test('disabled, foreign-owner and overbound callbacks preserve canonical draft and parse errors invalidate publication', async () => {
  const f = await fixture(); const old = f.editor();
  f.props.disabled = true; assert.equal(f.editor().props.readOnly, true); old.props.onChange('Late', false); assert.deepEqual(f.changes, []);
  f.props.disabled = false; f.props.ownerKey = '99:other'; f.render(); old.props.onChange('Foreign', false); assert.deepEqual(f.changes, []);
  const current = f.editor(); current.props.onChange('界'.repeat(34_000), false); assert.deepEqual(f.changes, []); assert.equal(f.validity.at(-1), false);
  current.props.onChange('"'.repeat(60_000), false); assert.deepEqual(f.changes, []); assert.equal(f.validity.at(-1), false);
  current.props.onError(); f.render(); assert.equal(f.validity.at(-1), false);
  f.editor().props.onChange('Valid', false); f.render(); assert.equal(f.validity.at(-1), true); assert.deepEqual(f.changes, ['Valid']);
});

test('standalone and block rich editors retain their owning length limits', async () => {
  const f = await fixture();
  assert.equal(f.editor().props.plugins.find((plugin: any) => plugin.key === 'maxLengthPlugin').config, BLOCK_TREE_LIMITS.contentBytes);
  f.props.embedded = false;
  assert.equal(f.editor().props.plugins.find((plugin: any) => plugin.key === 'maxLengthPlugin').config, 32768);
  f.editor().props.onChange('x'.repeat(32769), false); assert.equal(f.validity.at(-1), false); assert.deepEqual(f.changes, []);
});
