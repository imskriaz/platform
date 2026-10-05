import assert from 'node:assert/strict';
import test from 'node:test';
import type { FieldDefinition, FieldSchemaDefinition } from './types.ts';
import {
  assertFieldSubmissionSchemaSupported,
  fieldSubmissionSchemaIssues,
  InvalidFieldSubmissionError,
  processFieldSubmission,
  recoverFieldSubmission,
  fieldSubmissionProvenance,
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

function answer(fieldKey: string, value: unknown, occurrencePath: string[] = []) {
  return { field_key: fieldKey, occurrence_path: occurrencePath, value };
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
    field('day', { field_type: 'date', value_kind: 'text' }),
  ];

  assert.deepEqual(processFieldSubmission(schema(fields), [
    answer('day', '2026-08-22'),
    answer('name', '  Hameem  '),
    answer('count', '000'),
    answer('amount', '-12.3400'),
    answer('choice', 'yes'),
    answer('topics', ['news']),
    answer('active', false),
  ]), [
    { field_id: '11', field_key: 'name', occurrence_path: [], value_kind: 'text', value: 'Hameem' },
    { field_key: 'count', occurrence_path: [], value_kind: 'integer', value: '0' },
    { field_key: 'amount', occurrence_path: [], value_kind: 'decimal', value: '-12.34' },
    { field_key: 'choice', occurrence_path: [], value_kind: 'text', value: 'yes' },
    { field_key: 'topics', occurrence_path: [], value_kind: 'json', value: ['news'] },
    { field_key: 'active', occurrence_path: [], value_kind: 'boolean', value: false },
    { field_key: 'day', occurrence_path: [], value_kind: 'text', value: '2026-08-22' },
  ]);
});

test('returns publish issues without changing the throwing runtime contract', () => {
  const unsupported = schema([field('upload', {
    field_type: 'file',
    value_kind: 'json',
    general: { ...field('upload').general, render_type: 'file_upload' },
  })]);
  assert.deepEqual(fieldSubmissionSchemaIssues(unsupported), [
    { code: 'unsupported_field', field_key: 'upload' },
  ]);
  assert.throws(() => assertFieldSubmissionSchemaSupported(unsupported), InvalidFieldSubmissionError);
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
    answer('choice', 'no'),
    answer('choice', 'yes'),
    answer('unknown', 'value'),
  ]), (error) => {
    const result = issues(error);
    assert.ok(result.some((issue) => issue.code === 'invalid_value' && issue.field_key === 'choice'));
    assert.ok(result.some((issue) => issue.code === 'duplicate_field' && issue.field_key === 'choice'));
    assert.ok(result.some((issue) => issue.code === 'unknown_field' && issue.field_key === 'unknown'));
    assert.ok(result.some((issue) => issue.code === 'missing_required' && issue.field_key === 'name'));
    return true;
  });
});

