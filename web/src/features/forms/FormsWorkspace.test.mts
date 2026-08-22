import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const [list, editor, submissions] = await Promise.all([
  readFile(new URL('./FormsWorkspace.tsx', import.meta.url), 'utf8'),
  readFile(new URL('./FormEditorWorkspace.tsx', import.meta.url), 'utf8'),
  readFile(new URL('./FormSubmissionsWorkspace.tsx', import.meta.url), 'utf8'),
]);

test('keeps the default Forms collection compact and complete', () => {
  assert.match(list, /\['all', 'draft', 'published', 'archived'\]/);
  assert.match(list, /formStatusLabel/);
  assert.match(list, /Create form/);
  assert.match(list, /Loading forms/);
  assert.match(list, /Forms unavailable/);
  assert.match(list, /AdminListEmpty/);
  assert.match(list, /AdminListPagination/);
  assert.match(list, /AdminSchemaForm/);
});

test('preserves drafts and exposes publish conflicts and response recovery', () => {
  assert.match(editor, /useUnsavedChanges/);
  assert.match(editor, /Review and publish/);
  assert.match(editor, /changed elsewhere/);
  assert.match(editor, /Add at least one field/);
  assert.match(editor, /AdminSchemaForm/);
  assert.match(submissions, /No responses yet/);
  assert.match(submissions, /Responses unavailable/);
});
