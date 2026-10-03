import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./RolesWorkspace.tsx', import.meta.url);

test('renders grouped role capabilities as accessible compact checkboxes', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /role\.groups\.map/);
  assert.match(source, /group\.capabilities\.map/);
  assert.match(source, /capability\.actions\.map/);
  assert.match(source, /action\.state\.exact_state/);
  assert.doesNotMatch(source, /actions\.read/);
  assert.doesNotMatch(source, /actions\.write/);
  assert.doesNotMatch(source, /actions\.edit/);
  assert.doesNotMatch(source, /actions\.delete/);
  assert.match(source, /type="checkbox"/);
  assert.match(source, /inputRef\.current\.indeterminate = state === 'inherit'/);
  assert.match(source, /checked=\{state === 'allow'\}/);
  assert.match(source, /event\.target\.checked \? 'allow' : 'deny'/);
  assert.match(source, /aria-describedby=\{sourceID\}/);
  assert.doesNotMatch(source, /<option value="allow">/);
  assert.doesNotMatch(source, /<option value="deny">/);
});

test('keeps the protected Administrator capability checkboxes immutable', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /disabled=\{!editable \|\| pending\}/);
  assert.match(source, /role\.reserved \? 'Protected'/);
  assert.match(source, /role\.editable \? 'Edit' : 'View'/);
});

test('uses the shared movable editor composition', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /import \{ AdminEditor, type AdminEditorPanelSpec \} from '\.\/AdminEditor'/);
  assert.match(source, /<AdminEditor/);
  assert.match(source, /region: 'sidebar'/);
});

test('provides complete role creation and destructive list operations', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /useCreateAdminRole\(\)/);
  assert.match(source, /useDeleteAdminRole\(\)/);
  assert.match(source, /useBulkDeleteAdminRoles\(\)/);
  assert.match(source, /\{__\('Add New'\)\}/);
  assert.match(source, /selection=\{\{/);
  assert.match(source, /isDisabled: \(role\) => !role\.deletable/);
  assert.match(source, /role\.deletable/);
  assert.match(source, /Delete permanently/);
});

test('accepts canonical owner-scoped role details without exposing hidden authority keys', async () => {
  const source = await readFile(sourceURL, 'utf8');

  const declaration = source.match(/const roleKeyPattern = \/(.+)\/;/);
  assert.ok(declaration, 'the route must validate role keys before resolving details');
  const accepts = new RegExp(declaration[1]);
  for (const key of ['admin', 'user', 'guest', 'custom.editor', 'text-analysis.reviewer', 'my-plugin.content-reviewer']) {
    assert.equal(accepts.test(key), true, key);
  }
  for (const key of ['platform_admin', 'network_admin', 'text-analysis', 'text-analysis.', '.reviewer',
    'Text-tools.reviewer', 'text-analysis.Reviewer', 'text-analysis.review_more', 'text-analysis.review.more',
    'text-analysis--bad.reviewer', 'text-analysis.reviewer/', '../custom.editor']) {
    assert.equal(accepts.test(key), false, key);
  }
  assert.match(source, /roleKeyPattern\.test\(roleKey\)[\s\S]*<UnavailableRoleWorkspace/);
  assert.doesNotMatch(source, /platform_admin/);
  assert.doesNotMatch(source, /network_admin/);
});

test('keeps Guest out of signed-in default selection and requires a replacement for the current default', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /role\.key !== 'guest'/);
  assert.match(source, /disabled=\{pending \|\| role\.default\}/);
  assert.match(source, /Choose another role as the default before this one can be replaced or deleted\./);
  assert.match(source, /role\.key === 'guest' && <RoleFact label="Signed-in default" value="Not available"/);
});

test('reviews metadata and default-role changes alongside capability changes', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /listRoleReviewChanges/);
  assert.match(source, /label: 'Role name'/);
  assert.match(source, /label: 'Description'/);
  assert.match(source, /label: 'Signed-in default role'/);
  assert.match(source, /will replace the current default for newly assigned signed-in users/);
  assert.match(source, /aria-label="Role changes"/);
  assert.match(source, /Save changes/);
});
