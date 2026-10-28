import { InvalidStoredFormError } from './errors.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { definition, matchesReplacement, replaceFormMeta, type FormRow } from './form-records.ts';

test('configured webhook projections persist, reload and participate in optimistic replacement identity', async () => {
  const webhooks = [{ key: 'crm', enabled: true, destination: 'registration', fields: ['name'] }];
  let stored = '';
  await replaceFormMeta({ query: async (sql: string, values: unknown[]) => { if (sql.includes("'webhooks_config'")) stored = String(values[3]); return { rows: [] }; } } as unknown as PoolClient,
    { network_id: '3', site_id: '31' } as never, '7', { description: '', submit_label: 'Submit', confirmation_message: 'Received', webhooks });
  assert.deepEqual(JSON.parse(stored), webhooks);
  const date = new Date();
  const row: FormRow = { id: '7', field_group_id: '70', name: 'Example', status: 'published', view_count: '0', opens_at: null, closes_at: null, response_limit: null,
    description: '', submit_label: 'Submit', confirmation_message: 'Received', save_and_continue: false, confirmation_config: null, notifications_config: null, webhooks_config: stored,
    submission_count: '0', schema_updated_at: date, created_at: date, updated_at: date };
  const form = definition(row, { context_key: 'form', schema_key: 'example', revision: 'A'.repeat(43), groups: [] });
  assert.deepEqual(form.webhooks, webhooks);
  assert.equal(matchesReplacement(form, { ...form, webhooks: [] }), false);
  assert.throws(() => definition({ ...row, webhooks_config: '[{}]' }, form.schema), InvalidStoredFormError);
});

test('retention persists only bounded typed values and clears the row when disabled', async () => {
  const writes: Array<{ sql: string; values: unknown[] }> = [];
  const client = { query: async (sql: string, values: unknown[]) => { writes.push({sql, values}); return {rows: []}; } } as unknown as PoolClient;
  const input = {description: '', submit_label: 'Submit', confirmation_message: 'Received', retention_days: 30};
  await replaceFormMeta(client, {network_id: '3', site_id: '31'} as never, '7', input);
  const write = writes.find((call) => call.sql.includes("'retention_days'"));
  assert.ok(write?.sql.includes('INSERT INTO form_meta'));
  assert.equal(write?.values[3], 30);
  writes.length = 0;
  await replaceFormMeta(client, {network_id: '3', site_id: '31'} as never, '7', {...input, retention_days: null});
  assert.ok(writes.find((call) => call.sql.includes("'retention_days'"))?.sql.includes('DELETE FROM form_meta'));
});

test('honeypot protection persists as typed form metadata', async () => {
  const writes: Array<{ sql: string; values: unknown[] }> = [];
  const client = { query: async (sql: string, values: unknown[]) => { writes.push({ sql, values }); return { rows: [] }; } } as unknown as PoolClient;
  await replaceFormMeta(client, { network_id: '3', site_id: '31' } as never, '7', { description: '', submit_label: 'Submit', confirmation_message: 'Received', spam_protection: { honeypot: true } });
  const write = writes.find((call) => call.sql.includes("'spam_protection_config'"));
  assert.equal(write?.values[3], JSON.stringify({ honeypot: true }));
});

