/* eslint-disable @typescript-eslint/no-explicit-any -- The VM harness executes the component's emitted JSX and callbacks. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { conditionOperators, createFieldDefinition, normalizedInteger, normalizedDecimal } from '@platform/field';

type Node = { type: string | ((props: any) => unknown); props: Record<string, any> };
const text = (value: any): string => typeof value === 'string' ? value : Array.isArray(value) ? value.map(text).join('') : value?.props ? text(value.props.children) : '';
const nodes = (value: any): Node[] => Array.isArray(value) ? value.flatMap(nodes) : value?.props ? typeof value.type === 'function' ? nodes(value.type(value.props)) : [value, ...nodes(value.props.children)] : [];
async function fixture() {
  const source = await readFile(new URL('./BlockConditionControls.tsx', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const refs: any[] = []; let refAt = 0; const cleanup: (() => void)[] = [];
  const query: any = { data: { groups: [] }, isLoading: false };
  const fields = [createFieldDefinition({ key: 'score', label: 'Score', field_type: 'number', value_kind: 'integer' })];
  const jsx = (type: unknown, props: unknown) => ({ type, props });
  const modules: Record<string, unknown> = {
    react: { useMemo: (fn: () => unknown) => fn(), useState: (initial: unknown) => [initial, () => {}], useRef: (initial: unknown) => refs[refAt++] ??= { current: initial }, useEffect: (fn: () => (() => void) | undefined) => { const next = fn(); if (next) cleanup.push(next); } },
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    '@platform/api-client': { useSitePostFields: () => query }, '@platform/field': { conditionOperators, normalizedInteger, normalizedDecimal, flattenFields: () => fields },
    '@platform/ui': { Button: 'button', Input: 'input', NativeSelect: 'select' }, './adminLocalization': { useAdminTranslations: () => (message: string) => message },
  };
  const loaded = { exports: {} as any };
  vm.runInNewContext(`(function(require,module,exports){${code}})`)((name: string) => modules[name] ?? assert.fail(name), loaded, loaded.exports);
  const changes: any[] = [];
  const props: any = { definition: { supports: ['conditions'] }, block: { client_id: 'a', content: {} }, onChange: (next: unknown) => changes.push(JSON.parse(JSON.stringify(next))) };
  const render = () => { refAt = 0; return nodes(loaded.exports.BlockConditionControls(props)); };
  return { props, query, changes, render, cleanup };
}

test('condition controls create a working hide rule and retain bounded serializable groups through operator changes', async () => {
  const f = await fixture();
  f.render().find(node => node.type === 'button' && text(node) === 'Add condition group')!.props.onClick();
  const next = f.changes.at(-1); assert.equal(next.content.conditions[0].visible, false);
  f.props.block = next;
  const comparison = () => f.render().find(node => node.type === 'label' && text(node).startsWith('Comparison'))!.props.children[1];
  comparison().props.onChange({ target: { value: 'is_empty' } });
  assert.deepEqual(Object.keys(f.changes.at(-1).content.conditions[0].rules[0]).sort(), ['field_key', 'operator']);
  f.props.block = f.changes.at(-1);
  comparison().props.onChange({ target: { value: 'in' } });
  assert.deepEqual(f.changes.at(-1).content.conditions[0].rules[0].value, ['0']);
  f.props.block = f.changes.at(-1);
  f.render().find(node => node.type === 'button' && text(node) === 'Remove')!.props.onClick();
  assert.deepEqual(f.changes.at(-1).content.conditions, [], 'Removing the final rule removes its empty group.');
});

test('stale, disabled, unmounted and unsupported condition callbacks preserve the current draft', async () => {
  const f = await fixture(); const add = f.render().find(node => node.type === 'button' && text(node) === 'Add condition group')!;
  f.props.block = { client_id: 'b', content: {} }; f.render(); add.props.onClick(); assert.equal(f.changes.length, 0);
  const disabledAdd = f.render().find(node => node.type === 'button' && text(node) === 'Add condition group')!;
  f.props.disabled = true; f.render(); disabledAdd.props.onClick(); assert.equal(f.changes.length, 0);
  f.props.disabled = false;
  const unmountedAdd = f.render().find(node => node.type === 'button' && text(node) === 'Add condition group')!;
  f.cleanup.forEach(cleanup => cleanup()); unmountedAdd.props.onClick(); assert.equal(f.changes.length, 0);
  f.props.definition = { supports: [] }; assert.deepEqual(f.render(), []);
});

async function numericFixture(kind: 'integer' | 'decimal' | 'boolean' | 'text', multiple = false, value: unknown = multiple ? ['0'] : '0') {
  const source = await readFile(new URL('./BlockConditionControls.tsx', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const slots: any[] = []; let cursor = 0; const cleanups: (() => void)[] = [];
  const validity: boolean[] = []; const changes: unknown[] = [];
  const props: any = { kind, multiple, value, disabled: false, onValidityChange: (valid: boolean) => validity.push(valid), onChange: (next: unknown) => { const admitted = JSON.parse(JSON.stringify(next)); changes.push(admitted); props.value = admitted; } };
  const react = {
    useState(initial: unknown) { const index = cursor++; slots[index] ??= { value: initial }; return [slots[index].value, (value: unknown) => { slots[index].value = value; }]; },
    useRef(initial: unknown) { const index = cursor++; return slots[index] ??= { current: initial }; },
    useEffect(effect: () => (() => void) | undefined, deps: unknown[]) { const index = cursor++; const previous = slots[index]; if (!previous || !deps.every((dep, at) => Object.is(dep, previous[at]))) { slots[index] = deps; const cleanup = effect(); if (cleanup) cleanups.push(cleanup); } },
  };
  const jsx = (type: unknown, props: unknown) => ({ type, props });
  const modules: Record<string, unknown> = { react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' }, '@platform/api-client': {}, '@platform/field': { normalizedInteger, normalizedDecimal }, '@platform/ui': { Input: 'input' }, './adminLocalization': { useAdminTranslations: () => (message: string) => message } };
  const loaded = { exports: {} as any };
  vm.runInNewContext(`(function(require,module,exports){${code}\nmodule.exports.ConditionDraftInput = ConditionDraftInput;})`)((name: string) => modules[name] ?? assert.fail(name), loaded, loaded.exports);
  const render = () => { cursor = 0; return nodes(loaded.exports.ConditionDraftInput(props)); };
  const input = () => render().find(node => node.type === 'input')!;
  const type = (value: string) => { input().props.onChange({ target: { value } }); return input(); };
  return { props, input, type, changes, validity, cleanup: () => cleanups.forEach(fn => fn()) };
}

test('numeric condition input preserves BIGINT and decimal precision while retaining incomplete text outside the canonical group', async () => {
  const integer = await numericFixture('integer');
  integer.type('9223372036854775807'); assert.equal(integer.props.value, '9223372036854775807');
  integer.type('-9223372036854775808'); assert.equal(integer.props.value, '-9223372036854775808');
  const admitted = integer.changes.length;
  assert.equal(integer.type('-').props.value, '-'); assert.equal(integer.validity.at(-1), false);
  assert.equal(integer.type('9223372036854775808').props['aria-invalid'], true); assert.equal(integer.changes.length, admitted);
  integer.type('00042'); assert.equal(integer.props.value, '42'); assert.equal(integer.input().props.value, '00042'); assert.equal(integer.validity.at(-1), true);
  const decimal = await numericFixture('decimal');
  decimal.type('12345678901234567890123456.123456789012'); assert.equal(decimal.props.value, '12345678901234567890123456.123456789012');
  decimal.type('0.'); assert.equal(decimal.input().props.value, '0.'); assert.equal(decimal.validity.at(-1), false);
  decimal.type('0.123456789012'); assert.equal(decimal.props.value, '0.123456789012');
  const count = decimal.changes.length;
  for (const invalid of ['1e3', '0.1234567890123', '123456789012345678901234567890123456789', 'NaN', 'Infinity', '']) decimal.type(invalid);
  assert.equal(decimal.changes.length, count); assert.equal(decimal.validity.at(-1), false);
  decimal.type('-0.00'); assert.equal(decimal.props.value, '0'); assert.equal(decimal.validity.at(-1), true);
  integer.cleanup(); decimal.cleanup();
});

test('numeric membership is bounded and exact; malformed, stale, disabled and unmounted callbacks cannot replace conditions', async () => {
  const f = await numericFixture('integer', true);
  f.type('9223372036854775807, -9223372036854775808'); assert.deepEqual(f.props.value, ['9223372036854775807', '-9223372036854775808']);
  const admitted = f.changes.length;
  for (const invalid of ['1,', '1,,2', '1, nope', '9223372036854775808', Array(101).fill('1').join(','), '1'.repeat(4201)]) f.type(invalid);
  assert.equal(f.changes.length, admitted); assert.equal(f.validity.at(-1), false);
  f.type(''); assert.deepEqual(f.props.value, []); assert.equal(f.validity.at(-1), true);
  const old = f.input(); f.props.value = ['100']; f.input(); old.props.onChange({ target: { value: '200' } }); assert.deepEqual(f.props.value, ['100']);
  const disabled = f.input(); f.props.disabled = true; f.input(); disabled.props.onChange({ target: { value: '200' } }); assert.deepEqual(f.props.value, ['100']);
  f.props.disabled = false; const unmounted = f.input(); f.cleanup(); unmounted.props.onChange({ target: { value: '200' } }); assert.deepEqual(f.props.value, ['100']);
  const corrupt = await numericFixture('integer', false, Number.MAX_SAFE_INTEGER + 1); assert.equal(corrupt.input().props['aria-invalid'], true); assert.equal(corrupt.validity.at(-1), false); corrupt.cleanup();
  for (const multiple of [false, true]) {
    const unsafeDecimal = await numericFixture('decimal', multiple, multiple ? [Number.MAX_SAFE_INTEGER + 1] : Number.MAX_SAFE_INTEGER + 1);
    assert.equal(unsafeDecimal.input().props['aria-invalid'], true); assert.equal(unsafeDecimal.validity.at(-1), false);
    unsafeDecimal.type('9007199254740992'); assert.deepEqual(unsafeDecimal.props.value, multiple ? ['9007199254740992'] : '9007199254740992'); assert.equal(unsafeDecimal.validity.at(-1), true); unsafeDecimal.cleanup();
  }
  const malformed = await numericFixture('integer', true, ['1', null]); assert.equal(malformed.input().props['aria-invalid'], true); assert.equal(malformed.validity.at(-1), false); malformed.cleanup();
  const decimal = await numericFixture('decimal', true); decimal.type('0.123456789012, 12345678901234567890123456.123456789012');
  assert.deepEqual(decimal.props.value, ['0.123456789012', '12345678901234567890123456.123456789012']);
  const maximum = Array(100).fill('-12345678901234567890123456.123456789012'); decimal.type(maximum.join(', '));
  assert.deepEqual(decimal.props.value, maximum); assert.equal(decimal.validity.at(-1), true); decimal.cleanup();
});

test('text and boolean membership preserve delimiters and partial words while only publishing complete bounded values', async () => {
  for (const [kind, initial, first, partial, complete, expected] of [
    ['text', ['first'], 'first', 'first,', 'first, second', ['first', 'second']],
    ['boolean', [false], 'false', 'false, t', 'false, true', [false, true]],
  ] as const) {
    const f = await numericFixture(kind, true, initial);
    const count = f.changes.length;
    assert.equal(f.type(`${first},`).props.value, `${first},`); assert.equal(f.validity.at(-1), false);
    assert.equal(f.type(partial).props.value, partial); assert.equal(f.validity.at(-1), false);
    assert.equal(f.changes.length, count); assert.deepEqual(f.props.value, initial);
    assert.equal(f.type(complete).props.value, complete); assert.deepEqual(f.props.value, expected); assert.equal(f.validity.at(-1), true);
    const accepted = f.changes.length;
    for (const invalid of [`${first},,${first}`, `,${first}`, Array(101).fill(first).join(','), 'x'.repeat(4001)]) f.type(invalid);
    assert.equal(f.changes.length, accepted); assert.equal(f.validity.at(-1), false);
    f.type(''); assert.deepEqual(f.props.value, []); assert.equal(f.validity.at(-1), true);
    f.cleanup();
  }
  const boolean = await numericFixture('boolean', true, []);
  for (const prefix of ['t', 'tr', 'tru']) { assert.equal(boolean.type(prefix).props.value, prefix); assert.equal(boolean.validity.at(-1), false); }
  assert.equal(boolean.changes.length, 0); boolean.type('true'); assert.deepEqual(boolean.props.value, [true]);
  boolean.type('f'); assert.deepEqual(boolean.props.value, [true]); boolean.type('false'); assert.deepEqual(boolean.props.value, [false]); boolean.cleanup();
});

test('membership drafts reset for external values and kinds, and reject stale, disabled and unmounted callbacks', async () => {
  for (const kind of ['text', 'boolean'] as const) {
    const initial = kind === 'text' ? ['first'] : [false];
    const external = kind === 'text' ? ['second'] : [true];
    const f = await numericFixture(kind, true, initial);
    f.type(`${initial[0]},`); const stale = f.input();
    f.props.value = external; assert.equal(f.input().props.value, String(external[0])); assert.equal(f.validity.at(-1), true);
    stale.props.onChange({ target: { value: kind === 'text' ? 'stale' : 'false' } }); assert.deepEqual(f.props.value, external);
    const disabled = f.input(); f.props.disabled = true; f.input(); disabled.props.onChange({ target: { value: '' } }); assert.deepEqual(f.props.value, external);
    f.props.disabled = false; const unmounted = f.input(); f.cleanup(); unmounted.props.onChange({ target: { value: '' } }); assert.deepEqual(f.props.value, external);
  }
  const f = await numericFixture('text', true, ['true']);
  f.type('true,'); f.props.kind = 'boolean'; f.props.value = [true]; assert.equal(f.input().props.value, 'true'); assert.equal(f.validity.at(-1), true);
  f.props.value = ['true']; assert.equal(f.input().props['aria-invalid'], true); assert.equal(f.validity.at(-1), false); f.cleanup();
  for (const [kind, value] of [['text', ['first', null]], ['boolean', ['false']], ['text', 'first']] as const) {
    const corrupt = await numericFixture(kind, true, value); assert.equal(corrupt.input().props['aria-invalid'], true); assert.equal(corrupt.validity.at(-1), false); corrupt.cleanup();
  }
});

async function structuralFixture(groups: number, rules: number, kind: 'integer' | 'boolean' | 'text' = 'integer') {
  const code = ts.transpileModule(await readFile(new URL('./BlockConditionControls.tsx', import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  type Frame = { slots: any[]; cursor: number };
  const frames = new Map<string, Frame>(); let frame: Frame; let visited = new Set<string>(); let effects: (() => void)[] = [];
  const validity: boolean[] = [];
  const props: any = { definition: { supports: ['conditions'] }, block: { client_id: 'a', content: { conditions: Array.from({ length: groups }, () => ({ match: 'all', visible: false, rules: Array.from({ length: rules }, () => ({ field_key: 'score', operator: kind === 'integer' ? 'equals' : 'in', value: kind === 'integer' ? '0' : kind === 'boolean' ? [false] : ['first'] })) })) } }, onChange: (next: unknown) => { props.block = JSON.parse(JSON.stringify(next)); }, onValidityChange: (valid: boolean) => validity.push(valid) };
  const same = (left: unknown[] | undefined, right: unknown[]) => Boolean(left && left.length === right.length && left.every((value, index) => Object.is(value, right[index])));
  const react = {
    useState(initial: unknown) { const at = frame.cursor++; const own = frame; own.slots[at] ??= { value: typeof initial === 'function' ? initial() : initial }; return [own.slots[at].value, (next: unknown) => { own.slots[at].value = typeof next === 'function' ? next(own.slots[at].value) : next; }]; },
    useRef(initial: unknown) { const at = frame.cursor++; return (frame.slots[at] ??= { value: { current: initial } }).value; },
    useMemo(calculate: () => unknown, deps: unknown[]) { const at = frame.cursor++; const slot = frame.slots[at] ??= {}; if (!same(slot.deps, deps)) { slot.value = calculate(); slot.deps = deps; } return slot.value; },
    useEffect(effect: () => (() => void) | undefined, deps: unknown[]) { const at = frame.cursor++; const slot = frame.slots[at] ??= {}; if (!same(slot.deps, deps)) { slot.deps = deps; effects.push(() => { slot.cleanup?.(); slot.cleanup = effect(); }); } },
  };
  const jsx = (type: unknown, props: unknown, key?: string) => ({ type, props, key });
  const fields = [createFieldDefinition({ key: 'score', label: 'Score', field_type: kind === 'integer' ? 'number' : kind === 'boolean' ? 'toggle' : 'text', value_kind: kind })];
  const modules: Record<string, unknown> = { react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' }, '@platform/api-client': { useSitePostFields: () => ({ data: { groups: [] }, isLoading: false }) }, '@platform/field': { conditionOperators, normalizedInteger, normalizedDecimal, flattenFields: () => fields }, '@platform/ui': { Button: 'button', Input: 'input', NativeSelect: 'select' }, './adminLocalization': { useAdminTranslations: () => (message: string) => message } };
  const loaded = { exports: {} as any };
  vm.runInNewContext(`(function(require,module,exports){${code}})`)((name: string) => modules[name] ?? assert.fail(name), loaded, loaded.exports);
  function descend(value: any, path: string): Node[] {
    if (Array.isArray(value)) return value.flatMap((child, index) => descend(child, `${path}/${child?.key ?? index}`));
    if (!value?.props) return [];
    const ownPath = `${path}/${typeof value.type === 'function' ? value.type.name : value.type}`;
    if (typeof value.type === 'function') {
      visited.add(ownPath); frame = frames.get(ownPath) ?? { slots: [], cursor: 0 }; frames.set(ownPath, frame); frame.cursor = 0;
      const output = value.type(value.props); return descend(output, ownPath);
    }
    return [value, ...descend(value.props.children, ownPath)];
  }
  const render = () => {
    visited = new Set(); effects = [];
    const result = descend(jsx(loaded.exports.BlockConditionControls, props), 'root');
    for (const [path, removed] of frames) if (!visited.has(path)) { removed.slots.forEach(slot => slot.cleanup?.()); frames.delete(path); }
    const pending = effects; effects = []; pending.forEach(effect => effect()); return result;
  };
  const inputs = () => render().filter(node => node.type === 'input' && node.props.type === 'text');
  const type = (index: number, value: string) => { inputs()[index]!.props.onChange({ target: { value } }); render(); };
  const remove = (label: string) => { render().find(node => node.type === 'button' && text(node) === label)!.props.onClick(); render(); };
  return { props, inputs, type, remove, validity, render };
}

test('removing preceding identical groups or rules preserves the remaining invalid draft and publication gate through cloned canonical updates', async () => {
  for (const [groups, rules, action] of [[2, 1, 'Remove group'], [1, 2, 'Remove']] as const) {
    const f = await structuralFixture(groups, rules);
    f.type(1, '-'); assert.equal(f.validity.at(-1), false);
    const removed = f.inputs()[0]!;
    f.remove(action);
    assert.equal(f.inputs().length, 1); assert.equal(f.inputs()[0]!.props.value, '-'); assert.equal(f.validity.at(-1), false);
    removed.props.onChange({ target: { value: '9' } }); f.render(); assert.equal(f.inputs()[0]!.props.value, '-');
    f.type(0, '9223372036854775807'); assert.equal(f.validity.at(-1), true); assert.equal(f.props.block.content.conditions[0].rules[0].value, '9223372036854775807');
  }
});

test('removing an earlier invalid group clears only its validity token; unchanged clones retain drafts while changed content resets them', async () => {
  const f = await structuralFixture(2, 1);
  f.type(0, '-'); f.type(1, '-'); assert.equal(f.validity.at(-1), false);
  f.remove('Remove group'); assert.equal(f.inputs()[0]!.props.value, '-'); assert.equal(f.validity.at(-1), false);
  const unchangedConditionsClone = JSON.parse(JSON.stringify(f.props.block));
  f.props.block = { ...unchangedConditionsClone, content: { ...unchangedConditionsClone.content, metadata: { note: 'unrelated inspector edit' } } }; f.render();
  assert.equal(f.inputs()[0]!.props.value, '-'); assert.equal(f.validity.at(-1), false);
  f.props.block = { ...f.props.block, content: { ...f.props.block.content, conditions: [{ ...f.props.block.content.conditions[0], rules: [{ ...f.props.block.content.conditions[0].rules[0], value: '1' }] }] } };
  f.render();
  assert.equal(f.inputs()[0]!.props.value, '1'); assert.equal(f.validity.at(-1), true);
});

test('membership partial drafts block saving across cloned changes and removing adjacent rules clears only their own validity', async () => {
  for (const kind of ['text', 'boolean'] as const) {
    const f = await structuralFixture(1, 2, kind);
    const base = kind === 'boolean' ? 'false' : 'first';
    f.type(0, `${base},`); f.type(1, `${base},`); assert.equal(f.validity.at(-1), false);
    assert.deepEqual(f.props.block.content.conditions[0].rules[1].value, kind === 'boolean' ? [false] : ['first']);
    f.remove('Remove'); assert.equal(f.inputs()[0]!.props.value, `${base},`); assert.equal(f.validity.at(-1), false);
    f.props.block = JSON.parse(JSON.stringify(f.props.block)); f.render(); assert.equal(f.inputs()[0]!.props.value, `${base},`);
    f.type(0, kind === 'boolean' ? 'false, true' : 'first, second'); assert.equal(f.validity.at(-1), true);
    assert.deepEqual(f.props.block.content.conditions[0].rules[0].value, kind === 'boolean' ? [false, true] : ['first', 'second']);
    f.type(0, `${base},`); f.remove('Remove group'); assert.equal(f.inputs().length, 0); assert.equal(f.validity.at(-1), true);
  }
});
