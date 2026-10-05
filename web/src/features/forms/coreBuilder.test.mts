import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FieldSchemaBuilder } from '@platform/ui';
import { addPage, addField, createFieldSchemaDocument, validateFieldSchemaDefinition } from '@platform/field';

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
