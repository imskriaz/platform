import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('./', import.meta.url);

test('Profile workspaces own Types and Fields without importing the Membership feature', async () => {
  const sources = await Promise.all([
    'MemberTypesWorkspace.tsx',
    'ProfileFieldsWorkspace.tsx',
    'model.ts',
    'services.ts',
    'types.ts',
  ].map((file) => readFile(new URL(file, root), 'utf8')));

  for (const source of sources) {
    assert.doesNotMatch(source, /features\/memberships|\.\.\/memberships|MembershipWorkspace/);
  }
});

test('Profile Types reuse the canonical admin workspace and list primitives', async () => {
  const source = await readFile(new URL('MemberTypesWorkspace.tsx', root), 'utf8');
  assert.match(source, /<AdminWorkspace/);
  assert.match(source, /<AdminListTable/);
  assert.match(source, /<AdminListEmpty/);
  assert.match(source, /<AdminListPagination[\s\S]*?embedded/);
  assert.match(source, /title="Types"/);
  assert.match(source, />\s*Add Type\s*</);
  assert.match(source, /No Types yet/);
  assert.doesNotMatch(source, /title=\{`\$\{scopeLabel\} Member Types`\}/);
});

test('Profile Fields uses the contextual Fields label on workspace states', async () => {
  const source = await readFile(new URL('ProfileFieldsWorkspace.tsx', root), 'utf8');

  assert.equal((source.match(/title="Fields"/g) ?? []).length, 2);
  assert.match(source, /title="Fields unavailable"/);
  assert.match(source, /Loading fields…/);
  assert.doesNotMatch(source, /title="Profile fields"/);
});
