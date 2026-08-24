import assert from 'node:assert/strict';
import test from 'node:test';
import type { FieldDefinition, FieldSchemaDefinition } from './types.ts';
import {
  assertFieldSubmissionSchemaSupported,
  InvalidFieldSubmissionError,
  processFieldSubmission,
} from './submission.ts';

function field(
  key: string,
  overrides: Partial<FieldDefinition> = {},
): FieldDefinition {
  return {
    id: key === 'name' ? '11' : undefined,
    key,
    field_type: 'text',
    value_kind: 'text',
    sort_order: 0,
    general: {
      label: key,
      render_type: 'text_input',
      description: '',
      placeholder: '',
      description_placement: 'after',
      size: 'medium',
      label_visibility: 'visible',
      width: 12,
      break_before: false,
    },
    input: {
      required: false,
      mask: '',
      read_only: false,
      password: false,
      edit_lock: 'none',
      redact: false,
      moderation: false,
      remove_field: false,
    },
    conditions: [],
    visibility: [],
    ...overrides,
  };
}

function schema(fields: readonly FieldDefinition[]): FieldSchemaDefinition {
  return {
    context_key: 'form',
    schema_key: 'submission-test',
    revision: 'A'.repeat(43),
    groups: [{
      key: 'submission',
      label: 'Submission',
      description: '',
      sort_order: 0,
      groups: [],
      fields: [...fields],
    }],
  };
}

function issues(error: unknown) {
  assert.ok(error instanceof InvalidFieldSubmissionError);
  return error.issues;
}

test('normalizes supported scalar, option, checkbox, and timestamp values in schema order', () => {
  const fields = [
    field('name', { input: { ...field('x').input, required: true } }),
    field('count', { field_type: 'number', value_kind: 'integer' }),
    field('amount', { field_type: 'number', value_kind: 'decimal' }),
    field('choice', {
      field_type: 'select',
      options: { type: 'entries', entries: [{ value: 'yes', label: 'Yes' }] },
    }),
    field('topics', {
      field_type: 'checkbox',
      value_kind: 'json',
      options: { type: 'entries', entries: [{ value: 'news', label: 'News' }] },
    }),
    field('active', { field_type: 'toggle', value_kind: 'boolean' }),
    field('day', { field_type: 'date', value_kind: 'timestamp' }),
  ];

  assert.deepEqual(processFieldSubmission(schema(fields), [
    { field_key: 'day', value: '2026-08-22' },
    { field_key: 'name', value: '  Hameem  ' },
    { field_key: 'count', value: '000' },
    { field_key: 'amount', value: '-12.3400' },
    { field_key: 'choice', value: 'yes' },
    { field_key: 'topics', value: ['news'] },
    { field_key: 'active', value: false },
  ]), [
    { field_id: '11', field_key: 'name', value_kind: 'text', value: 'Hameem' },
    { field_key: 'count', value_kind: 'integer', value: '0' },
    { field_key: 'amount', value_kind: 'decimal', value: '-12.34' },
    { field_key: 'choice', value_kind: 'text', value: 'yes' },
    { field_key: 'topics', value_kind: 'json', value: ['news'] },
    { field_key: 'active', value_kind: 'boolean', value: false },
    { field_key: 'day', value_kind: 'timestamp', value: '2026-08-22T00:00:00.000Z' },
  ]);
});

test('rejects malformed, duplicate, unknown, missing required, and invalid option answers', () => {
  const fields = [
    field('name', { input: { ...field('x').input, required: true } }),
    field('choice', {
      field_type: 'radio',
      options: { type: 'entries', entries: [{ value: 'yes', label: 'Yes' }] },
    }),
  ];

  assert.throws(() => processFieldSubmission(schema(fields), [
    { field_key: 'choice', value: 'no' },
    { field_key: 'choice', value: 'yes' },
    { field_key: 'unknown', value: 'value' },
  ]), (error) => {
    const result = issues(error);
    assert.ok(result.some((issue) => issue.code === 'invalid_value' && issue.field_key === 'choice'));
    assert.ok(result.some((issue) => issue.code === 'duplicate_field' && issue.field_key === 'choice'));
    assert.ok(result.some((issue) => issue.code === 'unknown_field' && issue.field_key === 'unknown'));
    assert.ok(result.some((issue) => issue.code === 'missing_required' && issue.field_key === 'name'));
    return true;
  });
});

test('evaluates conditional required and read-only rules from normalized values', () => {
  const fields = [
    field('attending', { field_type: 'toggle', value_kind: 'boolean' }),
    field('guest_name', {
      conditions: [{
        key: 'when_attending',
        match: 'all',
        rules: [{ field_key: 'attending', operator: 'equals', value: true }],
        impacts: [{ setting: 'input.required', value: true }],
      }],
    }),
    field('internal', { input: { ...field('x').input, read_only: true } }),
  ];

  assert.throws(() => processFieldSubmission(schema(fields), [
    { field_key: 'attending', value: true },
    { field_key: 'internal', value: 'injected' },
  ]), (error) => {
    const result = issues(error);
    assert.ok(result.some((issue) => issue.code === 'missing_required' && issue.field_key === 'guest_name'));
    assert.ok(result.some((issue) => issue.code === 'read_only_field' && issue.field_key === 'internal'));
    return true;
  });
});

