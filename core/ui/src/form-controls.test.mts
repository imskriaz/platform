import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { compareNumericValues, fieldSubmissionLimits } from '@platform/field';

test('runtime options ignore disabled and inactive retained entries', async () => {
  const source = await readFile(new URL('./form-controls.tsx', import.meta.url), 'utf8');
  const file = ts.createSourceFile('controls.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const helper = file.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === 'fieldOptions');
  assert.ok(helper);
  const code = ts.transpileModule(helper.getText(file).replace('export ', ''), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const options = new Function(`${code}; return fieldOptions;`)();
  const entries = [{ value: 'one', label: 'One' }];
  assert.deepEqual(options({ options: { type: 'entries', entries } }), entries);
  assert.deepEqual(options({ options: { type: 'entries', enabled: false, entries } }), []);
  assert.deepEqual(options({ options: { type: 'delegate', entries } }), []);
});

test('shared numeric controls preserve precise answers while retaining lossless number and empty behavior', async () => {
  const source = await readFile(new URL('./form-controls.tsx', import.meta.url), 'utf8');
  const code = ts.transpileModule(`${source}\nexport { readInputValue };`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const loaded = { exports: {} as { readInputValue: (input: { value: string; valueAsNumber: number }, field: { field_type: string; value_kind?: string }) => unknown } };
  const dependencies: Record<string, unknown> = { react: {}, 'react/jsx-runtime': {}, '@platform/field': { compareNumericValues, fieldSubmissionLimits }, './field-translation': {} };
  vm.runInNewContext(`(function(require,module,exports){${code}\n})`)((name: string) => dependencies[name] ?? assert.fail(name), loaded, loaded.exports);
  for (const value of ['9007199254740993', '-9223372036854775808', '1000000000000.000000000001', `${'9'.repeat(26)}.${'9'.repeat(12)}`]) {
    assert.equal(loaded.exports.readInputValue({ value, valueAsNumber: Number(value) }, { field_type: 'number' }), value);
  }
  assert.equal(loaded.exports.readInputValue({ value: '9007199254740992', valueAsNumber: 9007199254740992 }, { field_type: 'number', value_kind: 'integer' }), '9007199254740992');
  assert.equal(loaded.exports.readInputValue({ value: '10', valueAsNumber: 10 }, { field_type: 'number', value_kind: 'integer' }), 10);
  assert.equal(loaded.exports.readInputValue({ value: '10.5', valueAsNumber: 10.5 }, { field_type: 'number' }), 10.5);
  assert.equal(loaded.exports.readInputValue({ value: '', valueAsNumber: NaN }, { field_type: 'number' }), null);
  assert.equal(loaded.exports.readInputValue({ value: '1e400', valueAsNumber: Infinity }, { field_type: 'number' }), '1e400');
  assert.equal(loaded.exports.readInputValue({ value: '010', valueAsNumber: 10 }, { field_type: 'text' }), '010');
});
