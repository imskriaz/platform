import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as React from 'react';
import ts from 'typescript';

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


test('access scope buttons expose the selected filter and invoke the existing scope change', () => {
  const file = ts.createSourceFile('UserEditorWorkspaces.tsx', editor, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declaration = file.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'TabBar');
  assert.ok(declaration);
  const javascript = ts.transpileModule(`${declaration.getText(file)}\nreturn TabBar;`, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
  const TabBar = new Function('React', 'Button', javascript)(React, 'button');
  for (const value of ['networks', 'sites']) {
    const changes: string[] = [];
    const group = TabBar({ value, onChange: (next: string) => changes.push(next) });
    assert.equal(group.props.role, 'group');
    assert.equal(group.props['aria-label'], 'User access scope');
    const buttons = React.Children.toArray(group.props.children) as React.ReactElement<{ type: string; 'aria-pressed': boolean; onClick: () => void }>[];
    assert.equal(buttons.length, 2);
    for (const [index, scope] of ['networks', 'sites'].entries()) {
      const button = buttons[index]!;
      assert.equal(button.props.type, 'button');
      assert.equal(button.props['aria-pressed'], value === scope);
      button.props.onClick();
      assert.equal(changes.at(-1), scope);
    }
  }
});