test('accepts incomplete drafts while preserving value and visibility validation', () => {
  const required = field('name', { input: { ...field('x').input, required: true } });
  const optional = field('note');
  const draft = processFieldSubmission(schema([required, optional]), [], { partial: true });
  assert.deepEqual(draft, []);
  assert.throws(
    () => processFieldSubmission(schema([required]), [answer('name', 7)], { partial: true }),
    (error) => error instanceof InvalidFieldSubmissionError && issues(error).some((issue) => issue.code === 'invalid_value'),
  );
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
    answer('attending', true),
    answer('internal', 'injected'),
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
      [answer('private_note', 'secret')],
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
    processFieldSubmission(schema([status, name]), [answer('status', 'active')]),
    [
      { field_key: 'status', occurrence_path: [], value_kind: 'text', value: 'active' },
      { field_id: '11', field_key: 'name', occurrence_path: [], value_kind: 'text', value: 'Active member' },
    ],
  );
  assert.equal(
    processFieldSubmission(schema([status, name]), [
      answer('status', 'active'),
      answer('name', 'Injected'),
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
    () => processFieldSubmission(schema([required]), [answer('topics', [])]),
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
    answer('integer', '9223372036854775808'),
    answer('datetime', '2026-02-30T10:00:00Z'),
    answer('phone', '01234'),
    answer('url', 'javascript:alert(1)'),
    answer('topics', ['news', 'news']),
  ]), (error) => {
    assert.equal(issues(error).filter((issue) => issue.code === 'invalid_value').length, 5);
    return true;
  });

  assert.throws(
    () => processFieldSubmission(schema([]), Array.from({ length: 501 }, () => answer('x', 'x'))),
    InvalidFieldSubmissionError,
  );
  assert.throws(
    () => processFieldSubmission(schema([field('name')]), [answer('name', 'x'.repeat(257 * 1024))]),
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

test('accepts repeated fields by stable occurrence path and rejects duplicate occurrences', () => {
  const first = '550e8400-e29b-41d4-a716-446655440000';
  const second = '550e8400-e29b-41d4-a716-446655440001';
  const aliases = field('alias', {
    repeat: { minimum_items: 2, initial_items: 2, maximum_items: 3 },
  });
  assert.deepEqual(processFieldSubmission(schema([aliases]), [
    answer('alias', 'First', [first]),
    answer('alias', 'Second', [second]),
  ]), [
    { field_key: 'alias', occurrence_path: [first], value_kind: 'text', value: 'First' },
    { field_key: 'alias', occurrence_path: [second], value_kind: 'text', value: 'Second' },
  ]);

  assert.throws(() => processFieldSubmission(schema([aliases]), [
    answer('alias', 'First', [first]),
    answer('alias', 'Duplicate', [first]),
  ]), (error) => {
    const result = issues(error);
    assert.ok(result.some((issue) => issue.code === 'duplicate_field'));
    assert.ok(result.some((issue) => issue.code === 'invalid_repeat'));
    return true;
  });
});

test('evaluates required conditions within each repeated Container occurrence', () => {
  const first = '550e8400-e29b-41d4-a716-446655440000';
  const second = '550e8400-e29b-41d4-a716-446655440001';
  const repeatedSchema = schema([]);
  repeatedSchema.groups[0]!.groups.push({
    key: 'guests',
    label: 'Guests',
    description: '',
    sort_order: 0,
    repeat: { minimum_items: 1, initial_items: 1, maximum_items: 2 },
    groups: [],
    fields: [
      field('attending', { field_type: 'toggle', value_kind: 'boolean' }),
      field('guest_name', {
        conditions: [{
          key: 'required_when_attending',
          match: 'all',
          rules: [{ field_key: 'attending', operator: 'equals', value: true }],
          impacts: [{ setting: 'input.required', value: true }],
        }],
      }),
    ],
  });

  assert.throws(() => processFieldSubmission(repeatedSchema, [
    answer('attending', true, [first]),
    answer('attending', false, [second]),
  ]), (error) => {
    const missing = issues(error).find((issue) => issue.code === 'missing_required');
    assert.deepEqual(missing?.occurrence_path, [first]);
    return true;
  });
});

test('requires canonical occurrence paths with exact repeat depth and bounded cardinality', () => {
  const first = '550e8400-e29b-41d4-a716-446655440000';
  const aliases = field('alias', {
    repeat: { minimum_items: 1, initial_items: 1, maximum_items: 1 },
  });
  assert.throws(
    () => processFieldSubmission(schema([aliases]), [answer('alias', 'Missing path')]),
    (error) => issues(error).some((issue) => issue.code === 'invalid_answer'),
  );
  assert.throws(
    () => processFieldSubmission(schema([aliases]), [answer('alias', 'Uppercase', [first.toUpperCase()])]),
    (error) => issues(error).some((issue) => issue.code === 'invalid_answer'),
  );
  assert.throws(
    () => processFieldSubmission(schema([aliases]), [
      answer('alias', 'First', [first]),
      answer('alias', 'Second', ['550e8400-e29b-41d4-a716-446655440001']),
    ]),
    (error) => issues(error).some((issue) => issue.code === 'invalid_repeat'),
  );
});

test('rejects repeat configuration on Pages and occurrence depth beyond four', () => {
  const pageRepeat = schema([field('name')]);
  pageRepeat.groups[0]!.repeat = { minimum_items: 0, initial_items: 1, maximum_items: 2 };
  assert.throws(
    () => assertFieldSubmissionSchemaSupported(pageRepeat),
    (error) => issues(error).some((issue) => issue.code === 'invalid_repeat'),
  );

  const deeplyNested = schema([]);
  let parent = deeplyNested.groups[0]!;
  for (let index = 0; index < 4; index += 1) {
    const child = {
      key: `container_${index}`,
      label: `Container ${index}`,
      description: '',
      sort_order: index,
      repeat: { minimum_items: 0, initial_items: 0, maximum_items: 2 },
      groups: [],
      fields: [],
    };
    parent.groups.push(child);
    parent = child;
  }
  parent.fields.push(field('too_deep', {
    repeat: { minimum_items: 0, initial_items: 0, maximum_items: 2 },
  }));
  assert.throws(
    () => assertFieldSubmissionSchemaSupported(deeplyNested),
    (error) => issues(error).some((issue) => issue.field_key === 'too_deep'),
  );

  const emptyRequiredContainer = schema([field('name')]);
  emptyRequiredContainer.groups[0]!.groups.push({
    key: 'empty', label: 'Empty', description: '', sort_order: 0,
    repeat: { minimum_items: 1, initial_items: 1, maximum_items: 2 },
    groups: [], fields: [],
  });
  assert.throws(
    () => assertFieldSubmissionSchemaSupported(emptyRequiredContainer),
    (error) => issues(error).some((issue) => issue.code === 'invalid_repeat'),
  );
});

test('fails publishing when a condition references an ambiguous repeated field', () => {
  const repeatedSource = field('alias', {
    repeat: { minimum_items: 0, initial_items: 1, maximum_items: 3 },
  });
  const dependent = field('summary', {
    conditions: [{
      key: 'from_alias',
      match: 'all',
      rules: [{ field_key: 'alias', operator: 'not_equals', value: '' }],
      impacts: [{ setting: 'input.required', value: true }],
    }],
  });
  assert.throws(
    () => assertFieldSubmissionSchemaSupported(schema([repeatedSource, dependent])),
    (error) => issues(error).some((issue) => issue.field_key === 'summary'),
  );
});


test('partial responses omit required repeat minimums while keeping maximums and final validation', () => {
  const repeated = field('alias', {repeat:{minimum_items:2,initial_items:2,maximum_items:2}});
  const candidate = schema([repeated]);
  assert.deepEqual(processFieldSubmission(candidate,[],{partial:true}),[]);
  assert.throws(()=>processFieldSubmission(candidate,[]),(error)=>issues(error).some(issue=>issue.code==='invalid_repeat'));
  const one = [answer('alias','first',['550e8400-e29b-41d4-a716-446655440000'])];
  assert.equal(processFieldSubmission(candidate,one,{partial:true}).length,1);
  assert.throws(()=>processFieldSubmission(candidate,one),(error)=>issues(error).some(issue=>issue.code==='invalid_repeat'));
  const three = [...one,answer('alias','second',['550e8400-e29b-41d4-a716-446655440001']),answer('alias','third',['550e8400-e29b-41d4-a716-446655440002'])];
  assert.throws(()=>processFieldSubmission(candidate,three,{partial:true}),(error)=>issues(error).some(issue=>issue.code==='invalid_repeat'));
});

test('recovery keeps current valid answers and drops removed or invalid answers', () => {
  const current = schema([field('name'), field('email', { field_type: 'email' })]);
  const result = recoverFieldSubmission(current, [
    answer('name', ' Riaz '),
    answer('removed', 'old'),
    answer('email', 'bad'),
  ], { partial: true });
  assert.deepEqual(result.map((item) => [item.field_key, item.value]), [['name', 'Riaz']]);
});

test('provenance changes when a field type or repeat ancestry changes', () => {
  const first = schema([field('name')]);
  const changed = schema([field('name', { field_type: 'textarea' })]);
  assert.notEqual(fieldSubmissionProvenance(first).name, fieldSubmissionProvenance(changed).name);
});
