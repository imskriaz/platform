import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createFieldDefinition,
  fieldConditionValueKinds,
  projectFieldSchemaForAudience,
  resolveEffectiveFieldState,
} from './index.ts';

test('resolves conditional settings and value deterministically', () => {
  const field = createFieldDefinition({
    key: 'company',
    label: 'Company',
    conditions: [{
      key: 'employee',
      match: 'all',
      rules: [{ field_key: 'status', operator: 'equals', value: 'employed' }],
      impacts: [
        { setting: 'input.required', value: true },
        { setting: 'general.width', value: 6 },
        { setting: 'display.value', value: 'Platform' },
      ],
    }],
  });

  const state = resolveEffectiveFieldState(field, { status: 'employed' });
  assert.equal(state.field.input.required, true);
  assert.equal(state.field.general.width, 6);
  assert.equal(state.value, 'Platform');
});

test('the condition master switch preserves and resumes individual rule switches', () => {
  const field = createFieldDefinition({ key: 'company', label: 'Company', conditions_enabled: false, conditions: [
    { key: 'required', match: 'all', rules: [{ field_key: 'status', operator: 'equals', value: 'employed' }], impacts: [{ setting: 'input.required', value: true }] },
    { key: 'width', enabled: false, match: 'all', rules: [{ field_key: 'status', operator: 'equals', value: 'employed' }], impacts: [{ setting: 'general.width', value: 6 }] },
  ] });
  const paused = resolveEffectiveFieldState(field, { status: 'employed', company: 'Original' });
  assert.equal(paused.field.input.required, false);
  assert.equal(paused.field.general.width, 12);
  assert.deepEqual(paused.field.conditions, field.conditions);
  const resumed = resolveEffectiveFieldState({ ...field, conditions_enabled: true }, { status: 'employed' });
  assert.equal(resumed.field.input.required, true);
  assert.equal(resumed.field.general.width, 12);
  assert.equal(field.conditions_enabled, false);
});

test('effective form state uses declared numeric kinds for exact condition effects', () => {
  const amount = createFieldDefinition({ key: 'amount', label: 'Amount', field_type: 'number', value_kind: 'decimal' });
  const dependent = createFieldDefinition({
    key: 'dependent',
    label: 'Dependent',
    conditions: [{
      key: 'large-amount',
      match: 'all',
      rules: [{ field_key: 'amount', operator: 'greater_than', value: '1000000000000.000000000001' }],
      impacts: [{ setting: 'display.visible', value: false }],
    }],
  });
  const kinds = fieldConditionValueKinds([amount, dependent]);
  assert.equal(resolveEffectiveFieldState(dependent, { amount: '1000000000000.000000000002' }, undefined, kinds).visible, false);
  assert.equal(resolveEffectiveFieldState(dependent, { amount: '1000000000000.000000000001' }, undefined, kinds).visible, true);
});

test('combines matching audience rules using the most restrictive access', () => {
  const field = createFieldDefinition({
    key: 'private_note',
    label: 'Private note',
    visibility: [
      { audience: 'role', values: ['member'], access: 'read_only' },
      { audience: 'user_membership', values: ['premium'], access: 'hidden' },
    ],
  });

  const state = resolveEffectiveFieldState(field, { private_note: 'secret' }, {
    roles: ['member'],
    user_memberships: ['premium'],
  });
  assert.equal(state.access, 'hidden');
  assert.equal(state.visible, false);
  assert.equal(state.value, undefined);
});

test('projects audience access without exposing principal facts or allowing conditions to relax it', () => {
  const hidden = createFieldDefinition({
    key: 'hidden_note', label: 'Hidden note',
    visibility: [{ audience: 'role', values: ['user'], access: 'hidden' }],
  });
  const readOnly = createFieldDefinition({
    key: 'account_id', label: 'Account ID',
    visibility: [{ audience: 'member_type', values: ['alumni'], access: 'read_only' }],
    conditions: [{
      key: 'relax', match: 'all', rules: [{ field_key: 'toggle', operator: 'equals', value: true }],
      impacts: [{ setting: 'input.read_only', value: false }],
    }],
  });
  const schema = {
    context_key: 'form', schema_key: 'example', revision: 'revision',
    groups: [{ key: 'main', label: 'Main', description: '', sort_order: 0, groups: [], fields: [hidden, readOnly] }],
  };

  const projected = projectFieldSchemaForAudience(schema, { roles: ['user'], member_types: ['alumni'] });
  assert.deepEqual(projected.groups[0]?.fields.map((field) => field.key), ['account_id']);
  assert.equal(projected.groups[0]?.fields[0]?.input.read_only, true);
  assert.deepEqual(projected.groups[0]?.fields[0]?.visibility, []);
  assert.deepEqual(projected.groups[0]?.fields[0]?.conditions[0]?.impacts, []);
  assert.equal(schema.groups[0]?.fields[0]?.visibility.length, 1);
});
