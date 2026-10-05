import assert from 'node:assert/strict';
import test from 'node:test';
import { formScheduleInstant, updateFormInput } from './validation.ts';
import { InvalidFormInputError } from './errors.ts';

test('schedule instants are offset-aware, canonical UTC and strict calendar values', () => {
  assert.equal(formScheduleInstant(null), null);
  assert.equal(formScheduleInstant('2026-10-05T12:30:00+06:00'), '2026-10-05T06:30:00.000Z');
  assert.equal(formScheduleInstant('0004-02-29T00:00:00Z'), '0004-02-29T00:00:00.000Z');
  for (const value of [undefined, '', '2026-10-05T12:30', '2026-02-29T00:00:00Z', '1900-02-29T00:00:00Z', '2026-10-05T24:00:00Z', '2026-10-05T00:00:60Z', '2026-10-05T00:00:00+24:00']) assert.throws(() => formScheduleInstant(value), InvalidFormInputError);
});

test('replacement requires all nullable availability settings and rejects invalid ranges', () => {
  const base = { name: 'Scheduled', status: 'draft', description: '', submit_label: 'Submit', confirmation_message: 'Received', revision: 'A'.repeat(43), schema: { context_key: 'form', schema_key: 'scheduled', revision: 'A'.repeat(43), groups: [] }, opens_at: null, closes_at: null, response_limit: null };
  assert.equal(updateFormInput(base).response_limit, null);
  assert.equal(updateFormInput({ ...base, response_limit: 1 }).response_limit, 1);
  assert.equal(updateFormInput({ ...base, response_limit: 1_000_000 }).response_limit, 1_000_000);
  for (const response_limit of [undefined, 0, -1, 1.5, 1_000_001, '1']) assert.throws(() => updateFormInput({ ...base, response_limit }), InvalidFormInputError);
  for (const closes_at of ['2026-10-05T00:00:00Z', '2026-10-04T23:59:59Z']) assert.throws(() => updateFormInput({ ...base, opens_at: '2026-10-05T00:00:00Z', closes_at }), InvalidFormInputError);
});
