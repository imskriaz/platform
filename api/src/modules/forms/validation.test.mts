import assert from 'node:assert/strict';
import test from 'node:test';
import { InvalidFormInputError } from './errors.ts';
import {
  createFormInput,
  formsListInput,
  formsPageInput,
  submissionKey,
  submitFormInput,
  updateFormInput,
} from './validation.ts';

const revision = 'A'.repeat(43);
const occurrence = '550e8400-e29b-41d4-a716-446655440000';

test('creates a Form from only its bounded name and slug', () => {
  assert.deepEqual(createFormInput({ name: 'Event registration', slug: 'event-registration' }), {
    name: 'Event registration',
    slug: 'event-registration',
  });
  assert.throws(
    () => createFormInput({ name: ' Event registration', slug: 'Event' }),
    InvalidFormInputError,
  );
});

test('validates the complete revisioned Form replacement contract', () => {
  const input = updateFormInput({
    name: 'Event registration',
    slug: 'event-registration',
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

test('requires one to 500 unique answers and keeps idempotency outside the JSON body', () => {
  assert.deepEqual(submitFormInput({
    revision,
    answers: [{ field_key: 'email', occurrence_path: [], value: 'member@example.test' }],
  }), {
    revision,
    answers: [{ field_key: 'email', occurrence_path: [], value: 'member@example.test' }],
  });
  assert.throws(() => submitFormInput({ revision, answers: [] }), InvalidFormInputError);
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
});

test('normalizes bounded Form list filters without ignoring status or search', () => {
  assert.deepEqual(formsListInput({ status: 'published', search: 'Event_2026', limit: 40, offset: 80 }), {
    status: 'published', search: 'Event_2026', limit: 40, offset: 80,
  });
  assert.throws(() => formsListInput({ status: 'deleted' }), InvalidFormInputError);
  assert.throws(() => formsListInput({ unknown: true }), InvalidFormInputError);
});
