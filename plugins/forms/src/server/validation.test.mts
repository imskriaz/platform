import { notificationsInput, webhooksInput } from './validation.ts';
import { createFormCreationCommandKey } from '@platform/api-client/form-creation-command';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createFieldDefinition, createFieldGroupDefinition } from '@platform/field';
import { InvalidFormInputError } from './errors.ts';
import {
  createFormInput,
  formsListInput,
  formsPageInput,
  formId,
  submissionKey,
  submitFormInput,
  updateFormInput,
  saveFormTemplateInput,
} from './validation.ts';

const revision = 'A'.repeat(43);
const occurrence = '550e8400-e29b-41d4-a716-446655440000';

test('Form identities preserve the PostgreSQL bigint maximum and reject overflow before repository access', () => {
  for (const value of ['1', '9007199254740993', '9223372036854775807']) assert.equal(formId(value), value);
  for (const value of ['0', '-1', '01', '1.0', '1e3', ' 1', '1 ', '9223372036854775808', '9999999999999999999', '10000000000000000000', '9'.repeat(100_000)]) {
    assert.throws(() => formId(value), InvalidFormInputError, value.slice(0, 24));
  }
  assert.throws(() => formId(7 as unknown as string), InvalidFormInputError);
});

test('delivery settings admit only explicit bounded file attachments and literal projected webhook destinations', () => {
  const notice = { key: 'owner', enabled: true, to: ['a@example.test'], subject: 'Response', body: 'Stored', attachments: ['file'] };
  assert.deepEqual(notificationsInput([notice], new Set(['file', 'name']), new Set(['file']))[0]!.attachments, ['file']);
  for (const attachments of [['name'], ['file', 'file'], ['missing']]) assert.throws(() => notificationsInput([{ ...notice, attachments }], new Set(['file', 'name']), new Set(['file'])), InvalidFormInputError);
  const webhook = { key: 'crm', enabled: true, destination: 'registration', fields: ['name'] };
  assert.deepEqual(webhooksInput([webhook], new Set(['name'])), [webhook]);
  for (const changes of [{ destination: 'https://example.test/hook' }, { destination: 'route?secret=value' }, { fields: ['file'] }, { fields: ['name', 'name'] }, { enabled: 'true' }]) assert.throws(() => webhooksInput([{ ...webhook, ...changes }], new Set(['name'])), InvalidFormInputError);
});

test('accepts owner template keys and validates reusable schema payloads', () => {
  const schema = { context_key: 'form', schema_key: 'template', revision, groups: [] };
  assert.equal(createFormInput({ name: 'Saved', command_key: createFormCreationCommandKey(), template_key: 'user-550e8400-e29b-41d4-a716-446655440000' }).template_key, 'user-550e8400-e29b-41d4-a716-446655440000');
  assert.deepEqual(saveFormTemplateInput({ name: ' Saved ', description: 'Reusable', schema }).name, 'Saved');
  assert.throws(() => createFormInput({ name: 'Saved', command_key: createFormCreationCommandKey(), template_key: 'user-other' }), InvalidFormInputError);
  assert.throws(() => saveFormTemplateInput({ name: '', description: '', schema }), InvalidFormInputError);
});

test('validates merge tags against surviving fields in every message surface', () => {
  const base = { opens_at: null, closes_at: null, response_limit: null,  name: 'Survey', status: 'draft', description: '', submit_label: 'Submit', confirmation_message: '{{ form.name }}', revision,
    schema: { context_key: 'form', schema_key: 'form-example', revision, groups: [createFieldGroupDefinition({ key: 'page', label: 'Page', fields: [createFieldDefinition({ key: 'name', label: 'Name' })] })] } };
  const message = '{{ field("name") }}';
  assert.equal(updateFormInput({ ...base, confirmation: { type: 'message', message } }).confirmation?.message, message);
  const bad = '{{ field("removed") }}';
  for (const extension of [
    { confirmation_message: bad },
    { confirmation: { type: 'message', message: bad } },
    { confirmations: [{ key: 'rule', name: 'Rule', match: 'all', conditions: [], confirmation: { type: 'message', message: bad } }] },
    { notifications: [{ key: 'owner', enabled: true, to: ['owner@example.test'], subject: bad, body: 'Response' }] },
    { notifications: [{ key: 'owner', enabled: false, to: ['owner@example.test'], subject: 'Response', body: bad }] },
  ]) assert.throws(() => updateFormInput({ ...base, ...extension }), InvalidFormInputError);
  assert.throws(() => updateFormInput({ ...base, confirmation_message: '{{ field("name") }}', schema: { ...base.schema, groups: [createFieldGroupDefinition({ key: 'page', label: 'Page', fields: [createFieldDefinition({ key: 'name', label: 'Name', input: { remove_field: true } })] })] } }), InvalidFormInputError);
});

