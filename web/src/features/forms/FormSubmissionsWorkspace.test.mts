import assert from 'node:assert/strict';
import test from 'node:test';
import { submissionAnswerCsv, submissionCsv } from './FormSubmissionsWorkspace';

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

test('exports every answer with its occurrence path', () => {
  const csv = submissionAnswerCsv([{
    submission_key: 'abc',
    submitted_by_user_id: 'member-1',
    submitted_at: '2026-10-04T09:00:00.000Z',
    answer_count: 1,
    answers: [{ field_key: 'name', occurrence_path: ['0'], value_kind: 'text', value: 'Ada, Lovelace' }],
  }]);
  assert.equal(csv, 'Submission key,Submitted at,Submitted by,Field,Occurrence,Value\r\nabc,2026-10-04T09:00:00.000Z,member-1,name,0,"Ada, Lovelace"\r\n');
});

test('preserves zero-answer accepted responses in summary and answer exports', () => {
  const response = { submission_key: 'empty', submitted_by_user_id: 'member-1', submitted_at: '2026-10-05T09:00:00.000Z', answer_count: 0, answers: [] };
  assert.equal(submissionCsv([response]), 'Submission key,Submitted at,Submitted by,Answers\r\nempty,2026-10-05T09:00:00.000Z,member-1,0\r\n');
  assert.equal(submissionAnswerCsv([response]), 'Submission key,Submitted at,Submitted by,Field,Occurrence,Value\r\nempty,2026-10-05T09:00:00.000Z,member-1,,,\r\n');
});

test('neutralizes spreadsheet formulas in response answers', () => {
  for (const value of ['=1+1', '+1+1', '-1+1', '@SUM(A1)', '  =1+1', '\t=1+1', '\n=1+1']) {
  const csv = submissionAnswerCsv([{
    submission_key: 'abc', submitted_by_user_id: null, submitted_at: '2026-10-04T09:00:00.000Z', answer_count: 1,
    answers: [{ field_key: 'name', occurrence_path: [], value_kind: 'text', value }],
  }]);
  assert.ok(csv.includes(`'${value}`), `unsafe spreadsheet value: ${JSON.stringify(value)}`);
  }
});
