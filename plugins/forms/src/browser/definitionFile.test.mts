import assert from 'node:assert/strict';
import test from 'node:test';
import { createFieldDefinition, createFieldGroupDefinition } from '@platform/field';
import { exportFormDefinition, importFormDefinition } from './definitionFile.ts';
import type { FormDefinition } from './types.ts';

const destination: FormDefinition = {
  id: '9', name: 'Destination', view_count: 0, status: 'draft', description: '', submit_label: 'Submit', save_and_continue: false, opens_at: null, closes_at: null, response_limit: null, retention_days: null,
  confirmation_message: 'Received.', submission_count: 0, created_at: '2026-10-04T00:00:00.000Z', updated_at: '2026-10-04T00:00:00.000Z',
  schema: { context_key: 'form', schema_key: 'form-destination', revision: 'A'.repeat(43), groups: [{ key: 'page_1', label: 'Page 1', description: '', sort_order: 0, groups: [], fields: [], step: { key: 'step_1', label: 'Page 1', sort_order: 0 } }] },
  revision: 'B'.repeat(43),
};

test('exports portable definitions without persisted ids', () => {
  const text = exportFormDefinition(destination);
  assert.match(text, /"version": 2/u);
  assert.doesNotMatch(text, /"id"/u);
});

test('portable delivery settings preserve selected private files and reject stale or unsafe projections', () => {
  const name = createFieldDefinition({ key: 'name', label: 'Name' });
  const file = createFieldDefinition({ key: 'document', label: 'Document', field_type: 'file' });
  const source = { ...destination, schema: { ...destination.schema, groups: [createFieldGroupDefinition({ key: 'main', label: 'Main', fields: [name, file] })] },
    notifications: [{ key: 'email', enabled: true, to: ['owner@example.test'], subject: 'Response', body: 'Received.', attachments: ['document'] }],
    webhooks: [{ key: 'crm', enabled: true, destination: 'applications', fields: ['name'] }],
  };
  const exported = exportFormDefinition(source);
  const imported = importFormDefinition(exported, destination);
  assert.deepEqual(imported.notifications, source.notifications);
  assert.deepEqual(imported.webhooks, source.webhooks);
  const json = JSON.parse(exported);
  for (const attachments of [['name'], ['missing'], ['document', 'document']]) assert.throws(() => importFormDefinition(JSON.stringify({ ...json, notifications: [{ ...json.notifications[0], attachments }] }), destination));
  for (const fields of [['document'], ['missing'], ['name', 'name']]) assert.throws(() => importFormDefinition(JSON.stringify({ ...json, webhooks: [{ ...json.webhooks[0], fields }] }), destination));
  assert.throws(() => importFormDefinition(JSON.stringify({ ...json, webhooks: [{ ...json.webhooks[0], destination: 'https://example.test' }] }), destination));
});

test('portable definitions retain draft opt-in and reject malformed policy values', () => {
  const file = JSON.parse(exportFormDefinition({ ...destination, save_and_continue: true }));
  assert.equal(importFormDefinition(JSON.stringify(file), destination).save_and_continue, true);
  delete file.save_and_continue;
  assert.equal(importFormDefinition(JSON.stringify(file), destination).save_and_continue, false);
  for (const malformed of ['true', 1, null, {}]) {
    assert.throws(() => importFormDefinition(JSON.stringify({ ...file, save_and_continue: malformed }), destination));
  }
});

test('imports a bounded schema while preserving destination identity and revision', () => {
  const imported = importFormDefinition(exportFormDefinition({ ...destination, name: 'Imported' }), destination);
  assert.equal(imported.id, destination.id);
  assert.equal(imported.revision, destination.revision);
  assert.equal(imported.name, 'Imported');
  assert.equal(imported.schema.schema_key, destination.schema.schema_key);
});

test('portable definitions preserve honeypot spam protection', () => {
  const source = { ...destination, spam_protection: { honeypot: true } };
  const imported = importFormDefinition(exportFormDefinition(source), destination);
  assert.deepEqual(imported.spam_protection, { honeypot: true });
  assert.throws(() => importFormDefinition(JSON.stringify({ ...JSON.parse(exportFormDefinition(source)), spam_protection: { honeypot: 'yes' } }), destination));
});

