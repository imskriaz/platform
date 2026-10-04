import { createFieldDefinition, createFieldGroupDefinition } from '@platform/field';
import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeNotification } from '../../core/channels/validation.ts';
import { InvalidStoredFormError } from './errors.ts';
import { queueFormNotifications } from './submission-notifications.ts';
import type { FormDefinition, FormSubmissionReceipt, NormalizedFormAnswer } from './types.ts';

const tenant = { network_id: '3', site_id: '31' } as never;
const client = {} as never;
const notice = { key: 'owner', enabled: true, to: ['owner@example.test', 'reviewer@example.test'], subject: 'Response', body: 'A response was stored.' };
const form = { id: '7', schema: { groups: [createFieldGroupDefinition({ key: 'page', label: 'Page', fields: ['amount', 'accepted', 'tags', 'repeat', 'empty'].map((key) => createFieldDefinition({ key, label: key })) })] }, notifications: [notice, { ...notice, key: 'disabled', enabled: false }] } as FormDefinition;
const receipt = { form_id: '7', submission_key: '550e8400-e29b-41d4-a716-446655440000', submitted_at: '2026-10-04T00:00:00Z', replayed: false, confirmation: {type:'message',message:'Received.'} } as FormSubmissionReceipt;

test('renders notification tags from normalized answers before preparing encrypted deliveries', async () => {
  const rendered: Array<{ subject?: string; body: string }> = [];
  const answer = (fieldKey: string, values: Partial<NormalizedFormAnswer>): NormalizedFormAnswer => ({ fieldId: fieldKey, fieldKey, occurrencePath: [], valueKind: 'text', valueText: null, valueInteger: null, valueDecimal: null, valueBoolean: null, valueTimestamp: null, valueJson: null, ...values });
  const tagged = { ...form, name: 'Survey', notifications: [{ ...notice, to: ['owner@example.test'], subject: '{{ form.name }} {{ field("amount") }}', body: '{{ field("accepted") }} | {{ field("repeat") }} | {{ field("empty") }}' }] };
  const answers = [answer('amount', { valueKind: 'integer', valueInteger: '9007199254740993' }), answer('accepted', { valueKind: 'boolean', valueBoolean: false }),
    answer('repeat', { occurrencePath: ['b'], valueText: '{{ form.id }}' }), answer('repeat', { occurrencePath: ['a'], valueText: '<plain>' })];
  const delivery = {
    prepareQueuedNotification: async (_scope: unknown, input: Parameters<typeof normalizeNotification>[0]) => { rendered.push(input); return normalizeNotification(input, Buffer.alloc(32, 1)) as never; },
    reservePreparedQueuedInTransaction: async () => ({ notificationId: '1', status: 'in_progress' as const, deduplicated: false }),
  };
  await queueFormNotifications(client, tenant, tagged, receipt, answers, delivery);
  assert.deepEqual(rendered, [{ ...rendered[0], subject: 'Survey 9007199254740993', body: 'false | <plain>, {{ form.id }} | ' }]);
  await queueFormNotifications(client, tenant, tagged, { ...receipt, replayed: true }, answers, delivery);
  assert.equal(rendered.length, 1);
  await assert.rejects(queueFormNotifications(client, tenant, { ...tagged, notifications: [{ ...tagged.notifications[0]!, subject: '{{ field("repeat") }}' }] }, receipt, [answer('repeat', { valueText: 'a'.repeat(241) })], delivery), /too large/u);
  assert.equal(rendered.length, 1);
});

test('queues enabled notifications on the response client with stable tenant-bound keys', async () => {
  const keys: string[] = [];
  const delivery = {
    prepareQueuedNotification: async (_tenant: unknown, input: Parameters<typeof normalizeNotification>[0]) => {
      assert.equal(input.visibility, 'delivery_only');
      assert.equal(input.sensitive, true);
      assert.equal(input.deliveryMode, 'queued');
      return normalizeNotification(input, Buffer.alloc(32, 1)) as never;
    },
    reservePreparedQueuedInTransaction: async (candidate: unknown, scope: unknown, message: { idempotencyKey: string; recipientUserId?: string }) => {
      assert.equal(candidate, client);
      assert.equal((scope as { network_id: string }).network_id, '3');
      assert.equal(message.recipientUserId, undefined);
      keys.push(message.idempotencyKey);
      return { notificationId: '1', status: 'in_progress' as const, deduplicated: false };
    },
  };
  await queueFormNotifications(client, tenant, form, receipt, [], delivery);
  assert.equal(keys.length, 2);
  assert.notEqual(keys[0], keys[1]);
  await queueFormNotifications(client, tenant, form, receipt, [], delivery);
  assert.deepEqual(keys.slice(0, 2), keys.slice(2));
  await queueFormNotifications(client, tenant, form, { ...receipt, replayed: true }, [], delivery);
  assert.equal(keys.length, 4);
  await queueFormNotifications(client, { network_id: '3', site_id: '32' } as never, form, receipt, [], delivery);
  assert.notEqual(keys[0], keys[4]);
});

test('missing or disabled notices do not initialize delivery; queue failures propagate', async () => {
  await queueFormNotifications(client, tenant, { ...form, notifications: [] }, receipt, []);
  await queueFormNotifications(client, tenant, { ...form, notifications: [{ ...notice, enabled: false }] }, receipt, []);
  const failure = new Error('queue full or storage unavailable');
  await assert.rejects(queueFormNotifications(client, tenant, form, receipt, [], {
    prepareQueuedNotification: async () => { throw failure; },
    reservePreparedQueuedInTransaction: async () => { throw new Error('must not reserve'); },
  }), (error) => error === failure);
});