test('conditional confirmation persistence retains the default redirect and ordered rules', async () => {
  let stored = '';
  const client = { query: async (sql: string, values: unknown[]) => {
    if (sql.includes("'confirmation_config'")) stored = String(values[3]);
    return { rows: [] };
  } } as unknown as PoolClient;
  const rules = [{ key: 'vip', name: 'VIP', match: 'all' as const, conditions: [{ field_key: 'member', operator: 'equals' as const, value: 'vip' }], confirmation: { type: 'message' as const, message: 'Welcome' } }];
  await replaceFormMeta(client, { network_id: '3', site_id: '31' } as never, '7', {
    description: '', submit_label: 'Submit', confirmation_message: 'Continue', save_and_continue: false,
    confirmation: { type: 'redirect', url: 'https://example.test/thanks', message: 'Continue' },
    confirmations: rules, notifications: [],
  });
  const date = new Date('2026-10-04T00:00:00Z');
  const row: FormRow = { opens_at: null, closes_at: null, response_limit: null,
    id: '7', field_group_id: '70', name: 'Example', status: 'draft', view_count: '0',
    description: '', submit_label: 'Submit', confirmation_message: 'Continue', save_and_continue: false,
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
  const row: FormRow = { opens_at: null, closes_at: null, response_limit: null,  id: '7', field_group_id: '70', name: 'Example', status: 'draft', view_count: '0', description: '', submit_label: 'Submit', confirmation_message: 'Received', save_and_continue: false, confirmation_config: null, notifications_config: stored, submission_count: '0', schema_updated_at: date, created_at: date, updated_at: date };
  const schema = { context_key: 'form', schema_key: 'form-example', revision: 'A'.repeat(43), groups: [] };
  assert.deepEqual(definition(row, schema).notifications, notifications);
  for (const corrupt of ['{', '{}', '[{}]', JSON.stringify([{ ...notifications[0], condition: { match: 'all', conditions: [{ field_key: 'member', operator: 'invalid' }] } }])]) assert.throws(() => definition({ ...row, notifications_config: corrupt }, schema), InvalidStoredFormError);
});

test('member draft opt-in persists as a boolean and changes the optimistic form revision', async () => {
  let enabled = false;
  const client = { query: async (sql: string, values: unknown[]) => {
    if (sql.includes("'save_and_continue'")) enabled = values[3] === true;
    return { rows: [] };
  } } as unknown as PoolClient;
  const date = new Date('2026-10-04T00:00:00Z');
  const row: FormRow = { opens_at: null, closes_at: null, response_limit: null,  id: '7', field_group_id: '70', name: 'Example', status: 'published', view_count: '0', description: '', submit_label: 'Submit', confirmation_message: 'Received', save_and_continue: false, confirmation_config: null, notifications_config: null, submission_count: '0', schema_updated_at: date, created_at: date, updated_at: date };
  const schema = { context_key: 'form', schema_key: 'form-example', revision: 'A'.repeat(43), groups: [] };
  const original = definition(row, schema);
  assert.equal(original.save_and_continue, false);
  await replaceFormMeta(client, { network_id: '3', site_id: '31' } as never, '7', { ...original, save_and_continue: true });
  const updated = definition({ ...row, save_and_continue: enabled }, schema);
  assert.equal(updated.save_and_continue, true);
  assert.notEqual(updated.revision, original.revision);
  assert.equal(matchesReplacement(updated, { ...updated, save_and_continue: false }), false);
  await replaceFormMeta(client, { network_id: '3', site_id: '31' } as never, '7', { ...updated, save_and_continue: false });
  assert.equal(enabled, false);
});


test('public view counters and timestamps do not invalidate saved answers or a form editing revision', () => {
  const date=new Date('2026-10-04T00:00:00Z');
  const row:FormRow={opens_at:null,closes_at:null,response_limit:null,id:'7',field_group_id:'70',name:'Example',status:'published',view_count:'0',description:'',submit_label:'Submit',confirmation_message:'Received',save_and_continue:true,confirmation_config:null,notifications_config:'[]',submission_count:'0',schema_updated_at:date,created_at:date,updated_at:date};
  const schema={context_key:'form',schema_key:'form-example',revision:'A'.repeat(43),groups:[]};
  assert.equal(definition(row,schema).revision,definition({...row,view_count:'10',submission_count:'3',updated_at:new Date(date.getTime()+1000)},schema).revision);
  assert.notEqual(definition(row,schema).revision,definition({...row,name:'Changed'},schema).revision);
  assert.notEqual(definition(row,schema).revision,definition({...row,response_limit:1},schema).revision);
  assert.notEqual(definition(row,schema).revision,definition({...row,closes_at:date},schema).revision);
});
