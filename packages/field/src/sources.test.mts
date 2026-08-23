import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FieldSourceProviderRegistry,
  InvalidFieldSourceError,
  autoFillValuesForField,
  createFieldDefinition,
  defaultValueForField,
  resolveFieldSourceRecords,
} from './index.ts';

test('resolves only registered bounded providers', async () => {
  let receivedLimit = 0;
  const registry = new FieldSourceProviderRegistry([{
    key: 'core.users',
    async resolve(request) {
      receivedLimit = request.limit;
      return [{ id: '101', name: 'Member' }];
    },
  }]);
  const records = await resolveFieldSourceRecords({
    type: 'query', provider_key: 'core.users',
    query: { resource: 'users', label_field: 'name', value_field: 'id', limit: 200 },
  }, registry);
  assert.equal(receivedLimit, 200);
  assert.deepEqual(records, [{ id: '101', name: 'Member' }]);
  await assert.rejects(() => resolveFieldSourceRecords({
    type: 'query', provider_key: 'missing',
    query: { resource: 'users', label_field: 'name', value_field: 'id' },
  }, registry), InvalidFieldSourceError);
});

test('derives safe defaults and bounded auto-fill mappings', () => {
  const field = createFieldDefinition({
    key: 'member', label: 'Member',
    default: { type: 'delegate', delegate_field_key: 'owner' },
    suggestions: {
      enabled: true,
      mode: 'auto_fill',
      source: { type: 'query', provider_key: 'core.users', query: { resource: 'users', label_field: 'name', value_field: 'id' } },
      mappings: [{ source_field: 'name', target_field_key: 'member_name' }],
    },
  });
  assert.equal(defaultValueForField(field, { owner: '101' }), '101');
  assert.deepEqual(autoFillValuesForField(field, { name: 'Member' }, new Set(['member_name'])), {
    member_name: 'Member',
  });
  assert.throws(() => autoFillValuesForField(field, { name: 'Member' }, new Set()), InvalidFieldSourceError);
});
