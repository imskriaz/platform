import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  displayFieldValue,
  errorMessages,
  resolveFormField,
} from './form-runtime.ts';
import { fieldConditionValueKinds } from '@platform/field';

function field(overrides = {}) {
  return {
    key: 'name',
    field_type: 'text',
    value_kind: 'text',
    sort_order: 0,
    general: {
      label: 'Name',
      render_type: 'text_input',
      description: 'Shown publicly.',
      placeholder: 'Enter a name',
      description_placement: 'after',
      size: 'medium',
      label_visibility: 'visible',
      width: 12,
      break_before: false,
    },
    input: {
      required: false,
      mask: '',
      read_only: false,
      password: false,
      edit_lock: 'none',
      redact: false,
      moderation: false,
      remove_field: false,
    },
    conditions: [],
    visibility: [],
    ...overrides,
  };
}

test('conditional settings resolve from the shared field values', () => {
  const definition = field({
    conditions: [{
      key: 'require_name',
      match: 'all',
      rules: [{ field_key: 'account_type', operator: 'equals', value: 'member' }],
      impacts: [
        { setting: 'input.required', value: true },
        { setting: 'general.placeholder', value: 'Required for members' },
        { setting: 'display.value', value: 'Suggested name' },
      ],
    }],
  });

  const resolved = resolveFormField(
    definition,
    { account_type: 'member', name: 'Original name' },
    'edit',
  );

  assert.equal(resolved.required, true);
  assert.equal(resolved.general.placeholder, 'Required for members');
  assert.equal(resolved.value, 'Suggested name');
});

test('form runtime applies exact numeric conditions when the schema supplies field kinds', () => {
  const amount = field({ key: 'amount', field_type: 'number', value_kind: 'decimal' });
  const dependent = field({
    key: 'dependent',
    conditions: [{
      key: 'amount-threshold',
      match: 'all',
      rules: [{ field_key: 'amount', operator: 'greater_than', value: '1000000000000.000000000001' }],
      impacts: [{ setting: 'input.required', value: true }],
    }],
  });
  const kinds = fieldConditionValueKinds([amount, dependent]);
  assert.equal(resolveFormField(dependent, { amount: '1000000000000.000000000002' }, 'edit', undefined, kinds).required, true);
  assert.equal(resolveFormField(dependent, { amount: '1000000000000.000000000001' }, 'edit', undefined, kinds).required, false);
});

test('visibility rules apply the most restrictive matching access', () => {
  const definition = field({
    visibility: [
      { audience: 'role', values: ['member'], access: 'read_only' },
      { audience: 'user_membership', values: ['premium'], access: 'hidden' },
    ],
  });

  assert.equal(resolveFormField(definition, {}, 'edit', { roles: ['member'], member_types: [], user_memberships: [] }).readOnly, true);
  assert.equal(resolveFormField(
    definition,
    {},
    'edit',
    { roles: ['member'], member_types: [], user_memberships: ['premium'] },
  ).hidden, true);
});

test('read mode and redaction never expose editable values', () => {
  const definition = field({
    input: { ...field().input, redact: true },
  });
  const resolved = resolveFormField(definition, { name: 'Private' }, 'read');

  assert.equal(resolved.readOnly, true);
  assert.equal(resolved.redacted, true);
});

test('field errors and read values have deterministic plain-language output', () => {
  assert.deepEqual(errorMessages(undefined), []);
  assert.deepEqual(errorMessages('Required'), ['Required']);
  assert.deepEqual(errorMessages(['Required', 'Too long']), ['Required', 'Too long']);
  assert.equal(displayFieldValue(undefined), 'Not provided');
  assert.equal(displayFieldValue(false), 'No');
  assert.equal(displayFieldValue(['Alumni', 'Donor']), 'Alumni, Donor');
});

test('schema renderer exposes fixed admin entry points and safe unsupported state', async () => {
  const source = await readFile(new URL('./schema-form.tsx', import.meta.url), 'utf8');
  const adapters = await readFile(new URL('./form-adapters.tsx', import.meta.url), 'utf8');

  assert.match(source, /export function SchemaForm/);
  assert.match(source, /export function FormControl/);
  assert.match(source, /export function SiteFormThemeProvider/);
  assert.match(source, /export function AdminSchemaForm/);
  assert.match(source, /adapter=\{adminFormAdapter\}/);
  assert.match(source, /<adapter\.Unsupported/);
  assert.match(source, /fieldConditionValueKinds/);
  assert.match(source, /const conditionKinds/);
  assert.match(source, /kinds=\{conditionKinds\}/);
  assert.match(source, /disabled \|\| pending \|\| unsupported/);
  assert.match(source, /control\.reportValidity\(\)/);
  assert.match(source, /requestAnimationFrame/);
  assert.match(adapters, /role="alert"/);
  assert.match(adapters, /tabIndex=\{-1\}/);
  assert.match(adapters, /same semantic Site Design System variables/);
  assert.match(adapters, /field: 'relative min-w-0'/u);
  assert.match(adapters, /bg-\[var\(--form-surface,var\(--surface,#fff\)\)\]/u);
  assert.match(adapters, /bg-\[var\(--form-control-surface,var\(--surface,#fff\)\)\]/u);
  assert.match(adapters, /text-\[var\(--form-value,var\(--text-primary,#0f172a\)\)\]/u);
  assert.doesNotMatch(adapters, /\b(?:bg|text|border)-(?:white|red|slate|teal)-/u);
  assert.match(source, /bg-\[var\(--form-surface,var\(--surface,#fff\)\)\]/u);
  assert.match(source, /min-h-11 rounded-\[var\(--site-control-radius\)\]/u);
  assert.match(source, /rounded-\[var\(--site-card-radius\)\]/u);
  for (const presentation of [source, adapters]) {
    assert.doesNotMatch(presentation, /\brounded-(?:none|sm|md|lg|xl)|rounded-\[\d/u);
  }
});
