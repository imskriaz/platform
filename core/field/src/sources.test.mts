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

test('disabled sources retain their configuration without dispatching providers or defaults', async () => {
  let calls = 0;
  const registry = new FieldSourceProviderRegistry([{ key: 'core.users', async resolve() { calls += 1; return []; } }]);
  const source = {
    type: 'query' as const, enabled: false, provider_key: 'core.users',
    query: { resource: 'users', label_field: 'name', value_field: 'id' },
  };
  assert.deepEqual(await resolveFieldSourceRecords(source, registry), []);
  assert.equal(calls, 0);
  assert.deepEqual(await resolveFieldSourceRecords({ ...source, provider_key: 'unavailable' }, registry), []);
  assert.deepEqual(await resolveFieldSourceRecords({ type: 'entries', enabled: false, entries: [{ value: 'saved', label: 'Saved' }] }, registry), []);
  const field = createFieldDefinition({ key: 'member', label: 'Member', default: { ...source, value: 'saved' } });
  assert.equal(defaultValueForField(field, {}, [{ id: 'provided' }]), undefined);
  assert.equal(defaultValueForField({ ...field, default: { ...source, enabled: true } }, {}, [{ id: 'provided' }]), 'provided');
  assert.equal(source.query.resource, 'users');
});

test('auto-fill independently disables mappings and its source while preserving values', () => {
  const field = createFieldDefinition({ key: 'member', label: 'Member', suggestions: {
    enabled: true, mode: 'auto_fill', source: { type: 'entries', entries: [] },
    mappings: [
      { source_field: 'name', target_field_key: 'member_name', enabled: false },
      { source_field: 'department', target_field_key: 'department' },
    ],
  } });
  const record = { name: 'Member', department: 'Support' };
  assert.deepEqual(autoFillValuesForField(field, record, new Set(['department'])), { department: 'Support' });
  assert.equal(field.suggestions!.mappings[0]!.source_field, 'name');
  field.suggestions!.source.enabled = false;
  assert.deepEqual(autoFillValuesForField(field, record, new Set()), {});
  field.suggestions!.source.enabled = true;
  field.suggestions!.mappings[0]!.enabled = true;
  assert.deepEqual(autoFillValuesForField(field, record, new Set(['member_name', 'department'])), { member_name: 'Member', department: 'Support' });
  field.suggestions!.enabled = false;
  assert.deepEqual(autoFillValuesForField(field, record, new Set()), {});
});

test('switching a default source ignores retained settings belonging to other source types', () => {
  const retained = {
    value: 'Custom', entries: [{ value: 'Entry', label: 'Entry' }], delegate_field_key: 'owner',
    provider_key: 'core.users', query: { resource: 'users', label_field: 'name', value_field: 'id' },
  };
  const field = createFieldDefinition({ key: 'member', label: 'Member' });
  for (const [type, expected] of [
    ['custom', 'Custom'], ['entries', 'Entry'], ['delegate', 'Delegated'], ['query', 'Record'], ['database', 'Record'],
  ] as const) {
    assert.equal(defaultValueForField({ ...field, default: { ...retained, type } }, { owner: 'Delegated' }, [{ id: 'Record' }]), expected);
  }
  assert.equal(defaultValueForField({ ...field, default: { ...retained, type: 'delegate' } }), undefined);
  assert.equal(defaultValueForField({ ...field, default: { ...retained, type: 'query' } }), undefined);
  assert.equal(defaultValueForField({ ...field, default: { ...retained, type: 'entries', entries: [] } }, {}, [{ id: 'Record' }]), undefined);
  assert.equal(defaultValueForField({ ...field, default: { ...retained, type: 'custom', value: undefined, entries: [] } }, {}, [{ id: 'Record' }]), undefined);
});
