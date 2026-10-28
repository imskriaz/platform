import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FieldSourceProviderRegistry,
  InvalidFieldSourceError,
  autoFillValuesForField,
  createFieldDefinition,
  defaultValueForField,
  resolveFieldSourceRecords,
  fieldSourceLimits,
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

test('source trust boundaries reject malformed requests and aggregate expansion', async () => {
  let calls = 0;
  const source = { type: 'query' as const, provider_key: 'core.content', query: { resource: 'posts', label_field: 'label', value_field: 'value', limit: 2 } };
  const registry = new FieldSourceProviderRegistry([{ key: 'core.content', async resolve() { calls++; return [{ label: 'Safe', value: '1' }]; } }]);
  await assert.rejects(() => resolveFieldSourceRecords(source, registry, { search: 'x'.repeat(161) }), InvalidFieldSourceError);
  await assert.rejects(() => resolveFieldSourceRecords({ ...source, query: { ...source.query, limit: -1 } }, registry), InvalidFieldSourceError);
  assert.equal(calls, 0);
  const large = new FieldSourceProviderRegistry([{ key: 'core.content', async resolve() { return Array.from({ length: 100 }, () => Object.fromEntries(Array.from({ length: 100 }, (_, index) => [`field${index}`, 'x'.repeat(100)]))); } }]);
  await assert.rejects(() => resolveFieldSourceRecords({ ...source, query: { ...source.query, limit: 100 } }, large), InvalidFieldSourceError);
  const controller = new AbortController(); controller.abort(new Error('cancelled'));
  await assert.rejects(() => resolveFieldSourceRecords(source, registry, { signal: controller.signal }), /cancelled/u);
  assert.equal(calls, 0);
});

test('static sources retain five hundred choices and apply bounded label searches', async () => {
  const registry = new FieldSourceProviderRegistry([]);
  const entries = Array.from({ length: fieldSourceLimits.staticResults }, (_, index) => ({ value: `option_${index}`, label: `Entry ${String(index).padStart(3, '0')}` }));
  const source = { type: 'entries' as const, entries };
  assert.equal((await resolveFieldSourceRecords(source, registry)).length, 500);
  assert.deepEqual(await resolveFieldSourceRecords(source, registry, { search: 'ENTRY 499' }), [entries[499]]);
  assert.deepEqual(await resolveFieldSourceRecords(source, registry, { search: 'missing' }), []);
  await assert.rejects(() => resolveFieldSourceRecords(source, registry, { search: 'x'.repeat(fieldSourceLimits.search + 1) }), InvalidFieldSourceError);
  await assert.rejects(() => resolveFieldSourceRecords({ ...source, entries: [...entries, { value: 'extra', label: 'Extra' }] }, registry), InvalidFieldSourceError);
  await assert.rejects(() => resolveFieldSourceRecords({ type: 'entries', entries: entries.map((entry) => ({ ...entry, label: 'x'.repeat(1_000) })) }, registry), InvalidFieldSourceError);
  assert.equal(fieldSourceLimits.results, 200);
  assert.equal(fieldSourceLimits.bytes, 256 * 1024);
});
