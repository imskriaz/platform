import assert from 'node:assert/strict';
import test from 'node:test';
import { compileBlocks, registerCoreBlocks } from './registry.ts';
import { normalizeBlockContentForType } from './validation.ts';

const form = compileBlocks(registerCoreBlocks).get('core.form')!;
test('the registered form inspector and validator share an opaque reference', () => {
  assert.equal(form.editor_schema?.groups[0]?.fields[0]?.key, 'form_id');
  assert.deepEqual(normalizeBlockContentForType({ form_id: '9223372036854775807', note: 'kept' }, form), { form_id: '9223372036854775807', note: 'kept' });
  assert.deepEqual(normalizeBlockContentForType({}, form), {});
  assert.deepEqual(normalizeBlockContentForType({ form_id: '' }, form), {});
});
test('form references reject malformed or out-of-range identifiers before a write', () => {
  for (const form_id of [null, 1, true, [], {}, '0', '-1', '01', '1.0', '1e2', ' 1', '9223372036854775808', '11111111111111111111']) {
    assert.throws(() => normalizeBlockContentForType({ form_id }, form), /form reference is invalid/u);
  }
});
