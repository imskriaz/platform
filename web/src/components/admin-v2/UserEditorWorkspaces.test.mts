import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const editor = await readFile(new URL('./UserEditorWorkspaces.tsx', import.meta.url), 'utf8');
const list = await readFile(new URL('./UserWorkspaces.tsx', import.meta.url), 'utf8');
const entry = await readFile(new URL('./AdminEntry.tsx', import.meta.url), 'utf8');

test('opens users on separate reusable editor pages instead of a detail modal', () => {
  assert.match(list, /href={`\$\{editBase\}\/\$\{encodeURIComponent\(row\.id\)\}`}/);
  assert.doesNotMatch(list, /UserDetailsDialog|DialogContent/);
  assert.match(entry, /<UserEditorWorkspace area={area} userId={userId}/);
  assert.match(editor, /<AdminEditor ariaLabel={title} panels={panels}/);
});

test('keeps Platform identity and multi-membership management at Platform level', () => {
  assert.match(editor, /Global identity/);
  assert.match(editor, /Networks/);
  assert.match(editor, /Sites/);
  assert.match(editor, /useUpdatePlatformUser/);
  assert.doesNotMatch(editor, /is_platform_admin:/);
});

test('keeps Network editing on the current membership without a redundant membership tab', () => {
  assert.match(editor, /Current Network membership/);
  assert.match(editor, /Global identity is read-only here/);
  assert.match(editor, /user\.sites/);
  assert.match(editor, /Regenerate member ID/);
});

test('keeps Site access compact and uses the user-level save action', () => {
  assert.match(editor, /label_visibility: 'hidden'/);
  assert.match(editor, /From Network/);
  assert.match(editor, />Edit User<\/Button>/);
  assert.doesNotMatch(editor, /header: 'Address'/);
  assert.doesNotMatch(editor, />Update Membership<\/Button>/);
  assert.match(editor, /<div className="min-w-0"><AdminFormControl field=\{userEditorFields\.role\}/);
  assert.match(editor, /<div className="min-w-0"><AdminFormControl field=\{userEditorFields\.membership_status\}/);
});
