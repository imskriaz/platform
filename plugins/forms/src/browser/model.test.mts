import { fieldValueAnswers } from '@platform/ui/form-occurrences';
import assert from 'node:assert/strict';
import test from 'node:test';
import { formStatusLabel, prepareFormResponse } from './model.ts';
import { createFieldDefinition as field, createFieldGroupDefinition as group } from '@platform/field';

test('serializes only answered field values', () => {
  assert.deepEqual(fieldValueAnswers({ name: 'Sam', hidden: undefined, attending: false }), [
    { field_key: 'name', occurrence_path: [], value: 'Sam' },
    { field_key: 'attending', occurrence_path: [], value: false },
  ]);
  assert.equal(formStatusLabel('published'), 'Published');
});

test('normalizes respondent values through Core and omits hidden, removed and read-only answers', () => {
  const schema = { context_key: 'form', schema_key: 'test', revision: '1', groups: [group({ key: 'page', label: 'Page', fields: [
    field({ key: 'amount', label: 'Amount', field_type: 'number', value_kind: 'integer' }),
    field({ key: 'private', label: 'Private', input: { redact: true } }),
    field({ key: 'removed', label: 'Removed', input: { remove_field: true } }),
    field({ key: 'fixed', label: 'Fixed', input: { read_only: true } }),
  ] })] };
  const prepared = prepareFormResponse(schema, { amount: '005', private: 'secret', removed: 'old', fixed: 'fixed' });
  assert.deepEqual(prepared.answers, [{ field_key: 'amount', occurrence_path: [], value: '5' }]);
  assert.deepEqual({ ...prepared.values }, { amount: 5 });
  assert.equal(prepareFormResponse(schema, { amount: '9007199254740993' }).values.amount, '9007199254740993');
  assert.equal(prepareFormResponse(schema, { amount: '1000000000000' }).values.amount, 1000000000000);
  assert.throws(() => prepareFormResponse(schema, { amount: 'invalid' }));
  assert.throws(() => prepareFormResponse(schema, { unknown: 'unknown' }));
});

test('preserves precise decimal answers in the respondent model and applies numeric visibility', () => {
  const amount = field({ key: 'amount', label: 'Amount', field_type: 'number', value_kind: 'decimal' });
  const dependent = field({
    key: 'dependent',
    label: 'Dependent',
    conditions: [{
      key: 'show-after-amount',
      match: 'all',
      rules: [{ field_key: 'amount', operator: 'greater_than', value: '1000000000000.000000000001' }],
      impacts: [{ setting: 'input.required', value: true }],
    }],
  });
  const schema = { context_key: 'form', schema_key: 'precise', revision: '1', groups: [group({ key: 'page', label: 'Page', fields: [amount, dependent] })] };
  const precise = '1000000000000.000000000002';
  const prepared = prepareFormResponse(schema, { amount: precise, dependent: 'ready' });
  assert.equal(prepared.answers[0]?.value, precise);
  assert.equal(prepared.values.amount, precise);
  assert.equal(prepared.values.dependent, 'ready');
  assert.deepEqual(prepareFormResponse(schema, { amount: '1000000000000.000000000001' }).answers, [
    { field_key: 'amount', occurrence_path: [], value: '1000000000000.000000000001' },
  ]);
});

test('serializes stable repeat identities without confusing checkbox arrays', () => {
  const first = 'd44a97a4-152d-44f7-b285-e023339a6c20';
  const nested = '2a3887c8-cac8-4ae0-8cea-4ae196deecf0';
  assert.deepEqual(fieldValueAnswers({
    [`skills::occurrence::${first}`]: ['typescript', 'postgresql'],
    [`employer::occurrence::${first}.${nested}`]: 'Example Ltd',
  }), [
    { field_key: 'skills', occurrence_path: [first], value: ['typescript', 'postgresql'] },
    { field_key: 'employer', occurrence_path: [first, nested], value: 'Example Ltd' },
  ]);
});

test('permits empty responses for hidden fields while enforcing visible required fields', () => {
  const question = field({ key: 'question', label: 'Question', input: { required: true }, conditions: [{ key: 'hidden-when-empty', match: 'all', rules: [{ field_key: 'question', operator: 'is_empty' }], impacts: [{ setting: 'display.visible', value: false }] }] });
  const schema = { context_key: 'form', schema_key: 'empty', revision: '1', groups: [group({ key: 'page', label: 'Page', fields: [question] })] };
  assert.deepEqual(prepareFormResponse(schema, { question: '' }).answers, []);
  assert.deepEqual(prepareFormResponse(schema, {}).answers, []);
  const visible = { ...schema, groups: [group({ key: 'page', label: 'Page', fields: [{ ...question, conditions: [] }] })] };
  assert.throws(() => prepareFormResponse(visible, {}));
  assert.throws(() => prepareFormResponse(visible, { question: '' }));
  assert.deepEqual(prepareFormResponse(visible, { question: 'Accepted' }).answers, [{ field_key: 'question', occurrence_path: [], value: 'Accepted' }]);
});