test('schedule and total cap round trip, canonicalize offsets and reject malformed policies', () => {
  const source = { ...destination, opens_at: '0004-02-29T02:00:00+02:00', closes_at: '2026-12-01T00:00:00.000Z', response_limit: 1, retention_days: 30 };
  const file = JSON.parse(exportFormDefinition(source));
  const imported = importFormDefinition(JSON.stringify(file), destination);
  assert.equal(imported.opens_at, '0004-02-29T00:00:00.000Z');
  assert.equal(imported.closes_at, source.closes_at);
  assert.equal(imported.response_limit, 1);
  assert.equal(imported.retention_days, 30);
  for (const patch of [
    { version: 1 }, { opens_at: undefined }, { closes_at: undefined }, { response_limit: undefined }, { retention_days: undefined },
    { opens_at: '2026-02-29T00:00:00Z' }, { opens_at: '0000-01-01T00:00:00Z' },
    { opens_at: '2026-01-01T00:00:00' }, { opens_at: '2026-01-01T00:00:00+24:00' },
    { opens_at: '2026-12-01T00:00:00Z' }, { response_limit: 0 }, { response_limit: 1.5 },
    { response_limit: '1' }, { response_limit: 1_000_001 }, { retention_days: 0 }, { retention_days: 3651 }, { retention_days: 1.5 }, { retention_days: '30' },
  ]) assert.throws(() => importFormDefinition(JSON.stringify({ ...file, ...patch }), destination));
  assert.equal(importFormDefinition(exportFormDefinition(destination), destination).response_limit, null);
});

test('duplication preserves the destination schema identity and removes stored group ids', () => {
  const source = { ...destination, id: '7', schema: { ...destination.schema, schema_key: 'source-schema', groups: destination.schema.groups.map((group) => ({ ...group, id: '70' })) } };
  const copy = importFormDefinition(exportFormDefinition(source), destination);
  assert.equal(copy.id, '9');
  assert.equal(copy.schema.schema_key, destination.schema.schema_key);
  assert.equal(copy.schema.revision, destination.schema.revision);
  assert.equal(copy.schema.groups[0]?.id, undefined);
});

test('rejects malformed, unknown-key, and oversized definition files', () => {
  assert.throws(() => importFormDefinition('{"version":1,"name":"x","schema":{}}', destination));
  assert.throws(() => importFormDefinition(JSON.stringify({ version: 1, name: 'x', schema: destination.schema, extra: true }), destination));
  assert.throws(() => importFormDefinition('x'.repeat(1_000_001), destination));
});

test('rejects duplicate confirmation identities, removed fields and oversized condition lists', () => {
  const rule = { key: 'vip', name: 'VIP', match: 'all', conditions: [], confirmation: { type: 'message', message: 'VIP' } };
  const file = JSON.parse(exportFormDefinition(destination));
  assert.throws(() => importFormDefinition(JSON.stringify({ ...file, confirmations: [rule, rule] }), destination));
  const condition = { field_key: 'removed', operator: 'is_empty' };
  assert.throws(() => importFormDefinition(JSON.stringify({ ...file, confirmations: [{ ...rule, conditions: [condition] }] }), destination));
  assert.throws(() => importFormDefinition(JSON.stringify({ ...file, confirmations: [{ ...rule, conditions: Array.from({ length: 21 }, () => condition) }] }), destination));
  assert.throws(() => importFormDefinition(JSON.stringify({ ...file, confirmations: [{ ...rule, conditions: [{ ...condition, value: 'old' }] }] }), destination));
});

test('preserves optional notification routing through portable export and import', () => {
  const source: FormDefinition = {
    ...destination,
    schema: { ...destination.schema, groups: [createFieldGroupDefinition({ key: 'main', label: 'Main', fields: [createFieldDefinition({ key: 'membership', label: 'Membership' })] })] },
    notifications: [
      { key: 'all-responses', enabled: true, to: ['owner@example.test'], subject: 'Response', body: 'Received.' },
      { key: 'vip', enabled: true, to: ['vip@example.test'], subject: 'VIP response', body: 'Received.', condition: { match: 'any', conditions: [{ field_key: 'membership', operator: 'equals', value: 'vip' }] } },
      { key: 'empty', enabled: false, to: ['owner@example.test'], subject: 'Inactive', body: 'Received.', condition: { match: 'all', conditions: [] } },
    ],
  };
  const imported = importFormDefinition(exportFormDefinition(source), destination);
  assert.deepEqual(imported.notifications, source.notifications);
  assert.equal(Object.hasOwn(imported.notifications![0]!, 'condition'), false);
});

