import assert from 'node:assert/strict';
import test from 'node:test';
import { createFieldSchemaDocument, createFieldDefinition, createFieldGroupDefinition } from '@alumnicommons/field';
import { createCoreHooks } from '../extensions/core-hooks.ts';
import { FieldRuntime } from './runtime.ts';

const schema = {
  ...createFieldSchemaDocument({ context_key: 'test', schema_key: 'default', groups: [createFieldGroupDefinition({
    key: 'general',
    label: 'General',
    fields: [createFieldDefinition({ key: 'name', label: 'Name' })],
  })] }),
  revision: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
};

test('FieldRuntime validates through Core hooks and emits the validated action', async () => {
  const events: string[] = [];
  const hooks = createCoreHooks([
    (scope) => {
      scope.addFilter('core.field.schema.before_validate', (value) => ({ ...value, schema_key: 'default' }));
      scope.addAction('core.field.schema.validated', () => { events.push('validated'); });
    },
  ]);
  const runtime = new FieldRuntime(hooks);
  const result = await runtime.validateSchema(schema, {
    operation: 'test',
    contextKey: 'test',
    schemaKey: 'default',
  }, { contextKey: 'test', schemaKey: 'default' });
  assert.equal(result.context_key, 'test');
  assert.deepEqual(events, ['validated']);
});

test('FieldRuntime filters condition impacts at the shared Core boundary', async () => {
  const hooks = createCoreHooks([
    (scope) => scope.addFilter('core.field.conditions.evaluate', (impacts) => impacts),
  ]);
  const runtime = new FieldRuntime(hooks);
  const field = createFieldDefinition({ key: 'name', label: 'Name' });
  assert.deepEqual(await runtime.evaluateConditions(field, {}, {
    operation: 'test',
    contextKey: 'test',
    schemaKey: 'default',
  }), []);
});

test('FieldRuntime filters submitted JSON before the shared validator and emits the normalized action', async () => {
  const events: string[] = [];
  const hooks = createCoreHooks([
    (scope) => {
      scope.addFilter('core.field.values.before_validate', (answers) => [
        ...answers,
        { field_key: 'name', occurrence_path: [], value: 'Hooked' },
      ]);
      scope.addAction('core.field.values.validated', (_schema, values) => { events.push(values[0]?.value as string); });
    },
  ]);
  const runtime = new FieldRuntime(hooks);
  const result = await runtime.processSubmission(schema, [], {
    operation: 'test',
    contextKey: 'test',
    schemaKey: 'default',
  });
  assert.equal(result[0]?.value, 'Hooked');
  assert.deepEqual(events, ['Hooked']);
});
