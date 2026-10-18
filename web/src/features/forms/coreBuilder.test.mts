import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CoreSchemaForm, AdminFormControl } from '@platform/ui';
import { FieldSchemaBuilder } from '@platform/ui/field-schema-builder';
import { addPage, addField, createFieldSchemaDocument, createFieldDefinition, createFieldGroupDefinition, fieldSubmissionLimits, validateFieldSchemaDefinition } from '@platform/field';

test('a package can build and render a portable JSON schema through Core without a Forms record', () => {
  const document = createFieldSchemaDocument({ context_key: 'form', schema_key: 'standalone' });
  const schema = { ...document, revision: 'A'.repeat(43) };
  const page = addPage(schema);
  const added = addField(page.schema, page.groupKey, 'text');
  const roundTrip = JSON.parse(JSON.stringify(added.schema));
  validateFieldSchemaDefinition(roundTrip);
  const html = renderToStaticMarkup(createElement(FieldSchemaBuilder, {
    definition: roundTrip, onChange: () => assert.fail('Rendering must not mutate the schema'),
    mode: 'definition', schemaLabel: 'Standalone', translate: (message) => message,
  }));
  assert.match(html, /data-field-key=/u);
  assert.match(html, /Add field here/u);
  assert.deepEqual(roundTrip, added.schema);
});

test('shared runtime renders native month and translated searchable choices without altering authored labels', () => {
  const month = createFieldDefinition({ key: 'month', label: 'Authored {label}', field_type: 'month', input: { required: true } });
  const choices = createFieldDefinition({ key: 'sectors', label: 'Authored sectors', field_type: 'checkbox', render_type: 'searchable_multiselect' });
  choices.options = { type: 'entries', entries: [{ value: 'code', label: 'Authored code' }] };
  const schema = { ...createFieldSchemaDocument({ context_key: 'form', schema_key: 'runtime' }), revision: 'A'.repeat(43), groups: [createFieldGroupDefinition({ key: 'page', label: 'Authored page', fields: [month, choices] })] };
  const before = JSON.stringify(schema);
  const html = renderToStaticMarkup(createElement(CoreSchemaForm, { schema, values: { month: '2026-10', sectors: [] }, translate: (message) => `translated:${message}` }));
  assert.match(html, /type="month"/u);
  assert.ok(html.includes(`min="${fieldSubmissionLimits.monthMinimum}"`) && html.includes(`max="${fieldSubmissionLimits.monthMaximum}"`));
  assert.match(html, /value="2026-10"/u);
  assert.match(html, /translated:Select options/u);
  assert.match(html, /aria-label="translated:Search options"/u);
  assert.match(html, /Authored \{label\}/u);
  assert.match(html, /Authored code/u);
  assert.equal(JSON.stringify(schema), before);
});

test('checkbox-backed controls retain removable selections at the canonical limit and disable additional choices', () => {
  for (const render_type of ['checkbox_group', 'searchable_multiselect'] as const) {
    const field = createFieldDefinition({ key: 'sectors', label: 'Sectors', field_type: 'checkbox', render_type });
    field.options = { type: 'entries', entries: Array.from({ length: fieldSubmissionLimits.checkboxValues + 1 }, (_, index) => ({ value: `v${index}`, label: `Choice ${index}` })) };
    const value = field.options.entries!.slice(0, fieldSubmissionLimits.checkboxValues).map((entry) => entry.value);
    const html = renderToStaticMarkup(createElement(AdminFormControl, { field, value, onChange: () => assert.fail('Rendering must not change selections') }));
    const inputs = html.match(/<input\b[^>]*>/gu)!;
    const existing = inputs.find((input) => input.includes('value="v0"'))!;
    const additional = inputs.find((input) => input.includes(`value="v${fieldSubmissionLimits.checkboxValues}"`))!;
    assert.match(existing, /checked/u); assert.doesNotMatch(existing, /disabled/u);
    assert.match(additional, /disabled/u);
    const locked = renderToStaticMarkup(createElement(AdminFormControl, { field, value, disabled: true, onChange: () => assert.fail('Disabled render must not change selections') }));
    assert.ok(locked.match(/<input\b[^>]*type="checkbox"[^>]*>/gu)!.every((input) => input.includes('disabled')));
  }
});
