import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';
import * as style from '@platform/extensions/block-style';

type Node = { type: unknown; props: Record<string, any> };
const nodes = (value: any): Node[] => Array.isArray(value) ? value.flatMap(nodes) : value?.props ? [value, ...nodes(value.props.children)] : [];
const text = (value: any): string => typeof value === 'string' ? value : Array.isArray(value) ? value.map(text).join('') : value?.props ? text(value.props.children) : '';
async function fixture(supports = ['align', 'spacing', 'responsive', 'style']) {
  const source = await readFile(new URL('./block-inspector.tsx', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const state: any[] = []; const refs: any[] = []; let at = 0; let refAt = 0;
  const react = { useState(initial: unknown) { const index = at++; if (!(index in state)) state[index] = initial; return [state[index], (value: unknown) => { state[index] = value; }]; }, useRef(initial: unknown) { return refs[refAt++] ??= { current: initial }; } };
  const jsx = (type: unknown, props: Record<string, unknown>) => ({ type, props });
  const modules: Record<string, unknown> = { react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' }, '@platform/extensions/block-style': style, './primitives.tsx': { NativeSelect: 'select', Button: 'button' }, './schema-form.tsx': {}, './block-editor.ts': {}, './field-translation.tsx': { useFieldTranslation: () => (message: string) => message } };
  const loaded = { exports: {} as any }; vm.runInNewContext(`(function(require,module,exports){${code}})`, { structuredClone })((name: string) => modules[name] ?? assert.fail(`Unexpected module ${name}`), loaded, loaded.exports);
  const changes: unknown[] = []; const props: any = { definition: { key: 'core.text', supports }, block: { metadata: {} }, onChange: (value: unknown) => changes.push(value) };
  const render = () => { at = 0; refAt = 0; return nodes(loaded.exports.BlockPresentationControls(props)); };
  const select = (label: string) => render().find((node) => node.type === 'label' && text(node.props.children[0]) === label)!.props.children[1];
  return { props, changes, render, select };
}
test('presentation inspector edits supported semantic base/device choices and clears inherited override', async () => {
  const f = await fixture(); f.select('Alignment').props.onChange({ currentTarget: { value: 'center' } }); assert.deepEqual(f.changes.at(-1), { align: 'center' });
  f.select('Device').props.onChange({ currentTarget: { value: 'mobile' } }); f.select('Padding').props.onChange({ currentTarget: { value: 'none' } }); assert.deepEqual(f.changes.at(-1), { responsive: { mobile: { padding: 'none' } } });
  f.props.block = { metadata: { style: { responsive: { mobile: { padding: 'none' } } } } }; f.select('Padding').props.onChange({ currentTarget: { value: '' } }); assert.equal(f.changes.at(-1), null);
});
test('unsupported, disabled and stale presentation callbacks cannot create hidden edits', async () => {
  const f = await fixture(['align']); assert.equal(f.render().filter(({ type }) => type === 'select').length, 1);
  const old = f.select('Alignment'); f.props.disabled = true; f.render(); old.props.onChange({ currentTarget: { value: 'end' } }); assert.deepEqual(f.changes, []);
  f.props.disabled = false; f.props.block = { metadata: { style: { align: 'start' } } }; f.render(); old.props.onChange({ currentTarget: { value: 'end' } }); assert.deepEqual(f.changes, []);
});
