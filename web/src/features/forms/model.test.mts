import assert from 'node:assert/strict';
import test from 'node:test';
import { formAnswers, formSlug, formStatusLabel } from './model.ts';

test('creates stable human form slugs', () => {
  assert.equal(formSlug('Annual Alumni Survey 2026'), 'annual-alumni-survey-2026');
  assert.equal(formSlug('  Member’s Update  '), 'member-s-update');
});

test('serializes only answered field values', () => {
  assert.deepEqual(formAnswers({ name: 'Sam', hidden: undefined, attending: false }), [
    { field_key: 'name', occurrence_path: [], value: 'Sam' },
    { field_key: 'attending', occurrence_path: [], value: false },
  ]);
  assert.equal(formStatusLabel('published'), 'Published');
});

test('serializes stable repeat identities without confusing checkbox arrays', () => {
  const first = 'd44a97a4-152d-44f7-b285-e023339a6c20';
  const nested = '2a3887c8-cac8-4ae0-8cea-4ae196deecf0';
  assert.deepEqual(formAnswers({
    [`skills::occurrence::${first}`]: ['typescript', 'postgresql'],
    [`employer::occurrence::${first}.${nested}`]: 'Example Ltd',
  }), [
    { field_key: 'skills', occurrence_path: [first], value: ['typescript', 'postgresql'] },
    { field_key: 'employer', occurrence_path: [first, nested], value: 'Example Ltd' },
  ]);
});
