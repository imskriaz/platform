import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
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
  const Panel = new Function('useFormsHost', 'React', 'useAdminTranslations', 'useState', 'useFormSubmissionAudit', 'Button', 'ErrorState', 'AttachmentDownload', 'AdminListPagination', 'formatSubmissionTime', 'pageSize', javascript)(
    () => ({ AdminListPagination: () => null }), React, () => translate, () => [0, () => {}], () => ({ isLoading: false }),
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
