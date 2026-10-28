import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const [list, editor, submissions, creation] = await Promise.all([
  readFile(new URL('./FormsWorkspace.tsx', import.meta.url), 'utf8'),
  readFile(new URL('./FormEditorWorkspace.tsx', import.meta.url), 'utf8'),
  readFile(new URL('./FormSubmissionsWorkspace.tsx', import.meta.url), 'utf8'),
  readFile(new URL('./FormCreationDialog.tsx', import.meta.url), 'utf8'),
]);

test('keeps the default Forms collection compact and complete', () => {
  assert.match(list, /\['all', 'draft', 'published', 'archived'\]/);
  assert.match(list, /formStatusLabel/);
  assert.match(list, /Create form/);
  assert.match(list, /Loading forms/);
  assert.match(list, /Forms unavailable/);
  assert.match(list, /AdminListEmpty/);
  assert.match(list, /AdminListPagination/);
  assert.match(list, /AdminListBottomControls/);
  assert.match(list, /listId="site-forms"/);
  assert.match(list, /columns=\{columns\}/);
  assert.match(list, /AdminListPrimaryAction/);
  assert.match(list, /<AdminListPrimaryLine>[\s\S]*<AdminListPrimaryAction>[\s\S]*<\/AdminListPrimaryLine>[\s\S]*<AdminListRowActions>/);
  assert.match(list, /AdminListRowActions/);
  assert.match(list, /Form Title/);
  assert.match(list, /Create Date/);
  assert.match(list, /Views/);
  assert.match(list, /Entries/);
  assert.match(list, /selection=\{/);
  assert.match(list, /Bulk actions/);
  assert.match(list, /Export selected/);
  assert.match(list, /Duplicate selected/);
  assert.match(list, /duplicateSelected/);
  assert.match(list, /<FormCreationDialog/);
  assert.match(creation, /Start blank or choose a template\. You can edit every field\./);
  assert.match(creation, /listFormTemplates/);
  assert.match(creation, /template_key: selectedTemplate\.key/);
  assert.match(list, /forms-bulk-action-top/);
  assert.match(list, /forms-bulk-action-bottom/);
  assert.match(list, /header: 'Form Title'[\s\S]*header: 'Create Date'[\s\S]*header: 'Views'[\s\S]*header: 'Entries'[\s\S]*header: 'Status'/);
  assert.doesNotMatch(list, /AdminListTable(?:Head|Foot|Row)/);
  assert.doesNotMatch(list, /Address/);
  assert.doesNotMatch(list, /Form details/);
  assert.doesNotMatch(list, /form_type|FormType|FormTypeCard/);
});

test('preserves drafts and exposes publish conflicts and response recovery', () => {
  assert.match(editor, /useUnsavedChanges/);
  assert.match(editor, /Review and publish/);
  assert.match(editor, /changed elsewhere/);
  assert.match(editor, /Add at least one field/);
  assert.match(editor, /AdminSchemaForm/);
  assert.match(editor, /PDF design and export/);
  assert.match(editor, /Preview and export PDF/);
  assert.match(editor, /<SettingsScreen/);
  assert.match(editor, /section === 'pdf'/);
  assert.doesNotMatch(editor, /form_type|formTypeLabel/);
  assert.match(submissions, /No responses yet/);
  assert.match(submissions, /Responses unavailable/);
  assert.match(submissions, /listId="form-submissions"/);
  assert.match(submissions, /columns=\{submissionColumns\(__, setSelectedKey\)\}/);
  assert.match(submissions, /AdminListBottomControls/);
  assert.doesNotMatch(submissions, /AdminListTable(?:Head|Foot|Row)/);
});