test('validates the bounded honeypot setting and submission trap value', () => {
  const base = { opens_at: null, closes_at: null, response_limit: null, name: 'Spam', status: 'draft', description: '', submit_label: 'Submit', confirmation_message: 'Received.', revision, schema: { context_key: 'form', schema_key: 'spam', revision, groups: [] } };
  assert.deepEqual(updateFormInput({ ...base, spam_protection: { honeypot: true } }).spam_protection, { honeypot: true });
  assert.throws(() => updateFormInput({ ...base, spam_protection: { honeypot: 'yes' } }), InvalidFormInputError);
  assert.deepEqual(submitFormInput({ revision, answers: [], honeypot: 'bot' }).honeypot, 'bot');
  assert.throws(() => submitFormInput({ revision, answers: [], honeypot: 'x'.repeat(201) }), InvalidFormInputError);
});

test('creates a Form from a required native command and normalized bounded name', () => {
  const command_key=createFormCreationCommandKey();
  assert.deepEqual(createFormInput({ name: 'Event registration',command_key }), {
    name: 'Event registration',
    command_key,
  });
  assert.deepEqual(createFormInput({name:' Event registration ',command_key}),{name:'Event registration',command_key});
  assert.throws(()=>createFormInput({name:'Event registration'}),InvalidFormInputError);
  assert.throws(() => createFormInput({ name: 'Event registration',command_key, form_type: 'pdf' }), InvalidFormInputError);
});

test('validates the complete revisioned Form replacement contract', () => {
  const input = updateFormInput({ opens_at: null, closes_at: null, response_limit: null,
    name: 'Event registration',
    status: 'published',
    description: 'Register for the annual event.',
    submit_label: 'Register',
    confirmation_message: 'Your registration has been received.',
    revision,
    schema: {
      context_key: 'form', schema_key: 'form-example', revision, groups: [],
    },
  });
  assert.equal(input.status, 'published');
  assert.equal(input.submit_label, 'Register');
  assert.deepEqual(input.schema.groups, []);
});

test('validates confirmation modes and rejects mode-specific fields', () => {
  const base = { opens_at: null, closes_at: null, response_limit: null,
    name: 'Event registration', status: 'draft' as const, description: '', submit_label: 'Register',
    confirmation_message: 'Received.', revision, schema: { context_key: 'form', schema_key: 'form-example', revision, groups: [] },
  };
  assert.equal(updateFormInput({ ...base, confirmation: { type: 'page', message: 'Continue', page: '/thanks' } }).confirmation?.type, 'page');
  assert.equal(updateFormInput({ ...base, confirmation: { type: 'redirect', message: 'Continue', url: 'https://example.test/thanks' } }).confirmation?.type, 'redirect');
  assert.throws(() => updateFormInput({ ...base, confirmation: { type: 'page', message: 'Continue' } }), InvalidFormInputError);
  assert.throws(() => updateFormInput({ ...base, confirmation: { type: 'message', message: 'Continue', url: 'https://example.test' } }), InvalidFormInputError);
  assert.throws(() => updateFormInput({ ...base, confirmation: { type: 'page', message: 'Continue', page: 'https://example.test' } }), InvalidFormInputError);
  assert.throws(() => updateFormInput({ ...base, confirmation: { type: 'page', message: 'Continue', page: '/\\example.test' } }), InvalidFormInputError);
  assert.throws(() => updateFormInput({ ...base, confirmation: { type: 'redirect', message: 'Continue', url: 'javascript:alert(1)' } }), InvalidFormInputError);
});

