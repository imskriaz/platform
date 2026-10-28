import assert from 'node:assert/strict';
import test from 'node:test';
import { createFieldDefinition, createFieldGroupDefinition, fieldSourceLimits, type FieldSourceQueryResult } from '@platform/field';
import { applyFieldSourceValues, checkedFieldSourceResult, parseFieldSourceFilterValue, sourceChoices } from './field-source-model.ts';
import { encodeFieldValueKey } from './form-occurrences.ts';

const initiating = createFieldDefinition({ key: 'lookup', label: 'Lookup' });
initiating.suggestions = { enabled: true, mode: 'auto_fill', source: { type: 'entries', entries: [{ value: '1', label: 'One' }] }, mappings: [{ source_field: 'title', target_field_key: 'name' }] };
const target = createFieldDefinition({ key: 'name', label: 'Name' });
const schema = { context_key: 'form', schema_key: 'test', revision: 'a'.repeat(43), groups: [createFieldGroupDefinition({ key: 'page', label: 'Page', fields: [initiating, target] })] };
const reply: FieldSourceQueryResult = { revision: schema.revision, records: [{ value: '1', label: 'One' }], choices: [{ value: '1', label: 'One' }], values: { lookup: '1', name: 'বাংলা' } };

test('query filter authoring preserves provider strings rather than coercing IDs and text', () => {
  for (const value of ['1', '42', '00042', '9223372036854775807', 'বাংলা', 'true', 'null', '', '  text  ']) {
    assert.equal(parseFieldSourceFilterValue('equals', value), value);
    assert.equal(parseFieldSourceFilterValue('contains', value), value);
  }
  for (const operator of ['in', 'not_in'] as const) {
    assert.deepEqual(parseFieldSourceFilterValue(operator, '1, 00042, বাংলা, true, , null'), ['1', '00042', 'বাংলা', 'true', 'null']);
    assert.deepEqual(parseFieldSourceFilterValue(operator, ''), []);
  }
});

test('source projections are bounded, revision-bound and mapped only to approved targets', () => {
  assert.equal(checkedFieldSourceResult(reply, schema.revision, initiating, 'suggestions'), reply);
  for (const candidate of [{ ...reply, revision: 'stale' }, { ...reply, choices: [...reply.choices, ...reply.choices] }, { ...reply, values: { forbidden: 'private' } }]) {
    assert.throws(() => checkedFieldSourceResult(candidate, schema.revision, initiating, 'suggestions'));
  }
  assert.deepEqual(sourceChoices([{ value: '1', label: 'One' }], ['1', 'historical']), [{ value: '1', label: 'One' }, { value: 'historical', label: 'historical' }]);
});

test('static and delegated replies admit 500 choices while dynamic replies honor their query limit', () => {
  const choices = Array.from({ length: fieldSourceLimits.staticResults }, (_, index) => ({ value: String(index), label: `Choice ${index}` }));
  const value = { revision: schema.revision, records: choices, choices, values: {} };
  assert.equal(checkedFieldSourceResult(value, schema.revision, initiating, 'suggestions'), value);
  const delegated = { ...initiating, options: { type: 'delegate' as const, delegate_field_key: 'choices' } };
  assert.equal(checkedFieldSourceResult(value, schema.revision, delegated, 'options'), value);
  const overflow = { ...value, choices: [...choices, { value: 'overflow', label: 'Overflow' }] };
  assert.throws(() => checkedFieldSourceResult(overflow, schema.revision, delegated, 'options'));
  const dynamic = { ...initiating, options: { type: 'database' as const, query: { resource: 'published_posts', value_field: 'id', label_field: 'title', limit: 3 } } };
  assert.throws(() => checkedFieldSourceResult(value, schema.revision, dynamic, 'options'));
  assert.throws(() => checkedFieldSourceResult({ ...value, choices: choices.slice(0, 3), records: choices.slice(0, 4) }, schema.revision, dynamic, 'options'));
  assert.equal(checkedFieldSourceResult({ ...value, choices: choices.slice(0, 3), records: choices.slice(0, 3) }, schema.revision, dynamic, 'options').choices.length, 3);
  const defaultLimit = { ...dynamic, options: { ...dynamic.options, query: { ...dynamic.options.query, limit: undefined } } };
  assert.throws(() => checkedFieldSourceResult({ ...value, choices: choices.slice(0, 51), records: choices.slice(0, 51) }, schema.revision, defaultLimit, 'options'));
});

test('Suggestions applies atomically after overwrite consent and respects target locks and visibility', () => {
  assert.equal(applyFieldSourceValues(schema, initiating, [], { name: 'Authored' }, reply, 'suggestions', {}, [], () => false), undefined);
  assert.deepEqual(applyFieldSourceValues(schema, initiating, [], { name: 'Authored' }, reply, 'suggestions', {}, [], () => true), { lookup: '1', name: 'বাংলা' });
  assert.equal(applyFieldSourceValues(schema, initiating, [], {}, reply, 'suggestions', {}, ['name'], () => true), undefined);
  const hidden = structuredClone(schema); hidden.groups[0]!.fields[1]!.input.remove_field = true;
  assert.equal(applyFieldSourceValues(hidden, initiating, [], {}, reply, 'suggestions', {}, [], () => true), undefined);
});

test('mapped repeated values remain in the selected occurrence and defaults retain explicit empty answers', () => {
  const repeated = structuredClone(schema); repeated.groups[0]!.repeat = { minimum_items: 0, initial_items: 1, maximum_items: 2 };
  assert.deepEqual(applyFieldSourceValues(repeated, initiating, ['row'], {}, reply, 'suggestions', {}, [], () => true), {
    [encodeFieldValueKey('lookup', ['row'])]: '1', [encodeFieldValueKey('name', ['row'])]: 'বাংলা',
  });
  assert.equal(applyFieldSourceValues(schema, initiating, [], { lookup: '' }, { ...reply, values: { lookup: '1' } }, 'default', {}, [], () => true), undefined);
});
