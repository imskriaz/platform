import assert from 'node:assert/strict';
import test from 'node:test';
import { formAnswers, formSlug, formStatusLabel } from './model.ts';

test('creates stable human form slugs', () => {
  assert.equal(formSlug('Annual Alumni Survey 2026'), 'annual-alumni-survey-2026');
  assert.equal(formSlug('  Member’s Update  '), 'member-s-update');
});

test('serializes only answered field values', () => {
  assert.deepEqual(formAnswers({ name: 'Sam', hidden: undefined, attending: false }), [
    { field_key: 'name', value: 'Sam' },
    { field_key: 'attending', value: false },
  ]);
  assert.equal(formStatusLabel('published'), 'Published');
});
