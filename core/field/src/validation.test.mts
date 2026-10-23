import assert from 'node:assert/strict';
import test from 'node:test';
import { InvalidFieldSchemaError, validateFieldSchemaDefinition, validateFieldSchemaOverrides } from './validation.ts';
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

test('save and import preserve disabled sources, conditions and individual mappings', () => {
  const configured = field('name', {
    conditions_enabled: false,
    default: { type: 'custom', value: 'Retained', enabled: false },
    suggestions: { enabled: false, mode: 'auto_fill', source: { type: 'entries', entries: [], enabled: false }, mappings: [{ source_field: 'name', target_field_key: 'target', enabled: false }] },
    conditions: [{ key: 'required', enabled: false, match: 'all', rules: [{ field_key: 'target', operator: 'is_not_empty' }], impacts: [{ setting: 'input.required', value: true }] }],
  });
  const definition = schema([configured, field('target')]);
  assert.deepEqual(validateFieldSchemaDefinition(JSON.parse(JSON.stringify(definition))), definition);
  const overrides = { fields: { name: { default: configured.default, suggestions: configured.suggestions, conditions: configured.conditions, conditions_enabled: false } } };
  assert.deepEqual(validateFieldSchemaOverrides(overrides, new Set(['name', 'target'])), overrides);
});

test('disabled configurations still reject malformed flags, missing references and cycles', () => {
  const condition = { key: 'required', enabled: false, match: 'all' as const, rules: [{ field_key: 'target', operator: 'is_not_empty' as const }], impacts: [{ setting: 'input.required' as const, value: true }] };
  for (const malformed of [
    field('name', { conditions_enabled: 'false' as unknown as boolean }),
    field('name', { default: { type: 'custom', value: 'Saved', enabled: 'false' as unknown as boolean } }),
    field('name', { default: { type: 'query', enabled: false } }),
    field('name', { conditions: [{ ...condition, enabled: null as unknown as boolean }] }),
    field('name', { conditions: [{ ...condition, rules: [{ field_key: 'missing', operator: 'is_empty' }] }] }),
    field('name', { suggestions: { enabled: false, mode: 'auto_fill', source: { type: 'entries', entries: [] }, mappings: [{ source_field: 'name', target_field_key: 'target', enabled: 0 as unknown as boolean }] } }),
    field('name', { suggestions: { enabled: false, mode: 'auto_fill', source: { type: 'entries', entries: [] }, mappings: [{ source_field: 'name', target_field_key: 'missing', enabled: false }] } }),
  ]) assert.throws(() => validateFieldSchemaDefinition(schema([malformed, field('target')])), InvalidFieldSchemaError);
  assert.throws(() => validateFieldSchemaDefinition(schema([
    field('name', { default: { type: 'delegate', delegate_field_key: 'target', enabled: false } }),
    field('target', { default: { type: 'delegate', delegate_field_key: 'name', enabled: false } }),
  ])), InvalidFieldSchemaError);
  assert.throws(() => validateFieldSchemaDefinition(schema([
    field('name', { suggestions: { enabled: false, mode: 'auto_fill', source: { type: 'entries', entries: [] }, mappings: [{ source_field: 'name', target_field_key: 'target', enabled: false }] } }),
    field('target', { suggestions: { enabled: false, mode: 'auto_fill', source: { type: 'entries', entries: [] }, mappings: [{ source_field: 'name', target_field_key: 'name', enabled: false }] } }),
  ])), InvalidFieldSchemaError);
});

test('source entries require distinct nonempty values while labels remain author controlled', () => {
  const optionField = createFieldDefinition({ key: 'choice', label: 'Choice', field_type: 'select' });
  for (const entries of [
    [{ value: '', label: 'Empty' }],
    [{ value: ' ', label: 'Whitespace' }],
    [{ value: ' padded ', label: 'Cannot round trip through normalized submissions' }],
    [{ value: 'e\u0301', label: 'Noncanonical Unicode' }],
    [{ value: 'same', label: 'First' }, { value: 'same', label: 'Second' }],
  ]) assert.throws(() => validateFieldSchemaDefinition(schema([{ ...optionField, options: { type: 'entries', enabled: false, entries } }])), InvalidFieldSchemaError);
  const definition = schema([{ ...optionField, options: { type: 'entries', entries: [{ value: 'distinct', label: '' }] } }]);
  assert.deepEqual(validateFieldSchemaDefinition(definition), definition);
});

test('condition keys remain unique even when the master switch is disabled', () => {
  const condition = { key: 'same', match: 'all' as const, rules: [{ field_key: 'target', operator: 'is_empty' as const }], impacts: [{ setting: 'input.required' as const, value: true }] };
  assert.throws(() => validateFieldSchemaDefinition(schema([field('name', { conditions_enabled: false, conditions: [condition, { ...condition, enabled: false }] }), field('target')])), InvalidFieldSchemaError);
  assert.throws(() => validateFieldSchemaOverrides({ fields: { name: { conditions_enabled: false, conditions: [condition, condition] } } }, new Set(['name', 'target'])), InvalidFieldSchemaError);
});

test('month validation uses only the selected default source type, including disabled retained values', () => {
  const month = createFieldDefinition({ key: 'started', label: 'Started', field_type: 'month' });
  const retained = { value: 'Retained custom text', entries: [{ value: 'Retained option text', label: 'Saved' }], delegate_field_key: 'target', provider_key: 'core.users', query: { resource: 'users', label_field: 'name', value_field: 'id' } };
  for (const type of ['query', 'database', 'delegate'] as const) {
    const definition = schema([{ ...month, default: { ...retained, type, enabled: false } }, field('target')]);
    assert.deepEqual(validateFieldSchemaDefinition(definition), definition);
  }
  assert.throws(() => validateFieldSchemaDefinition(schema([{ ...month, default: { type: 'custom', value: 'Invalid', enabled: false } }])), InvalidFieldSchemaError);
  const definition = schema([{ ...month, default: { ...retained, type: 'entries', entries: [{ value: '2024-01', label: 'January' }] } }]);
  assert.deepEqual(validateFieldSchemaDefinition(definition), definition);
});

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
