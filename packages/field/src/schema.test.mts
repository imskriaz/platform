import assert from 'node:assert/strict';
import test from 'node:test';
import {
  InvalidFieldSchemaError,
  createFieldDefinition,
  createFieldGroupDefinition,
  createFieldSchemaDocument,
  flattenFieldGroups,
  flattenFields,
  renderTypesForFieldType,
  validateFieldSchemaDefinition,
} from './index.ts';

const revision = 'a'.repeat(43);

test('creates semantic fixed-command field documents with bounded defaults', () => {
  const amount = createFieldDefinition({
    key: 'amount',
    label: 'Amount',
    field_type: 'number',
    repeat: { minimum_items: 1, initial_items: 2, maximum_items: 5 },
  });
  const consent = createFieldDefinition({ key: 'consent', label: 'Consent', field_type: 'toggle' });
  const child = createFieldGroupDefinition({
    key: 'confirmation',
    label: 'Confirmation',
    repeat: { minimum_items: 0, initial_items: 1, maximum_items: 3 },
    fields: [consent],
  });
  const group = createFieldGroupDefinition({
    key: 'payment',
    label: 'Payment',
    fields: [amount],
    groups: [child],
  });
  const schema = createFieldSchemaDocument({ context_key: 'payment', schema_key: 'create', groups: [group] });

  assert.equal(amount.value_kind, 'decimal');
  assert.equal(amount.general.render_type, 'number_input');
  assert.equal(consent.value_kind, 'boolean');
  assert.deepEqual(amount.repeat, { minimum_items: 1, initial_items: 2, maximum_items: 5 });
  assert.deepEqual(child.repeat, { minimum_items: 0, initial_items: 1, maximum_items: 3 });
  assert.deepEqual(flattenFieldGroups(schema.groups).map((item) => item.key), ['payment', 'confirmation']);
  assert.deepEqual(flattenFields(schema.groups).map((item) => item.key), ['amount', 'consent']);
});

test('rejects incompatible value and renderer contracts', () => {
  const invalid = createFieldDefinition({
    key: 'amount',
    label: 'Amount',
    field_type: 'number',
    value_kind: 'text',
    render_type: 'text_input',
  });
  assert.throws(() => validateFieldSchemaDefinition({
    context_key: 'payment', schema_key: 'create', revision,
    groups: [createFieldGroupDefinition({ key: 'payment', label: 'Payment', fields: [invalid] })],
  }), InvalidFieldSchemaError);
});

test('exposes only compatible presentations for each canonical field type', () => {
  assert.deepEqual(renderTypesForFieldType('number'), ['number_input']);
  assert.deepEqual(renderTypesForFieldType('checkbox'), ['checkbox_group']);
});

test('rejects condition impacts whose value does not match the semantic setting', () => {
  const field = createFieldDefinition({
    key: 'name', label: 'Name',
    conditions: [{
      key: 'invalid', match: 'all',
      rules: [{ field_key: 'name', operator: 'is_not_empty' }],
      impacts: [{ setting: 'input.required', value: 'yes' as never }],
    }],
  });
  assert.throws(() => validateFieldSchemaDefinition({
    context_key: 'profile', schema_key: 'default', revision,
    groups: [createFieldGroupDefinition({ key: 'identity', label: 'Identity', fields: [field] })],
  }), InvalidFieldSchemaError);
});