test('bounds notification definitions and recipient lists', () => {
  const base = { opens_at: null, closes_at: null, response_limit: null,
    name: 'Event registration', status: 'draft' as const, description: '', submit_label: 'Register',
    confirmation_message: 'Received.', revision, schema: { context_key: 'form', schema_key: 'form-example', revision, groups: [] },
  };
  const result = updateFormInput({ ...base, notifications: [{ key: 'owner-email', enabled: true, to: ['owner@example.test'], subject: 'New response', body: 'A response was received.' }] });
  assert.equal(result.notifications?.[0]?.key, 'owner-email');
  assert.throws(() => updateFormInput({ ...base, notifications: [{ key: 'owner-email', enabled: true, to: [], subject: 'New response', body: 'A response was received.' }] }), InvalidFormInputError);
  assert.throws(() => updateFormInput({ ...base, notifications: [{ key: 'owner-email', enabled: true, to: ['owner@example.test'], subject: 'New response', body: 'A response was received.', extra: true }] }), InvalidFormInputError);
});

test('validates ordered conditional confirmations with bounded field conditions', () => {
  const base = { opens_at: null, closes_at: null, response_limit: null,
    name: 'Event registration', status: 'draft' as const, description: '', submit_label: 'Register',
    confirmation_message: 'Received.', revision, schema: { context_key: 'form', schema_key: 'form-example', revision, groups: [createFieldGroupDefinition({ key: 'main', label: 'Main', fields: [createFieldDefinition({ key: 'membership', label: 'Membership' })] })] },
  };
  const result = updateFormInput({ ...base, confirmations: [{ key: 'vip', name: 'VIP', match: 'all', conditions: [{ field_key: 'membership', operator: 'equals', value: 'vip' }], confirmation: { type: 'message', message: 'Welcome VIP' } }] });
  assert.equal(result.confirmations?.[0]?.conditions[0]?.operator, 'equals');
  const rule = result.confirmations![0]!;
  assert.throws(() => updateFormInput({ ...base, confirmations: [rule, rule] }), InvalidFormInputError);
  assert.throws(() => updateFormInput({ ...base, confirmations: [{ ...rule, conditions: [{ field_key: 'removed', operator: 'is_empty' }] }] }), InvalidFormInputError);
  assert.throws(() => updateFormInput({ ...base, confirmations: [{ ...rule, conditions: [{ field_key: 'membership', operator: 'is_empty', value: 'vip' }] }] }), InvalidFormInputError);
  assert.throws(() => updateFormInput({ ...base, confirmations: [{ ...rule, conditions: Array.from({ length: 21 }, () => rule.conditions[0]) }] }), InvalidFormInputError);
  assert.throws(() => updateFormInput({ ...base, confirmations: [{ key: 'bad', name: 'Bad', match: 'all', conditions: [{ field_key: 'membership', operator: 'equals' }], confirmation: { type: 'message', message: 'No' } }] }), InvalidFormInputError);
});

test('allows zero to 500 unique answers and keeps idempotency outside the JSON body', () => {
  assert.deepEqual(submitFormInput({
    revision,
    answers: [{ field_key: 'email', occurrence_path: [], value: 'member@example.test' }],
  }), {
    revision,
    answers: [{ field_key: 'email', occurrence_path: [], value: 'member@example.test' }],
  });
  assert.deepEqual(submitFormInput({ revision, answers: [] }), { revision, answers: [] });
  assert.throws(() => submitFormInput({
    revision,
    answers: [
      { field_key: 'email', occurrence_path: [], value: 'one' },
      { field_key: 'email', occurrence_path: [], value: 'two' },
    ],
  }), InvalidFormInputError);
  assert.throws(() => submitFormInput({
    revision,
    submission_key: 'not-in-the-body',
    answers: [{ field_key: 'email', occurrence_path: [], value: 'one' }],
  }), InvalidFormInputError);

  assert.deepEqual(submitFormInput({
    revision,
    answers: [
      { field_key: 'email', occurrence_path: [occurrence], value: 'one' },
      { field_key: 'email', occurrence_path: ['550e8400-e29b-41d4-a716-446655440001'], value: 'two' },
    ],
  }).answers.map((answer) => answer.occurrence_path), [
    [occurrence],
    ['550e8400-e29b-41d4-a716-446655440001'],
  ]);
  assert.throws(() => submitFormInput({
    revision,
    answers: [{ field_key: 'email', occurrence_path: [occurrence.toUpperCase()], value: 'one' }],
  }), InvalidFormInputError);
});

