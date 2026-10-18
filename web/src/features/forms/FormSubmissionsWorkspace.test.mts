import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { submissionAnswerCsv, submissionCsv } from './FormSubmissionsWorkspace';

test('exports visible response summaries as escaped CSV', () => {
  const csv = submissionCsv([{
    submission_key: 'abc',
    submitted_by_user_id: null,
    submitted_at: '2026-10-04T09:00:00.000Z',
    answer_count: 2,
    state: 'active',
  }]);
  assert.equal(csv, 'Submission key,Submitted at,Submitted by,Answers,State\r\nabc,2026-10-04T09:00:00.000Z,,2,active\r\n');
});

test('quotes response values containing CSV delimiters', () => {
  const csv = submissionCsv([{
    submission_key: 'a,b',
    submitted_by_user_id: 'member"1',
    submitted_at: '2026-10-04T09:00:00.000Z',
    answer_count: 1,
    state: 'active',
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
    state: 'active', can_redact: false,
    answers: [{ field_key: 'name', field_label: 'Full name', occurrence_path: ['0'], value_kind: 'text', value: 'Ada, Lovelace' }],
  }]);
  assert.equal(csv, 'Submission key,Submitted at,Submitted by,Field,Occurrence,Value\r\nabc,2026-10-04T09:00:00.000Z,member-1,name,0,"Ada, Lovelace"\r\n');
});

test('attachment exports use the authorized filename and neutralize formulas without exporting private IDs or URLs', () => {
  const id = '019d0f88-7ac0-7c24-8d13-0123456789ab';
  const content_url = `/api/v1/admin/forms/7/attachments/${id}/content`;
  const csv = submissionAnswerCsv([{
    submission_key: 'abc', submitted_by_user_id: null, submitted_at: '2026-10-04T09:00:00.000Z',
    answer_count: 1, state: 'active', can_redact: false,
    answers: [{ field_key: 'resume', field_label: 'Résumé', occurrence_path: [], value_kind: 'json', value: [id], attachment: {
      id, form_id: '7', field_key: 'resume', occurrence_path: [], file_name: '=resume.csv', mime_type: 'text/csv',
      size_bytes: 12, state: 'claimed', expires_at: '2026-11-01T00:00:00.000Z', content_url,
    } }],
  }]);
  assert.ok(csv.includes("'=resume.csv"));
  assert.equal(csv.includes(id), false);
  assert.equal(csv.includes(content_url), false);
});

test('preserves zero-answer accepted responses in summary and answer exports', () => {
  const response = { submission_key: 'empty', submitted_by_user_id: 'member-1', submitted_at: '2026-10-05T09:00:00.000Z', answer_count: 0, state: 'active' as const, can_redact: false, answers: [] };
  assert.equal(submissionCsv([response]), 'Submission key,Submitted at,Submitted by,Answers,State\r\nempty,2026-10-05T09:00:00.000Z,member-1,0,active\r\n');
  assert.equal(submissionAnswerCsv([response]), 'Submission key,Submitted at,Submitted by,Field,Occurrence,Value\r\nempty,2026-10-05T09:00:00.000Z,member-1,,,\r\n');
});

test('neutralizes spreadsheet formulas in response answers', () => {
  for (const value of ['=1+1', '+1+1', '-1+1', '@SUM(A1)', '  =1+1', '\t=1+1', '\n=1+1']) {
  const csv = submissionAnswerCsv([{
    submission_key: 'abc', submitted_by_user_id: null, submitted_at: '2026-10-04T09:00:00.000Z', answer_count: 1,
    state: 'active', can_redact: false,
    answers: [{ field_key: 'name', field_label: 'Full name', occurrence_path: [], value_kind: 'text', value }],
  }]);
  assert.ok(csv.includes(`'${value}`), `unsafe spreadsheet value: ${JSON.stringify(value)}`);
  }
});

test('Entry detail renders canonical authored labels escaped and repeated answers without translating field content', async () => {
  const source = await readFile(new URL('./FormSubmissionsWorkspace.tsx', import.meta.url), 'utf8');
  const file = ts.createSourceFile('FormSubmissionsWorkspace.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const functions = file.statements.filter((node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node)
    && ['SubmissionDetailPanel', 'formatAnswer'].includes(node.name?.text ?? ''));
  assert.equal(functions.length, 2);
  const javascript = ts.transpileModule(`${functions.map((node) => node.getText(file)).join('\n')}\nreturn SubmissionDetailPanel;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
  }).outputText;
  const translate = (message: string) => `translated:${message}`;
  const Panel = new Function('React', 'useAdminTranslations', 'useState', 'useFormSubmissionAudit', 'Button', 'ErrorState', 'AttachmentDownload', 'AdminListPagination', 'formatSubmissionTime', 'pageSize', javascript)(
    React, () => translate, () => [0, () => {}], () => ({ isLoading: false }),
    ({ children }: { children: React.ReactNode }) => React.createElement('button', null, children), () => null,
    () => null, () => null, () => '', 20,
  );
  const detail = { submission_key: 'response', submitted_by_user_id: null, submitted_at: '2026-10-04T09:00:00Z', answer_count: 4, state: 'active', can_redact: false,
    answers: [
      { field_key: 'answer_390', field_label: '<script>Authored label</script>', occurrence_path: ['11111111-1111-4111-8111-111111111111'], value_kind: 'text', value: 'First answer' },
      { field_key: 'answer_390', field_label: '<script>Authored label</script>', occurrence_path: ['22222222-2222-4222-8222-222222222222'], value_kind: 'text', value: 'Second answer' },
      { field_key: 'legacy_empty', field_label: '', occurrence_path: [], value_kind: 'text', value: 'Retained value' },
      { field_key: 'legacy_blank', field_label: '  ', occurrence_path: [], value_kind: 'text', value: 'Other value' },
    ],
  };
  const props = { formId: '7', submissionKey: 'response', detail, loading: false, error: null, redactPending: false, onRetry() {}, onClose() {}, onRedact() {} };
  const html = renderToStaticMarkup(React.createElement(Panel, props));
  assert.equal((html.match(/&lt;script&gt;Authored label&lt;\/script&gt;/gu) ?? []).length, 2);
  assert.doesNotMatch(html, /<script>|translated:&lt;script&gt;|>answer_390</u);
  for (const content of ['First answer', 'Second answer', 'legacy_empty', 'Retained value', 'legacy_blank', 'Other value']) assert.ok(html.includes(content), content);
  const redacted = renderToStaticMarkup(React.createElement(Panel, { ...props, detail: { ...detail, state: 'redacted' } }));
  assert.doesNotMatch(redacted, /Authored label|First answer|Retained value/u);
  assert.match(redacted, /translated:The answers were redacted and are no longer available\./u);
});
