import assert from 'node:assert/strict';
import test from 'node:test';
import { createFieldDefinition, resolveEffectiveFieldState } from './index.ts';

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
        { setting: 'display.value', value: 'AlumniCommons' },
      ],
    }],
  });

  const state = resolveEffectiveFieldState(field, { status: 'employed' });
  assert.equal(state.field.input.required, true);
  assert.equal(state.field.general.width, 6);
  assert.equal(state.value, 'AlumniCommons');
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
