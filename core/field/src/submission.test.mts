import assert from 'node:assert/strict';
import test from 'node:test';
import type { FieldDefinition, FieldSchemaDefinition } from './types.ts';
import { createFieldDefinition } from './schema.ts';
import { validateFieldSchemaDefinition } from './validation.ts';
import {
  assertFieldSubmissionSchemaSupported,
  fieldSubmissionSchemaIssues,
  InvalidFieldSubmissionError,
  processFieldSubmission,
  recoverFieldSubmission,
  fieldSubmissionProvenance,
  fieldSubmissionLimits,
  fieldValueLockIdentity,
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

test('masks enforce conditional settings and normalize pasted answers on the server', () => {
  const code = field('name', { input: { ...field('name').input, mask: 'AA-999' } });
  assert.equal(processFieldSubmission(schema([code]), [answer('name', 'AB123')])[0]?.value, 'AB-123');
  assert.throws(() => processFieldSubmission(schema([code]), [answer('name', 'AB12')]));
  const conditional = field('name', { conditions: [{ key: 'mask', match: 'all', rules: [{ field_key: 'trigger', operator: 'is_not_empty' }], impacts: [{ setting: 'input.mask', value: '99-99' }] }] });
  assert.equal(processFieldSubmission(schema([conditional, field('trigger')]), [answer('name', '1234'), answer('trigger', 'yes')])[0]?.value, '12-34');
  assert.throws(() => processFieldSubmission(schema([conditional, field('trigger')]), [answer('name', 'oops'), answer('trigger', 'yes')]));
  const amount = createFieldDefinition({ key: 'amount', label: 'Amount', field_type: 'number', input: { mask: 'percentage' } });
  assert.throws(() => processFieldSubmission(schema([amount]), [answer('amount', '100.01')]));
});

test('active unsupported conditional policies fail publication and direct writes until disabled', () => {
  for (const setting of ['input.password', 'input.moderation'] as const) {
    const name = field('name', { conditions: [{ key: 'policy', match: 'all', rules: [{ field_key: 'name', operator: 'is_empty' }], impacts: [{ setting, value: true }] }] });
    assert.equal(fieldSubmissionSchemaIssues(schema([name]))[0]?.code, 'unsupported_field');
    assert.throws(() => processFieldSubmission(schema([name]), []));
    name.conditions[0]!.enabled = false;
    assert.deepEqual(fieldSubmissionSchemaIssues(schema([name])), []);
  }
});

test('first-save locks preserve omitted and identical values but reject changes and deletion', () => {
  const name = field('name', { input: { ...field('name').input, edit_lock: 'after_first_save' } });
  const previous = { field_id: '11', field_key: 'name', occurrence_path: [], value_kind: 'text' as const, value: 'Kept' };
  const persisted = { now: 2_000, first_saved: { [fieldValueLockIdentity('11', [])]: 1_000 }, answers: [previous] };
  const options = { capabilities: { edit_locks: true as const }, persisted };
  assert.deepEqual(processFieldSubmission(schema([name]), [], options), [previous]);
  assert.deepEqual(processFieldSubmission(schema([name]), [answer('name', 'Kept')], options), [previous]);
  for (const value of ['Changed', '', null]) assert.throws(() => processFieldSubmission(schema([name]), [answer('name', value)], options), (error) => issues(error).some((issue) => issue.code === 'read_only_field'));
  assert.throws(() => processFieldSubmission(schema([name]), [answer('name', 'Kept')], { capabilities: { edit_locks: true } }));
  assert.doesNotThrow(() => assertFieldSubmissionSchemaSupported(schema([name]), { capabilities: { edit_locks: true } }));
});

test('timed locks use the server boundary and tombstones cannot reset after clearing', () => {
  const name = field('name', { input: { ...field('name').input, edit_lock: 'timed', edit_lock_seconds: 1 } });
  const first_saved = { [fieldValueLockIdentity('11', [])]: 1_000 };
  const options = { capabilities: { edit_locks: true as const }, persisted: { now: 1_999, first_saved, answers: [] } };
  assert.equal(processFieldSubmission(schema([name]), [answer('name', 'Editable')], options)[0]?.value, 'Editable');
  options.persisted.now = 2_000;
  assert.throws(() => processFieldSubmission(schema([name]), [answer('name', 'Resurrected')], options));
  assert.deepEqual(processFieldSubmission(schema([name]), [], options), []);
});

test('independent repeated locks keep saved occurrences while allowing a new occurrence', () => {
  const first = '123e4567-e89b-12d3-a456-426614174000'; const second = '123e4567-e89b-12d3-a456-426614174001';
  const name = field('name', { repeat: { minimum_items: 0, initial_items: 1, maximum_items: 3 }, input: { ...field('name').input, edit_lock: 'after_first_save' } });
  const previous = { field_id: '11', field_key: 'name', occurrence_path: [first], value_kind: 'text' as const, value: 'First' };
  const options = { capabilities: { edit_locks: true as const }, persisted: { now: 2_000, first_saved: { [fieldValueLockIdentity('11', [first])]: 1_000 }, answers: [previous] } };
  const values = processFieldSubmission(schema([name]), [answer('name', 'Second', [second])], options);
  assert.equal(values.length, 2); assert.ok(values.some((value) => value.value === 'First')); assert.ok(values.some((value) => value.value === 'Second'));
  assert.throws(() => processFieldSubmission(schema([name]), [answer('name', 'Changed', [first])], options));
});

test('declared provider capabilities permit publication but never unresolved response values', () => {
  const name = createFieldDefinition({ key: 'name', label: 'Name', field_type: 'select', options: { type: 'query', provider_key: 'core.content', query: { resource: 'posts', label_field: 'label', value_field: 'value' } } });
  const capabilities = { dynamic_sources: true as const, suggestions: true as const };
  assert.deepEqual(fieldSubmissionSchemaIssues(schema([name]), { capabilities }), []);
  assert.throws(() => processFieldSubmission(schema([name]), [answer('name', '1')], { capabilities }));
});

test('delegate defaults evaluate chains deterministically and reject cycles or inaccessible sources', () => {
  const source = field('source', { default: { type: 'custom', value: 'Seed' } });
  const middle = field('middle', { default: { type: 'delegate', delegate_field_key: 'source' } });
  const last = field('last', { default: { type: 'delegate', delegate_field_key: 'middle' } });
  const result = processFieldSubmission(schema([last, middle, source]), []);
  assert.deepEqual(result.map((answer) => answer.value), ['Seed', 'Seed', 'Seed']);
  source.default = { type: 'delegate', delegate_field_key: 'last' };
  assert.throws(() => processFieldSubmission(schema([last, middle, source]), []));
  source.default = { type: 'custom', value: 'Private' }; source.input.redact = true;
  assert.deepEqual(processFieldSubmission(schema([middle, source]), []), []);
});

test('delegate defaults stay within each repeated group and never invent an occurrence', () => {
  const first = '123e4567-e89b-12d3-a456-426614174000'; const second = '123e4567-e89b-12d3-a456-426614174001';
  const source = field('source'); const target = field('target', { default: { type: 'delegate', delegate_field_key: 'source' } });
  const definition = schema([]);
  definition.groups[0]!.groups.push({ key: 'rows', label: 'Rows', description: '', sort_order: 0, repeat: { minimum_items: 0, initial_items: 1, maximum_items: 3 }, groups: [], fields: [target, source] });
  const result = processFieldSubmission(definition, [answer('source', 'First', [first]), answer('source', 'Second', [second])]);
  assert.deepEqual(result.filter((value) => value.field_key === 'target').map((value) => value.value), ['First', 'Second']);
  assert.deepEqual(processFieldSubmission(definition, []), []);
  const outside = field('outside', { default: { type: 'delegate', delegate_field_key: 'source' } });
  definition.groups[0]!.fields.push(outside);
  assert.equal(fieldSubmissionSchemaIssues(definition).some((issue) => issue.field_key === 'outside'), true);
});

test('retained disabled sources and conditions do not block or alter submissions', () => {
  const name = field('name', {
    default: { type: 'query', enabled: false, provider_key: 'core.users', query: { resource: 'users', label_field: 'name', value_field: 'id' } },
    conditions: [{ key: 'replace', enabled: false, match: 'all', rules: [{ field_key: 'trigger', operator: 'equals', value: 'yes' }], impacts: [{ setting: 'display.value', value: 'Replaced' }, { setting: 'input.required', value: true }] }],
    suggestions: { enabled: false, mode: 'auto_fill', source: { type: 'entries', entries: [] }, mappings: [{ source_field: 'name', target_field_key: 'trigger', enabled: false }] },
  });
  const definition = validateFieldSchemaDefinition(schema([name, field('trigger')]));
  assert.deepEqual(fieldSubmissionSchemaIssues(definition), []);
  assert.deepEqual(processFieldSubmission(definition, []), []);
  const result = processFieldSubmission(definition, [answer('name', 'Authored'), answer('trigger', 'yes')], { default_records: { name: [{ id: 'Ignored' }] } });
  assert.equal(result.find((item) => item.field_key === 'name')?.value, 'Authored');
  assert.equal(fieldSubmissionSchemaIssues(schema([{ ...name, default: { ...name.default!, enabled: true } }, field('trigger')]))[0]?.code, 'unsupported_field');
  name.suggestions!.enabled = true;
  assert.equal(fieldSubmissionSchemaIssues(schema([name, field('trigger')]))[0]?.code, 'unsupported_field');
  name.suggestions!.source.enabled = false;
  assert.deepEqual(fieldSubmissionSchemaIssues(schema([name, field('trigger')])), []);
});

test('disabled file defaults and value impacts remain inert with the file capability', () => {
  const upload = createFieldDefinition({ key: 'attachment', label: 'Attachment', field_type: 'file',
    default: { type: 'custom', value: ['019a20d3-1000-7000-8000-000000000002'], enabled: false },
    conditions: [{ key: 'replace', enabled: false, match: 'all', rules: [{ field_key: 'trigger', operator: 'is_empty' }], impacts: [{ setting: 'display.value', value: [] }] }],
  });
  const definition = validateFieldSchemaDefinition(schema([upload, field('trigger')]));
  const options = { capabilities: { files: true as const } };
  const command = '019a20d3-1000-7000-8000-000000000001';
  assert.deepEqual(fieldSubmissionSchemaIssues(definition, options), []);
  assert.deepEqual(processFieldSubmission(definition, [], options), []);
  assert.deepEqual(processFieldSubmission(definition, [answer('attachment', [command])], options)[0]?.value, [command]);
});

test('disabled conditions ignore unsupported repeat references until re-enabled', () => {
  const source = field('source', { repeat: { minimum_items: 0, initial_items: 1, maximum_items: 3 } });
  const target = field('target', { conditions: [{ key: 'require', enabled: false, match: 'all', rules: [{ field_key: 'source', operator: 'is_not_empty' }], impacts: [{ setting: 'input.required', value: true }] }] });
  const definition = validateFieldSchemaDefinition(schema([source, target]));
  assert.deepEqual(fieldSubmissionSchemaIssues(definition), []);
  assert.deepEqual(processFieldSubmission(definition, []), []);
  target.conditions[0]!.enabled = true;
  assert.equal(fieldSubmissionSchemaIssues(schema([source, target]))[0]?.code, 'unsupported_field');
  target.conditions_enabled = false;
  assert.deepEqual(fieldSubmissionSchemaIssues(schema([source, target])), []);
  assert.deepEqual(processFieldSubmission(schema([source, target]), []), []);
});

test('a paused condition master switch prevents value and file impacts until resumed', () => {
  const target = field('target', { conditions_enabled: false, conditions: [
    { key: 'replace', match: 'all', rules: [{ field_key: 'trigger', operator: 'is_empty' }], impacts: [{ setting: 'display.value', value: 'Replaced' }] },
  ] });
  const definition = validateFieldSchemaDefinition(schema([target, field('trigger')]));
  assert.deepEqual(processFieldSubmission(definition, []), []);
  assert.equal(processFieldSubmission(definition, [answer('target', 'Original')])[0]?.value, 'Original');
  const upload = createFieldDefinition({ key: 'attachment', label: 'Attachment', field_type: 'file', conditions_enabled: false, conditions: target.conditions });
  assert.deepEqual(fieldSubmissionSchemaIssues(schema([upload, field('trigger')]), { capabilities: { files: true } }), []);
  upload.conditions_enabled = true;
  assert.equal(fieldSubmissionSchemaIssues(schema([upload, field('trigger')]), { capabilities: { files: true } })[0]?.code, 'unsupported_field');
});

test('private file commands require a consumer capability and canonical single-file values', () => {
  const upload = createFieldDefinition({ key: 'attachment', label: 'Attachment', field_type: 'file' });
  const definition = schema([upload]);
  const command = '019a20d3-1000-7000-8000-000000000001';
  const options = { capabilities: { files: true as const } };
  assert.deepEqual(fieldSubmissionSchemaIssues(definition), [{ code: 'unsupported_field', field_key: 'attachment' }]);
  assert.throws(() => assertFieldSubmissionSchemaSupported(definition), InvalidFieldSubmissionError);
  assert.throws(() => processFieldSubmission(definition, [answer('attachment', [command])]), InvalidFieldSubmissionError);
  assert.throws(() => recoverFieldSubmission(definition, [answer('attachment', [command])]), InvalidFieldSubmissionError);
  assert.deepEqual(fieldSubmissionSchemaIssues(definition, options), []);
  assert.doesNotThrow(() => assertFieldSubmissionSchemaSupported(definition, options));
  assert.deepEqual(processFieldSubmission(definition, [answer('attachment', [command])], options), [
    { field_key: 'attachment', occurrence_path: [], value_kind: 'json', value: [command] },
  ]);
  assert.deepEqual(processFieldSubmission(definition, [answer('attachment', [])], options), []);
  for (const value of [command, [command, command], [command.toUpperCase()], ['550e8400-e29b-41d4-a716-446655440000'],
    ['019a20d3-1000-7000-0000-000000000001'], [' ' + command], [7], [{}]]) {
    assert.throws(() => processFieldSubmission(definition, [answer('attachment', value)], options),
      (error) => issues(error).some((issue) => issue.code === 'invalid_value'));
    assert.deepEqual(recoverFieldSubmission(definition, [answer('attachment', value)], options), []);
  }
  assert.deepEqual(recoverFieldSubmission(definition, [answer('attachment', [command])], options)[0]?.value, [command]);
  const required = schema([{ ...upload, input: { ...upload.input, required: true } }]);
  assert.throws(() => processFieldSubmission(required, [answer('attachment', [])], options),
    (error) => issues(error).some((issue) => issue.code === 'missing_required'));
  assert.deepEqual(processFieldSubmission(required, [], { ...options, partial: true }), []);
  for (const unsupported of [
    { ...upload, value_kind: 'text' as const },
    { ...upload, options: { type: 'entries' as const, entries: [{ value: command, label: 'File' }] } },
    { ...upload, default: { type: 'custom' as const, value: [command] } },
    { ...upload, default: { type: 'delegate' as const } },
    { ...upload, input: { ...upload.input, password: true } },
    { ...upload, input: { ...upload.input, moderation: true } },
    { ...upload, conditions: [{ key: 'replace', match: 'all' as const,
      rules: [{ field_key: upload.key, operator: 'contains' as const, value: command }],
      impacts: [{ setting: 'display.value' as const, value: [command] }] }] },
  ]) {
    assert.deepEqual(fieldSubmissionSchemaIssues(schema([unsupported]), options), [{ code: 'unsupported_field', field_key: 'attachment' }]);
  }
});

test('file commands preserve repeat occurrence checks, requiredness and recovery', () => {
  const upload = createFieldDefinition({ key: 'attachment', label: 'Attachment', field_type: 'file',
    repeat: { minimum_items: 1, initial_items: 1, maximum_items: 2 }, input: { required: true } });
  const definition = schema([upload]);
  const command = '019a20d3-1000-7000-8000-000000000001';
  const other = '019a20d3-1000-7000-8000-000000000002';
  const first = '550e8400-e29b-41d4-a716-446655440000';
  const second = '550e8400-e29b-41d4-a716-446655440001';
  const options = { capabilities: { files: true as const } };
  const accepted = [answer('attachment', [command], [first]), answer('attachment', [other], [second])];
  assert.deepEqual(processFieldSubmission(definition, accepted, options).map((entry) => entry.occurrence_path), [[first], [second]]);
  assert.throws(() => processFieldSubmission(definition, [answer('attachment', [command])], options),
    (error) => issues(error).some((issue) => issue.code === 'invalid_answer'));
  assert.throws(() => processFieldSubmission(definition, [accepted[0], accepted[0]], options),
    (error) => issues(error).some((issue) => issue.code === 'duplicate_field'));
  assert.throws(() => processFieldSubmission(definition, [answer('attachment', [], [first])], options),
    (error) => issues(error).some((issue) => issue.code === 'missing_required'));
  assert.deepEqual(recoverFieldSubmission(definition, [accepted[0], answer('attachment', ['invalid'], [second])], options)
    .map((entry) => entry.occurrence_path), [[first]]);
  assert.notEqual(fieldSubmissionProvenance(definition).attachment,
    fieldSubmissionProvenance(schema([{ ...upload, field_type: 'checkbox' }])).attachment);
});

test('month accepts only canonical bounded year-month values through submit, defaults and recovery', () => {
  const month = createFieldDefinition({ key: 'started', label: 'Started', field_type: 'month' });
  const definition = schema([month]);
  assertFieldSubmissionSchemaSupported(definition);
  for (const value of [fieldSubmissionLimits.monthMinimum, '0099-12', '2026-02', fieldSubmissionLimits.monthMaximum]) {
    assert.equal(processFieldSubmission(definition, [answer('started', value)])[0]?.value, value);
  }
  assert.equal(processFieldSubmission(definition, [answer('started', ' 2026-02 ')])[0]?.value, '2026-02');
  for (const value of ['0000-01', '10000-01', '2026-00', '2026-13', '2026-1', '26-01', '2026-01-01', '2026-01T00:00Z', 'January 2026', 202601, [], {}]) {
    assert.throws(() => processFieldSubmission(definition, [answer('started', value)], { partial: true }), (error) => issues(error).some((issue) => issue.code === 'invalid_value'));
    assert.deepEqual(recoverFieldSubmission(definition, [answer('started', value)]), []);
  }
  for (const empty of [null, '', undefined]) assert.deepEqual(processFieldSubmission(definition, [answer('started', empty)]), []);
  assert.deepEqual(processFieldSubmission(definition, []), []);
  const required = schema([{ ...month, input: { ...month.input, required: true } }]);
  assert.throws(() => processFieldSubmission(required, []), (error) => issues(error).some((issue) => issue.code === 'missing_required'));
  assert.deepEqual(processFieldSubmission(required, [], { partial: true }), []);
  assert.equal(processFieldSubmission(schema([{ ...month, default: { type: 'custom', value: '0001-02' } }]), [])[0]?.value, '0001-02');
  const invalidDefault = schema([{ ...month, default: { type: 'custom' as const, value: '0000-02' } }]);
  assert.throws(() => processFieldSubmission(invalidDefault, []), (error) => issues(error).some((issue) => issue.code === 'unsupported_field'));
  assert.deepEqual(fieldSubmissionSchemaIssues(invalidDefault), [{ code: 'unsupported_field', field_key: 'started' }]);
  assert.deepEqual(fieldSubmissionSchemaIssues(schema([{ ...month, default: { type: 'entries', entries: [{ value: '2024-13', label: 'Invalid' }] } }])), [{ code: 'unsupported_field', field_key: 'started' }]);
  assert.throws(() => recoverFieldSubmission(invalidDefault, []), InvalidFieldSubmissionError);
  assert.notEqual(fieldSubmissionProvenance(definition).started, fieldSubmissionProvenance(schema([{ ...month, field_type: 'text', general: { ...month.general, render_type: 'text_input' } }])).started);
  assert.throws(() => assertFieldSubmissionSchemaSupported(schema([{ ...month, value_kind: 'timestamp' }])), InvalidFieldSubmissionError);
});

test('searchable multiselect retains static checkbox validation and bounded selection semantics', () => {
  const choices = createFieldDefinition({
    key: 'topics', label: 'Topics', field_type: 'checkbox', render_type: 'searchable_multiselect',
    options: { type: 'entries', entries: Array.from({ length: fieldSubmissionLimits.checkboxValues + 1 }, (_, index) => ({ value: `option_${index}`, label: `Option ${index}` })) },
  });
  const definition = schema([choices]);
  assertFieldSubmissionSchemaSupported(definition);
  const values = choices.options!.entries!.slice(0, fieldSubmissionLimits.checkboxValues).map((entry) => entry.value);
  assert.deepEqual(processFieldSubmission(definition, [answer('topics', values)])[0]?.value, values);
  assert.deepEqual(processFieldSubmission(definition, [answer('topics', [])]), []);
  for (const invalid of [[...values, 'option_100'], ['option_1', 'option_1'], ['unknown'], 'option_1', [1]]) {
    assert.throws(() => processFieldSubmission(definition, [answer('topics', invalid)]), (error) => issues(error).some((issue) => issue.code === 'invalid_value'));
  }
  const required = schema([{ ...choices, input: { ...choices.input, required: true } }]);
  assert.throws(() => processFieldSubmission(required, [answer('topics', [])]), (error) => issues(error).some((issue) => issue.code === 'missing_required'));
  assert.deepEqual(processFieldSubmission(required, [], { partial: true }), []);
  assert.deepEqual(processFieldSubmission(schema([{ ...choices, default: { type: 'custom', value: ['option_1'] } }]), [])[0]?.value, ['option_1']);
  assert.deepEqual(recoverFieldSubmission(schema([{ ...choices, options: { type: 'entries', entries: [{ value: 'option_2', label: 'Option 2' }] } }]), [answer('topics', ['option_1'])]), []);
});

test('empty static choices remain editable drafts but cannot publish or accept submissions', () => {
  for (const fieldType of ['select', 'radio', 'checkbox'] as const) {
    for (const sourceType of ['entries', 'custom'] as const) {
      for (const required of [false, true]) {
        const choice = createFieldDefinition({ key: 'choice', label: 'Choice', field_type: fieldType, input: { required }, options: { type: sourceType, entries: [] } });
        const definition = schema([choice]);
        assert.deepEqual(validateFieldSchemaDefinition(definition), definition);
        assert.deepEqual(fieldSubmissionSchemaIssues(definition), [{ code: 'unsupported_field', field_key: 'choice' }]);
        assert.throws(() => assertFieldSubmissionSchemaSupported(definition), InvalidFieldSubmissionError);
        assert.throws(() => processFieldSubmission(definition, [], { partial: true }), InvalidFieldSubmissionError);
        assert.deepEqual(fieldSubmissionSchemaIssues(schema([{ ...choice, options: { type: sourceType, entries: [{ value: 'a', label: 'A' }] } }])), []);
      }
    }
  }
  const searchable = createFieldDefinition({ key: 'choice', label: 'Choice', field_type: 'checkbox', render_type: 'searchable_multiselect', options: { type: 'entries', entries: [] } });
  assert.deepEqual(fieldSubmissionSchemaIssues(schema([searchable])), [{ code: 'unsupported_field', field_key: 'choice' }]);
});

test('month and searchable selections drive conditions and validate impacted values', () => {
  const month = createFieldDefinition({ key: 'started', label: 'Started', field_type: 'month' });
  const choices = createFieldDefinition({ key: 'topics', label: 'Topics', field_type: 'checkbox', render_type: 'searchable_multiselect', options: { type: 'entries', entries: [{ value: 'work', label: 'Work' }] } });
  const details = createFieldDefinition({
    key: 'details', label: 'Details',
    conditions: [{ key: 'needed', match: 'all', rules: [
      { field_key: 'started', operator: 'equals', value: '2026-01' },
      { field_key: 'topics', operator: 'contains', value: 'work' },
    ], impacts: [{ setting: 'input.required', value: true }] }],
  });
  const definition = schema([month, choices, details]);
  assert.throws(() => processFieldSubmission(definition, [answer('started', '2026-01'), answer('topics', ['work'])]), (error) => issues(error).some((issue) => issue.code === 'missing_required' && issue.field_key === 'details'));
  assert.equal(processFieldSubmission(definition, [answer('started', '2026-02'), answer('topics', ['work'])]).length, 2);
  const impacted = { ...month, conditions: [{ key: 'invalid', match: 'all' as const, rules: [{ field_key: 'topics', operator: 'contains' as const, value: 'work' }], impacts: [{ setting: 'display.value' as const, value: '2026-13' }] }] };
  assert.throws(() => processFieldSubmission(schema([choices, impacted]), [answer('topics', ['work'])]), (error) => issues(error).some((issue) => issue.code === 'invalid_value' && issue.field_key === 'started'));
});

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

test('submission retains exact BIGINT and decimal text for answers and defaults', () => {
  const integer = field('count', { field_type: 'number', value_kind: 'integer' });
  const decimal = field('amount', { field_type: 'number', value_kind: 'decimal' });
  const schemaDefinition = schema([integer, decimal]);
  const count = '9007199254740993';
  const amount = '1000000000000.000000000001';
  assert.deepEqual(processFieldSubmission(schemaDefinition, [
    answer('count', count),
    answer('amount', amount),
  ]), [
    { field_key: 'count', occurrence_path: [], value_kind: 'integer', value: count },
    { field_key: 'amount', occurrence_path: [], value_kind: 'decimal', value: amount },
  ]);
  const withDefaults = schema([
    field('count', { field_type: 'number', value_kind: 'integer', default: { type: 'custom', value: count } }),
    field('amount', { field_type: 'number', value_kind: 'decimal', default: { type: 'custom', value: amount } }),
  ]);
  assert.deepEqual(processFieldSubmission(withDefaults, []), [
    { field_key: 'count', occurrence_path: [], value_kind: 'integer', value: count },
    { field_key: 'amount', occurrence_path: [], value_kind: 'decimal', value: amount },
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
