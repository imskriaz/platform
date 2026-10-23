import assert from 'node:assert/strict';
import test from 'node:test';
import { createFieldSchemaDocument, createFieldDefinition, createFieldGroupDefinition, FieldSourceProviderRegistry } from '@platform/field';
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

test('disabled source and default settings bypass providers and extension execution', async () => {
  const calls: string[] = [];
  const hooks = createCoreHooks([(scope) => {
    scope.addFilter('core.field.source.records', () => { calls.push('source'); return [{ id: 'Hooked' }]; });
    scope.addFilter('core.field.default.resolve', () => { calls.push('default'); return 'Hooked'; });
    scope.addFilter('core.field.autofill.resolve', () => { calls.push('autofill'); return { name: 'Hooked' }; });
  }]);
  const runtime = new FieldRuntime(hooks);
  const context = { operation: 'test', contextKey: 'test', schemaKey: 'default' };
  const source = { type: 'query' as const, enabled: false, provider_key: 'core.users', query: { resource: 'users', label_field: 'name', value_field: 'id' } };
  const providers = new FieldSourceProviderRegistry([{ key: 'core.users', async resolve() { calls.push('provider'); return []; } }]);
  const field = createFieldDefinition({ key: 'name', label: 'Name', default: { ...source, value: 'Saved' }, suggestions: { enabled: true, mode: 'auto_fill', source, mappings: [{ source_field: 'name', target_field_key: 'name' }] } });
  assert.deepEqual(await runtime.resolveSource(source, providers, context), []);
  assert.equal(await runtime.resolveDefault(field, {}, [], context), undefined);
  assert.deepEqual(await runtime.resolveAutoFill(field, { name: 'Member' }, new Set(['name']), context), {});
  assert.deepEqual(calls, []);
});

test('extension auto-fill cannot restore an individually disabled mapping', async () => {
  const hooks = createCoreHooks([(scope) => {
    scope.addFilter('core.field.autofill.resolve', () => ({ name: 'Hooked', department: 'Support' }));
  }]);
  const runtime = new FieldRuntime(hooks);
  const context = { operation: 'test', contextKey: 'test', schemaKey: 'default' };
  const field = createFieldDefinition({ key: 'member', label: 'Member', suggestions: {
    enabled: true, mode: 'auto_fill', source: { type: 'entries', entries: [] }, mappings: [
      { source_field: 'name', target_field_key: 'name', enabled: false },
      { source_field: 'department', target_field_key: 'department' },
    ],
  } });
  assert.deepEqual(await runtime.resolveAutoFill(field, {}, new Set(['department']), context), { department: 'Support' });
  field.suggestions!.enabled = false;
  assert.deepEqual(await runtime.resolveAutoFill(field, {}, new Set(), context), {});
});

test('the condition master switch bypasses extension evaluation and retains individual rules', async () => {
  let calls = 0;
  const runtime = new FieldRuntime(createCoreHooks([(scope) => {
    scope.addFilter('core.field.conditions.evaluate', (impacts) => { calls += 1; return impacts; });
  }]));
  const field = createFieldDefinition({ key: 'name', label: 'Name', conditions_enabled: false, conditions: [
    { key: 'required', match: 'all', rules: [{ field_key: 'trigger', operator: 'is_empty' }], impacts: [{ setting: 'input.required', value: true }] },
    { key: 'width', enabled: false, match: 'all', rules: [{ field_key: 'trigger', operator: 'is_empty' }], impacts: [{ setting: 'general.width', value: 6 }] },
  ] });
  const context = { operation: 'test', contextKey: 'test', schemaKey: 'default' };
  assert.deepEqual(await runtime.evaluateConditions(field, {}, context), []);
  assert.equal(calls, 0);
  field.conditions_enabled = true;
  assert.deepEqual(await runtime.evaluateConditions(field, {}, context), [{ setting: 'input.required', value: true }]);
  assert.equal(calls, 1);
});
