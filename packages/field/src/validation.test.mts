import assert from 'node:assert/strict';
import test from 'node:test';
import { InvalidFieldSchemaError, validateFieldSchemaDefinition } from './validation.ts';
import type { FieldDefinition, FieldSchemaDefinition } from './types.ts';

const revision = 'a'.repeat(43);

function field(key: string, overrides: Partial<FieldDefinition> = {}): FieldDefinition {
  return {
    key,
    field_type: 'text',
    value_kind: 'text',
    sort_order: 0,
    general: {
      label: key, render_type: 'text_input', description: '', placeholder: '',
      description_placement: 'after', size: 'medium', label_visibility: 'visible',
      width: 12, break_before: false,
    },
    input: {
      required: false, mask: '', read_only: false, password: false, edit_lock: 'none',
      redact: false, moderation: false, remove_field: false,
    },
    conditions: [],
    visibility: [],
    ...overrides,
  };
}

function schema(fields: FieldDefinition[]): FieldSchemaDefinition {
  return {
    context_key: 'profile', schema_key: 'default', revision,
    groups: [{ key: 'identity', label: 'Identity', description: '', sort_order: 0, groups: [], fields }],
  };
}

test('accepts a direct custom default without unrelated option entries', () => {
  const definition = schema([field('name', { default: { type: 'custom', value: 'Member' } })]);
  assert.deepEqual(validateFieldSchemaDefinition(definition), definition);
});

test('rejects inert conditions and missing field references', () => {
  assert.throws(() => validateFieldSchemaDefinition(schema([field('name', {
    conditions: [{ key: 'invalid', match: 'all', rules: [], impacts: [] }],
  })])), InvalidFieldSchemaError);
  assert.throws(() => validateFieldSchemaDefinition(schema([field('name', {
    conditions: [{
      key: 'missing', match: 'all',
      rules: [{ field_key: 'unknown', operator: 'equals', value: 'x' }],
      impacts: [{ setting: 'display.visible', value: true }],
    }],
  })])), InvalidFieldSchemaError);
});

test('rejects delegate and enabled auto-fill dependency cycles', () => {
  assert.throws(() => validateFieldSchemaDefinition(schema([
    field('first', { options: { type: 'delegate', delegate_field_key: 'second' } }),
    field('second', { options: { type: 'delegate', delegate_field_key: 'first' } }),
  ])), InvalidFieldSchemaError);
  assert.throws(() => validateFieldSchemaDefinition(schema([
    field('first', { suggestions: {
      enabled: true, mode: 'auto_fill', source: { type: 'query', provider_key: 'core.users', query: { resource: 'users', label_field: 'name', value_field: 'id' } },
      mappings: [{ source_field: 'name', target_field_key: 'second' }],
    } }),
    field('second', { suggestions: {
      enabled: true, mode: 'auto_fill', source: { type: 'query', provider_key: 'core.users', query: { resource: 'users', label_field: 'name', value_field: 'id' } },
      mappings: [{ source_field: 'name', target_field_key: 'first' }],
    } }),
  ])), InvalidFieldSchemaError);
});

test('requires at least one mapping for enabled auto-fill', () => {
  assert.throws(() => validateFieldSchemaDefinition(schema([field('name', { suggestions: {
    enabled: true, mode: 'auto_fill', source: { type: 'query', provider_key: 'core.users', query: { resource: 'users', label_field: 'name', value_field: 'id' } }, mappings: [],
  } })])), InvalidFieldSchemaError);
});
