import assert from 'node:assert/strict';
import test from 'node:test';
import { submissionAnswerCsv } from './export.ts';
import type { FormSubmissionDetailRecord } from './types.ts';

const header = 'Submission key,Submitted at,Submitted by,Field,Occurrence,Value\r\n';
const response = (patch: Partial<FormSubmissionDetailRecord> = {}): FormSubmissionDetailRecord => ({
  submission_key: 'abc', submitted_by_user_id: null, submitted_at: '2026-10-04T09:00:00.000Z',
  answer_count: 0, state: 'active', answers: [], ...patch,
});

test('export includes empty and redacted headers and never discloses redacted values', () => {
  assert.equal(submissionAnswerCsv([]), header);
  assert.equal(submissionAnswerCsv([response()]), header + 'abc,2026-10-04T09:00:00.000Z,,,,\r\n');
  assert.equal(submissionAnswerCsv([response({ state: 'redacted', answers: [{ field_key: 'secret', field_label: 'Secret', occurrence_path: [], value_kind: 'text', value: 'private' }] })]), header + 'abc,2026-10-04T09:00:00.000Z,,,,\r\n');
});

test('export preserves repeat identities, Unicode, false, quoting and spreadsheet safety', () => {
  for (const value of ['=SUM(1,2)', '+value', '-value', '@value', '  =value', '\tvalue', '\rvalue', '\nvalue']) {
    const csv = submissionAnswerCsv([response({ answers: [{ field_key: 'name', field_label: 'Name', occurrence_path: ['first'], value_kind: 'text', value }] })]);
    assert.ok(csv.includes(`'${value}`), value);
  }
  const csv = submissionAnswerCsv([response({ answers: [
    { field_key: 'name', field_label: 'Name', occurrence_path: ['first'], value_kind: 'text', value: 'বাংলা, "name"' },
    { field_key: 'name', field_label: 'Name', occurrence_path: ['second'], value_kind: 'boolean', value: false },
  ] })]);
  assert.ok(csv.includes('name,first,"বাংলা, ""name"""'));
  assert.ok(csv.includes('name,second,false'));
});

test('export uses private attachment filename without its identity or content URL', () => {
  const attachment = { id: 'private-identity', content_url: '/private/url', file_name: '=résumé.csv' };
  const csv = submissionAnswerCsv([response({ answers: [{ field_key: 'file', field_label: 'File', occurrence_path: [], value_kind: 'json', value: ['private-identity'], attachment: attachment as never }] })]);
  assert.ok(csv.includes("'=résumé.csv"));
  assert.doesNotMatch(csv, /private-identity|private\/url/u);
});