test('reservation failure rejects after preparation and malformed stored config fails closed', async () => {
  const failure = new Error('storage unavailable');
  let reserves = 0;
  await assert.rejects(queueFormNotifications(client, tenant, form, receipt, [], {
    prepareQueuedNotification: async (_scope, input) => normalizeNotification(input, Buffer.alloc(32, 1)) as never,
    reservePreparedQueuedInTransaction: async () => { reserves++; throw failure; },
  }), (error) => error === failure);
  assert.equal(reserves, 1);
  await assert.rejects(queueFormNotifications(client, tenant, { ...form, notifications: [{ ...notice, to: ['malformed'] }] }, receipt, []), InvalidStoredFormError);
});


test('routes all/any groups from normalized typed answers and repeated occurrences', async () => {
  const answer = (fieldKey: string, values: Partial<NormalizedFormAnswer>): NormalizedFormAnswer => ({ fieldId: fieldKey, fieldKey, occurrencePath: [], valueKind: 'text', valueText: null, valueInteger: null, valueDecimal: null, valueBoolean: null, valueTimestamp: null, valueJson: null, ...values });
  const answers = [
    answer('amount', { valueKind: 'integer', valueInteger: '5' }),
    answer('accepted', { valueKind: 'boolean', valueBoolean: false }),
    answer('tags', { valueKind: 'json', valueJson: ['member', 'alumni'] }),
    answer('repeat', { occurrencePath: ['550e8400-e29b-41d4-a716-446655440002'], valueText: 'B' }),
    answer('repeat', { occurrencePath: ['550e8400-e29b-41d4-a716-446655440001'], valueText: 'A' }),
  ];
  const conditions = [
    { field_key: 'amount', operator: 'equals' as const, value: '5' },
    { field_key: 'accepted', operator: 'equals' as const, value: 'false' },
    { field_key: 'tags', operator: 'contains' as const, value: 'alumni' },
    { field_key: 'repeat', operator: 'contains' as const, value: 'A' },
    { field_key: 'empty', operator: 'is_empty' as const },
  ];
  const routed = { ...form, notifications: [
    { ...notice, key: 'all', to: ['all@example.test'], condition: { match: 'all' as const, conditions } },
    { ...notice, key: 'any', to: ['any@example.test'], condition: { match: 'any' as const, conditions: [conditions[0]!, { ...conditions[0]!, value: 'no' }] } },
    { ...notice, key: 'none', to: ['none@example.test'], condition: { match: 'all' as const, conditions: [] } },
    { ...notice, key: 'mismatch', to: ['mismatch@example.test'], condition: { match: 'all' as const, conditions: [{ ...conditions[0]!, value: '6' }] } },
  ] };
  const destinations: string[] = [];
  const delivery = {
    prepareQueuedNotification: async (_scope: unknown, input: Parameters<typeof normalizeNotification>[0]) => normalizeNotification(input, Buffer.alloc(32, 1)) as never,
    reservePreparedQueuedInTransaction: async (_client: unknown, _scope: unknown, prepared: { recipient: string }) => { destinations.push(prepared.recipient); return { notificationId: '1', status: 'in_progress' as const, deduplicated: false }; },
  };
  await queueFormNotifications(client, tenant, routed, receipt, answers, delivery);
  assert.deepEqual(destinations, ['all@example.test', 'any@example.test']);
  await queueFormNotifications(client, tenant, routed, { ...receipt, replayed: true }, answers, delivery);
  assert.equal(destinations.length, 2);
  await queueFormNotifications(client, tenant, { ...routed, notifications: [routed.notifications[2]!] }, receipt, answers);
  await assert.rejects(queueFormNotifications(client, tenant, { ...routed, notifications: [{ ...notice, condition: { match: 'all', conditions: [{ field_key: 'removed', operator: 'is_empty' }] } }] }, receipt, answers), InvalidStoredFormError);
});


test('integer routing preserves distinct values beyond safe numeric precision', async () => {
  const answer: NormalizedFormAnswer = { fieldId: '11', fieldKey: 'amount', occurrencePath: [], valueKind: 'integer', valueText: null, valueInteger: '9007199254740993', valueDecimal: null, valueBoolean: null, valueTimestamp: null, valueJson: null };
  const routed = { ...form, notifications: [
    { ...notice, key: 'exact', to: ['exact@example.test'], condition: { match: 'all' as const, conditions: [{ field_key: 'amount', operator: 'equals' as const, value: '9007199254740993' }] } },
    { ...notice, key: 'neighbor', to: ['neighbor@example.test'], condition: { match: 'all' as const, conditions: [{ field_key: 'amount', operator: 'equals' as const, value: '9007199254740992' }] } },
  ] };
  const recipients: string[] = [];
  await queueFormNotifications(client, tenant, routed, receipt, [answer], {
    prepareQueuedNotification: async (_scope, input) => normalizeNotification(input, Buffer.alloc(32, 1)) as never,
    reservePreparedQueuedInTransaction: async (_client, _scope, message) => { recipients.push(message.recipient); return { notificationId: '1', status: 'in_progress', deduplicated: false }; },
  });
  assert.deepEqual(recipients, ['exact@example.test']);
});
