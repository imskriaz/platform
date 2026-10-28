import assert from 'node:assert/strict';
import test from 'node:test';
import { createFieldDefinition, fieldMaskInputMode, fieldMaskSupported, normalizeFieldMaskValue } from './index.ts';

test('fixed masks normalize pasted raw values and formatted values without executing patterns', () => {
  assert.equal(normalizeFieldMaskValue('(999) 999-9999', '1234567890'), '(123) 456-7890');
  assert.equal(normalizeFieldMaskValue('(999) 999-9999', '(123) 456-7890'), '(123) 456-7890');
  assert.equal(normalizeFieldMaskValue('AA-***', 'AB12c'), 'AB-12c');
  assert.equal(normalizeFieldMaskValue('99-99', '12', false), '12');
  assert.equal(normalizeFieldMaskValue('99-99', '123', false), '12-3');
  assert.equal(normalizeFieldMaskValue('\\A99', 'A12'), 'A12');
  for (const value of ['x234', '12345', '12']) assert.throws(() => normalizeFieldMaskValue('99-99', value));
  for (const mask of ['[a-z]+', 'none', '9'.repeat(161), '99\\']) assert.equal(fieldMaskSupported(createFieldDefinition({ key: 'code', label: 'Code', input: { mask } })), false);
  assert.equal(fieldMaskInputMode('99-99'), 'numeric'); assert.equal(fieldMaskInputMode('AA-99'), 'text');
});

test('named masks validate exact currency precision, percentage bounds and clock time', () => {
  assert.equal(normalizeFieldMaskValue('currency', '00012.20'), '12.2');
  assert.equal(normalizeFieldMaskValue('percentage', '100.000'), '100');
  assert.equal(normalizeFieldMaskValue('time', '23:59'), '23:59');
  for (const value of ['24:00', '12:60', '9:00']) assert.throws(() => normalizeFieldMaskValue('time', value));
  assert.throws(() => normalizeFieldMaskValue('currency', '12.345'));
  for (const value of ['-0.1', '100.000000000001', '1e2']) assert.throws(() => normalizeFieldMaskValue('percentage', value));
  assert.equal(fieldMaskSupported(createFieldDefinition({ key: 'amount', label: 'Amount', field_type: 'number', input: { mask: 'currency' } })), true);
  assert.equal(fieldMaskSupported(createFieldDefinition({ key: 'amount', label: 'Amount', input: { mask: 'currency' } })), false);
});