test('applies role and user membership visibility rules before accepting answers', () => {
  const privateField = field('private_note', {
    visibility: [{ audience: 'role', values: ['admin'], access: 'hidden' }],
  });
  assert.throws(
    () => processFieldSubmission(
      schema([privateField]),
      [{ field_key: 'private_note', value: 'secret' }],
      { audience: { roles: ['admin'], member_types: [], user_memberships: [] } },
    ),
    (error) => issues(error).some((issue) => issue.code === 'read_only_field' && issue.field_key === 'private_note'),
  );
});

test('applies trusted defaults and conditional value impacts before required checks', () => {
  const status = field('status');
  const name = field('name', {
    input: { ...field('name').input, required: true },
    default: { type: 'custom', value: 'Member' },
    conditions: [{
      key: 'derived_name',
      match: 'all',
      rules: [{ field_key: 'status', operator: 'equals', value: 'active' }],
      impacts: [{ setting: 'display.value', value: 'Active member' }],
    }],
  });
  assert.deepEqual(
    processFieldSubmission(schema([status, name]), [{ field_key: 'status', value: 'active' }]),
    [
      { field_key: 'status', value_kind: 'text', value: 'active' },
      { field_id: '11', field_key: 'name', value_kind: 'text', value: 'Active member' },
    ],
  );
  assert.equal(
    processFieldSubmission(schema([status, name]), [
      { field_key: 'status', value: 'active' },
      { field_key: 'name', value: 'Injected' },
    ])[1]?.value,
    'Active member',
  );
});

test('treats an empty required checkbox as missing', () => {
  const required = field('topics', {
    field_type: 'checkbox',
    value_kind: 'json',
    input: { ...field('x').input, required: true },
    options: { type: 'entries', entries: [{ value: 'news', label: 'News' }] },
  });
  assert.throws(
    () => processFieldSubmission(schema([required]), [{ field_key: 'topics', value: [] }]),
    (error) => issues(error).some((issue) => issue.code === 'missing_required'),
  );
});

test('fails closed for file, password, hidden, dynamic, visible-audience, and mismatched definitions', () => {
  const fields = [
    field('upload', { field_type: 'file' }),
    field('secret', { field_type: 'password' }),
    field('system', { field_type: 'hidden' }),
    field('dynamic', {
      field_type: 'select',
      options: { type: 'query', query: { resource: 'users', label_field: 'name', value_field: 'id' } },
    }),
    field('wrong_kind', { field_type: 'toggle', value_kind: 'text' }),
  ];

  assert.throws(() => processFieldSubmission(schema(fields), []), (error) => {
    assert.deepEqual(issues(error).map((issue) => issue.field_key), [
      'upload', 'secret', 'system', 'dynamic', 'wrong_kind',
    ]);
    return true;
  });
});

test('rejects unsafe numeric, timestamp, phone, URL, checkbox, and payload bounds', () => {
  const fields = [
    field('integer', { field_type: 'number', value_kind: 'integer' }),
    field('datetime', { field_type: 'datetime', value_kind: 'timestamp' }),
    field('phone', { field_type: 'phone' }),
    field('url', { field_type: 'url' }),
    field('topics', {
      field_type: 'checkbox', value_kind: 'json',
      options: { type: 'entries', entries: [{ value: 'news', label: 'News' }] },
    }),
  ];
  assert.throws(() => processFieldSubmission(schema(fields), [
    { field_key: 'integer', value: '9223372036854775808' },
    { field_key: 'datetime', value: '2026-02-30T10:00:00Z' },
    { field_key: 'phone', value: '01234' },
    { field_key: 'url', value: 'javascript:alert(1)' },
    { field_key: 'topics', value: ['news', 'news'] },
  ]), (error) => {
    assert.equal(issues(error).filter((issue) => issue.code === 'invalid_value').length, 5);
    return true;
  });

  assert.throws(
    () => processFieldSubmission(schema([]), Array.from({ length: 501 }, () => ({ field_key: 'x', value: 'x' }))),
    InvalidFieldSubmissionError,
  );
  assert.throws(
    () => processFieldSubmission(schema([field('name')]), [{ field_key: 'name', value: 'x'.repeat(257 * 1024) }]),
    InvalidFieldSubmissionError,
  );
});

test('accepts only durable answerable schemas for publishing', () => {
  assert.doesNotThrow(() => assertFieldSubmissionSchemaSupported(schema([field('name')])));
  assert.throws(
    () => assertFieldSubmissionSchemaSupported(schema([])),
    InvalidFieldSubmissionError,
  );
  assert.throws(
    () => assertFieldSubmissionSchemaSupported(schema([
      field('upload', {
        id: '12',
        field_type: 'file',
        value_kind: 'text',
        general: { ...field('upload').general, render_type: 'file_upload' },
      }),
    ])),
    InvalidFieldSubmissionError,
  );
});
