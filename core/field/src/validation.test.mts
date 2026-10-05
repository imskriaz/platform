import assert from 'node:assert/strict';
import test from 'node:test';
import { InvalidFieldSchemaError, validateFieldSchemaDefinition } from './validation.ts';
import type { FieldDefinition, FieldSchemaDefinition } from './types.ts';
import { createFieldDefinition } from './schema.ts';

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

test('rejects invalid authored month defaults at schema save and import boundaries', () => {
  const month = createFieldDefinition({ key: 'started', label: 'Started', field_type: 'month' });
  for (const value of ['2024-13', '0000-01', '10000-01', '2024-01-01', 'January', 202401, ['2024-01']]) {
    assert.throws(() => validateFieldSchemaDefinition(schema([{ ...month, default: { type: 'custom', value } } as FieldDefinition])), InvalidFieldSchemaError);
  }
  assert.throws(() => validateFieldSchemaDefinition(schema([{ ...month, default: { type: 'entries', entries: [{ value: '2024-13', label: 'Invalid' }] } }])), InvalidFieldSchemaError);
  for (const value of ['0001-01', '9999-12', ' 2024-01 ', '', null]) {
    const definition = schema([{ ...month, default: { type: 'custom', value } }]);
    assert.deepEqual(validateFieldSchemaDefinition(definition), definition);
  }
  const legacy = field('legacy', { input: { ...field('x').input, mask: 'month' }, default: { type: 'custom', value: 'January' } });
  assert.deepEqual(validateFieldSchemaDefinition(schema([legacy])), schema([legacy]));
});

test('browser validation enforces UTF8 payload bounds without Node globals', () => {
  const original = globalThis.Buffer;
  try {
    Object.defineProperty(globalThis, 'Buffer', { configurable: true, writable: true, value: undefined });
    const definition = schema([]);
    assert.deepEqual(validateFieldSchemaDefinition(definition), definition);
    assert.throws(() => validateFieldSchemaDefinition({ ...definition, oversized: '😀'.repeat(250_001) }), /payload is invalid/u);
    assert.throws(() => validateFieldSchemaDefinition(undefined), InvalidFieldSchemaError);
  } finally { globalThis.Buffer = original; }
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

test('accepts bounded repeat definitions on fields and layout groups', () => {
  const definition = schema([field('name', {
    repeat: { minimum_items: 1, initial_items: 2, maximum_items: 10 },
  })]);
  definition.groups[0]!.groups.push({
    key: 'addresses', label: 'Addresses', description: '', sort_order: 0,
    repeat: { minimum_items: 0, initial_items: 1, maximum_items: 4 },
    groups: [], fields: [],
  });

  assert.deepEqual(validateFieldSchemaDefinition(definition), definition);
});

test('rejects malformed, inverted, fractional, and unbounded repeat definitions', () => {
  for (const repeat of [
    { minimum_items: 2, initial_items: 1, maximum_items: 3 },
    { minimum_items: 0, initial_items: 4, maximum_items: 3 },
    { minimum_items: 0, initial_items: 1.5, maximum_items: 3 },
    { minimum_items: 0, initial_items: 1, maximum_items: 101 },
    { minimum_items: -1, initial_items: 0, maximum_items: 1 },
  ]) {
    assert.throws(() => validateFieldSchemaDefinition(schema([
      field('name', { repeat }),
    ])), InvalidFieldSchemaError);
  }

  const groupRepeat = schema([field('name')]);
  groupRepeat.groups[0]!.groups.push({
    key: 'addresses', label: 'Addresses', description: '', sort_order: 0,
    repeat: { minimum_items: 3, initial_items: 2, maximum_items: 4 },
    groups: [], fields: [],
  });
  assert.throws(() => validateFieldSchemaDefinition(groupRepeat), InvalidFieldSchemaError);
});

test('rejects repeat configuration on a top-level Page or any stepped group', () => {
  const pageRepeat = schema([field('name')]);
  pageRepeat.groups[0]!.repeat = { minimum_items: 0, initial_items: 1, maximum_items: 2 };
  assert.throws(() => validateFieldSchemaDefinition(pageRepeat), InvalidFieldSchemaError);

  const steppedContainer = schema([field('name')]);
  steppedContainer.groups[0]!.groups.push({
    key: 'nested-page', label: 'Nested page', description: '', sort_order: 0,
    step: { key: 'nested-page', label: 'Nested page', sort_order: 0 },
    repeat: { minimum_items: 0, initial_items: 1, maximum_items: 2 },
    groups: [], fields: [],
  });
  assert.throws(() => validateFieldSchemaDefinition(steppedContainer), InvalidFieldSchemaError);
});