test('rejects malformed notification groups and stale fields without changing the destination', () => {
  const field = createFieldDefinition({ key: 'membership', label: 'Membership' });
  const file = JSON.parse(exportFormDefinition({ ...destination, schema: { ...destination.schema, groups: [createFieldGroupDefinition({ key: 'main', label: 'Main', fields: [field] })] } }));
  const notification = { key: 'vip', enabled: true, to: ['owner@example.test'], subject: 'VIP response', body: 'Received.' };
  const condition = { field_key: 'membership', operator: 'equals', value: 'vip' };
  for (const group of [null, [], {}, { match: 'some', conditions: [] }, { match: 'all', conditions: [], extra: true }, { match: 'all', conditions: Array.from({ length: 21 }, () => condition) }, { match: 'all', conditions: [{ ...condition, field_key: 'missing' }] }, { match: 'all', conditions: [{ ...condition, operator: 'is_empty' }] }, { match: 'all', conditions: [{ field_key: 'membership', operator: 'equals' }] }, { match: 'all', conditions: [{ ...condition, extra: true }] }, { match: 'all', conditions: [{ ...condition, value: 'x'.repeat(501) }] }]) {
    assert.throws(() => importFormDefinition(JSON.stringify({ ...file, notifications: [{ ...notification, condition: group }] }), destination));
  }
  assert.throws(() => importFormDefinition(JSON.stringify({ ...file, notifications: [{ ...notification, extra: true }] }), destination));
  const removed = { ...field, input: { ...field.input, remove_field: true } };
  assert.throws(() => importFormDefinition(JSON.stringify({ ...file, schema: { ...file.schema, groups: [createFieldGroupDefinition({ key: 'main', label: 'Main', fields: [removed] })] }, notifications: [{ ...notification, condition: { match: 'all', conditions: [condition] } }] }), destination));
  assert.equal(destination.name, 'Destination');
  assert.equal(destination.notifications, undefined);
});

test('imports merge tags only in text content and rejects missing field or unknown references everywhere', () => {
  const schema = { ...destination.schema, groups: [createFieldGroupDefinition({ key: 'main', label: 'Main', fields: [createFieldDefinition({ key: 'name', label: 'Name' })] })] };
  const file = JSON.parse(exportFormDefinition({ ...destination, schema }));
  const notice = { key: 'owner', enabled: true, to: ['owner@example.test'], subject: '{{ form.name }}', body: '{{ field("name") }}' };
  const good = { ...file, confirmation_message: '{{ field("name") }}', confirmation: { type: 'redirect', message: '{{ form.name }}', url: 'https://example.test/thanks' }, notifications: [notice] };
  assert.equal(importFormDefinition(JSON.stringify(good), destination).notifications![0]!.body, notice.body);
  for (const invalid of [
    { ...good, confirmation_message: '{{ field("removed") }}' },
    { ...good, confirmation: { ...good.confirmation, message: '{{ form.secret }}' } },
    { ...good, confirmations: [{ key: 'one', name: 'One', match: 'all', conditions: [], confirmation: { type: 'message', message: '{{ eval("name") }}' } }] },
    { ...good, notifications: [{ ...notice, subject: '{{ field(name) }}' }] },
    { ...good, notifications: [{ ...notice, body: '{{ field("removed") }}' }] },
  ]) assert.throws(() => importFormDefinition(JSON.stringify(invalid), destination));
});

test('portable notifications enforce the same normalized mail and text transport bounds as save', () => {
  const file = JSON.parse(exportFormDefinition(destination));
  const notice = { key: 'owner', enabled: true, to: ['Owner@EXAMPLE.TEST'], subject: 'Response', body: 'Received.' };
  const imported = importFormDefinition(JSON.stringify({ ...file, notifications: [notice] }), destination);
  assert.deepEqual(imported.notifications![0]!.to, ['Owner@example.test']);
  for (const notification of [
    { ...notice, to: ['invalid'] }, { ...notice, to: [] },
    { ...notice, to: ['Owner@example.test', 'Owner@EXAMPLE.TEST'] },
    { ...notice, to: [' Owner@example.test'] },
    { ...notice, to: [`${'é'.repeat(124)}@a.test`] },
    { ...notice, to: Array.from({ length: 21 }, (_, index) => `owner${index}@example.test`) },
    { ...notice, subject: '  ' }, { ...notice, body: ' \n ' },
    { ...notice, subject: 'é'.repeat(121) }, { ...notice, body: '€'.repeat(5_462) },
  ]) assert.throws(() => importFormDefinition(JSON.stringify({ ...file, notifications: [notification] }), destination));
});

test('portable confirmations reject unknown and mode-inapplicable properties instead of dropping them', () => {
  const file = JSON.parse(exportFormDefinition(destination));
  for (const confirmation of [
    { type: 'message', message: 'Received.', extra: true },
    { type: 'message', message: 'Received.', page: '/thanks' },
    { type: 'message', message: 'Received.', url: 'https://example.test' },
    { type: 'page', message: 'Received.', page: '/thanks', url: 'https://example.test' },
    { type: 'redirect', message: 'Received.', url: 'https://example.test', page: '/thanks' },
  ]) {
    assert.throws(() => importFormDefinition(JSON.stringify({ ...file, confirmation }), destination));
    assert.throws(() => importFormDefinition(JSON.stringify({ ...file, confirmations: [{ key: 'one', name: 'One', match: 'all', conditions: [], confirmation }] }), destination));
  }
  assert.throws(() => importFormDefinition(JSON.stringify({ ...file, confirmations: [{ key: 'one', name: ' One ', match: 'all', conditions: [], confirmation: { type: 'message', message: 'Received.' } }] }), destination));
});