test('normalizes a UUID idempotency header and bounds pagination', () => {
  assert.equal(
    submissionKey('550E8400-E29B-41D4-A716-446655440000'),
    '550e8400-e29b-41d4-a716-446655440000',
  );
  assert.deepEqual(formsPageInput(undefined, undefined), { limit: 20, offset: 0 });
  assert.throws(() => formsPageInput(101, 0), InvalidFormInputError);
  assert.deepEqual(formsPageInput(20, 0, 'member'), { limit: 20, offset: 0, search: 'member' });
  assert.throws(() => formsPageInput(20, 0, 'x'.repeat(201)), InvalidFormInputError);
});

test('normalizes bounded Form list filters without ignoring status or search', () => {
  assert.deepEqual(formsListInput({ status: 'published', search: 'Event_2026', limit: 40, offset: 80 }), {
    status: 'published', search: 'Event_2026', limit: 40, offset: 80,
  });
  assert.throws(() => formsListInput({ status: 'deleted' }), InvalidFormInputError);
  assert.throws(() => formsListInput({ unknown: true }), InvalidFormInputError);
});


test('notification destinations reuse Core normalization and reject duplicate identities', () => {
  const notice = { key: 'owner', enabled: true, to: ['Owner@EXAMPLE.TEST'], subject: 'Response', body: 'Stored.' };
  assert.deepEqual(notificationsInput([notice])[0]?.to, ['Owner@example.test']);
  assert.throws(() => notificationsInput([notice, notice]), InvalidFormInputError);
  assert.throws(() => notificationsInput([{ ...notice, subject: '   ' }]), InvalidFormInputError);
  assert.throws(() => notificationsInput([{ ...notice, to: ['bad-address'] }]), InvalidFormInputError);
  assert.throws(() => notificationsInput([{ ...notice, to: ['owner@example.test', 'owner@EXAMPLE.TEST'] }]), InvalidFormInputError);
});


test('conditional notifications validate bounded groups against the saved schema', () => {
  const notice = { key: 'owner', enabled: true, to: ['owner@example.test'], subject: 'Response', body: 'Stored.', condition: { match: 'all', conditions: [{ field_key: 'amount', operator: 'equals', value: '5' }] } };
  assert.deepEqual(notificationsInput([notice], new Set(['amount']))[0]?.condition, notice.condition);
  assert.throws(() => notificationsInput([notice], new Set()), InvalidFormInputError);
  assert.throws(() => notificationsInput([{ ...notice, condition: { ...notice.condition, match: 'none' } }]), InvalidFormInputError);
  assert.throws(() => notificationsInput([{ ...notice, condition: { ...notice.condition, conditions: Array(21).fill(notice.condition.conditions[0]) } }]), InvalidFormInputError);
  assert.throws(() => notificationsInput([{ ...notice, condition: { match: 'all', conditions: [{ field_key: 'amount', operator: 'is_empty', value: 'stale' }] } }]), InvalidFormInputError);
  assert.throws(() => notificationsInput([{ ...notice, condition: { ...notice.condition, extra: true } }]), InvalidFormInputError);
  const base = { opens_at: null, closes_at: null, response_limit: null,  name: 'Example', status: 'draft', description: '', submit_label: 'Submit', confirmation_message: 'Received.', revision, schema: { context_key: 'form', schema_key: 'form', revision, groups: [] }, notifications: [notice] };
  assert.throws(() => updateFormInput(base), InvalidFormInputError);
  const field = createFieldDefinition({ key: 'amount', label: 'Amount' });
  assert.equal(updateFormInput({ ...base, schema: { ...base.schema, groups: [createFieldGroupDefinition({ key: 'page', label: 'Page', fields: [field] })] } }).notifications?.[0]?.condition?.match, 'all');
  assert.throws(() => updateFormInput({ ...base, schema: { ...base.schema, groups: [createFieldGroupDefinition({ key: 'page', label: 'Page', fields: [{ ...field, input: { ...field.input, remove_field: true } }] })] } }), InvalidFormInputError);
});
