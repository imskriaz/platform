import assert from 'node:assert/strict';
import test from 'node:test';
import { createFieldDefinition, createFieldGroupDefinition, createFieldSchemaDocument } from '@platform/field';
import { projectFormInputBindings } from './form-input-bindings.ts';

test('Input blocks reorder the presentation while preserving every canonical field, page, and repeat contract', () => {
  const schema = { ...createFieldSchemaDocument({
    context_key: 'form', schema_key: 'binding', groups: [
      createFieldGroupDefinition({
        key: 'page_one', label: 'Page one', sort_order: 0,
        step: { key: 'one', label: 'One', sort_order: 0 },
        fields: [
          createFieldDefinition({ key: 'required_name', label: 'Name', input: { required: true }, sort_order: 0 }),
          createFieldDefinition({ key: 'repeated_email', label: 'Email', sort_order: 1, repeat: { minimum_items: 1, initial_items: 1, maximum_items: 3 } }),
          createFieldDefinition({ key: 'hidden_token', label: 'Token', field_type: 'hidden', sort_order: 2 }),
        ],
      }),
      createFieldGroupDefinition({
        key: 'page_two', label: 'Page two', sort_order: 1,
        step: { key: 'two', label: 'Two', sort_order: 1 },
        fields: [createFieldDefinition({ key: 'message', label: 'Message', sort_order: 0 })],
      }),
    ],
  }), revision: 'A'.repeat(43) };
  const projected = projectFormInputBindings(schema, [
    { client_id: 'input-message', field_key: 'message' },
    { client_id: 'input-name', field_key: 'required_name' },
    { client_id: 'input-email', field_key: 'repeated_email' },
  ]);
  assert.equal(projected.valid, true);
  assert.deepEqual(projected.groups.map((group) => group.key), ['page_one', 'page_two']);
  assert.deepEqual(projected.groups[0]!.fields.map((field) => field.key), ['required_name', 'repeated_email', 'hidden_token']);
  assert.equal(projected.groups[0]!.fields[1]!.repeat?.maximum_items, 3);
  assert.equal(projected.groups[0]!.fields[0]!.input.required, true);
  assert.deepEqual(projected.groups[1]!.fields.map((field) => field.key), ['message']);
  assert.deepEqual([...projected.byField.entries()], [['required_name', 'input-name'], ['repeated_email', 'input-email'], ['message', 'input-message']]);
});

test('invalid or duplicate placements never remove canonical fields and block submission through the shared validity flag', () => {
  const schema = { ...createFieldSchemaDocument({
    context_key: 'form', schema_key: 'invalid-binding', groups: [createFieldGroupDefinition({
      key: 'main', label: 'Main', fields: [
        createFieldDefinition({ key: 'name', label: 'Name' }),
        createFieldDefinition({ key: 'email', label: 'Email' }),
      ],
    })],
  }), revision: 'A'.repeat(43) };
  const projected = projectFormInputBindings(schema, [
    { client_id: 'input-name', field_key: 'name' },
    { client_id: 'input-other', field_key: 'name' },
    { client_id: 'input-unknown', field_key: 'missing' },
  ]);
  assert.equal(projected.valid, false);
  assert.deepEqual(projected.groups[0]!.fields.map((field) => field.key), ['name', 'email']);
  assert.deepEqual([...projected.byField.entries()], [['name', 'input-name']]);
  assert.equal(projectFormInputBindings(schema, [null] as never).valid, false);
  assert.equal(projectFormInputBindings(schema, Array(501).fill({ client_id: 'input-name', field_key: 'name' })).valid, false);
});
