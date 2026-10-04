import assert from 'node:assert/strict';
import test from 'node:test';
import { submissionCsv } from './FormSubmissionsWorkspace';

test('exports visible response summaries as escaped CSV', () => {
  const csv = submissionCsv([{
    submission_key: 'abc',
    submitted_by_user_id: null,
    submitted_at: '2026-10-04T09:00:00.000Z',
    answer_count: 2,
  }]);
  assert.equal(csv, 'Submission key,Submitted at,Submitted by,Answers\r\nabc,2026-10-04T09:00:00.000Z,,2\r\n');
});

test('quotes response values containing CSV delimiters', () => {
  const csv = submissionCsv([{
    submission_key: 'a,b',
    submitted_by_user_id: 'member"1',
    submitted_at: '2026-10-04T09:00:00.000Z',
    answer_count: 1,
  }]);
  assert.match(csv, /"a,b"/u);
  assert.match(csv, /member/u);
});
