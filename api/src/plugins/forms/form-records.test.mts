import { InvalidStoredFormError } from './errors.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { definition, replaceFormMeta, type FormRow } from './form-records.ts';

test('conditional confirmation persistence retains the default redirect and ordered rules', async () => {
  let stored = '';
  const client = { query: async (sql: string, values: unknown[]) => {
    if (sql.includes("'confirmation_config'")) stored = String(values[3]);
    return { rows: [] };
  } } as unknown as PoolClient;
  const rules = [{ key: 'vip', name: 'VIP', match: 'all' as const, conditions: [{ field_key: 'member', operator: 'equals' as const, value: 'vip' }], confirmation: { type: 'message' as const, message: 'Welcome' } }];
  await replaceFormMeta(client, { network_id: '3', site_id: '31' } as never, '7', {
    description: '', submit_label: 'Submit', confirmation_message: 'Continue',
    confirmation: { type: 'redirect', url: 'https://example.test/thanks', message: 'Continue' },
    confirmations: rules, notifications: [],
  });
  const date = new Date('2026-10-04T00:00:00Z');
  const row: FormRow = {
    id: '7', field_group_id: '70', name: 'Example', status: 'draft', view_count: '0',
    description: '', submit_label: 'Submit', confirmation_message: 'Continue',
    confirmation_config: stored, notifications_config: '[]', submission_count: '0',
    schema_updated_at: date, created_at: date, updated_at: date,
  };
  const saved = definition(row, { context_key: 'form', schema_key: 'form-example', revision: 'A'.repeat(43), groups: [] });
  assert.equal(saved.confirmation?.url, 'https://example.test/thanks');
  assert.deepEqual(saved.confirmations, rules);
  assert.equal(saved.confirmation?.type, 'redirect');
  assert.equal(Object.hasOwn(saved.confirmation!, 'rules'), false);
});


test('notification metadata retains routing and rejects malformed persisted rules', async () => {
  const notifications = [{ key: 'owner', enabled: true, to: ['owner@example.test'], subject: 'Response', body: 'Stored', condition: { match: 'all' as const, conditions: [{ field_key: 'member', operator: 'equals' as const, value: 'vip' }] } }];
  let stored = '';
  const client = { query: async (sql: string, values: unknown[]) => { if (sql.includes("'notifications_config'")) stored = String(values[3]); return { rows: [] }; } } as unknown as PoolClient;
  await replaceFormMeta(client, { network_id: '3', site_id: '31' } as never, '7', { description: '', submit_label: 'Submit', confirmation_message: 'Received', notifications });
  const date = new Date('2026-10-04T00:00:00Z');
  const row: FormRow = { id: '7', field_group_id: '70', name: 'Example', status: 'draft', view_count: '0', description: '', submit_label: 'Submit', confirmation_message: 'Received', confirmation_config: null, notifications_config: stored, submission_count: '0', schema_updated_at: date, created_at: date, updated_at: date };
  const schema = { context_key: 'form', schema_key: 'form-example', revision: 'A'.repeat(43), groups: [] };
  assert.deepEqual(definition(row, schema).notifications, notifications);
  for (const corrupt of ['{', '{}', '[{}]', JSON.stringify([{ ...notifications[0], condition: { match: 'all', conditions: [{ field_key: 'member', operator: 'invalid' }] } }])]) assert.throws(() => definition({ ...row, notifications_config: corrupt }, schema), InvalidStoredFormError);
});
