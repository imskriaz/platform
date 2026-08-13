import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  assignableRoles,
  roleAssignmentError,
  roleAssignmentNotice,
  selectedRole,
} from './userRoleBulkModel.ts';

const roles = [
  { key: 'admin', name: 'Administrator', reserved: true },
  { key: 'guest', name: 'Guest', reserved: false },
  { key: 'user', name: 'Member', reserved: false },
  { key: 'custom.editor', name: 'Editor', reserved: false },
] as Parameters<typeof assignableRoles>[0];

test('offers visible assignable roles without Guest or protected authority', () => {
  assert.deepEqual(assignableRoles(roles), [
    { key: 'user', name: 'Member' },
    { key: 'custom.editor', name: 'Editor' },
  ]);
});

test('offers protected Administrator only for exact Site assignment', () => {
  assert.deepEqual(assignableRoles(roles, 'site'), [
    { key: 'admin', name: 'Administrator' },
    { key: 'user', name: 'Member' },
    { key: 'custom.editor', name: 'Editor' },
  ]);
  assert.equal(selectedRole('role:admin', assignableRoles(roles, 'network')), undefined);
});

test('accepts only a role selected from the server-provided role list', () => {
  const options = assignableRoles(roles);
  assert.deepEqual(selectedRole('role:custom.editor', options), options[1]);
  assert.equal(selectedRole('role:guest', options), undefined);
  assert.equal(selectedRole('role:platform_admin', options), undefined);
  assert.equal(selectedRole('export', options), undefined);
});

test('uses concise success and all-or-nothing failure messages', () => {
  assert.equal(roleAssignmentNotice(1, 'Member'), 'Member assigned to 1 User.');
  assert.equal(roleAssignmentNotice(2, 'Editor'), 'Editor assigned to 2 Users.');
  assert.match(roleAssignmentError({ code: 'invalid_role_request' }), /No roles were changed/);
  assert.match(roleAssignmentError({ code: 'role_not_assignable' }), /no longer available/);
});

test('keeps Platform Users export-only while Network and Site use scoped assignment', async () => {
  const source = await readFile(new URL('./UserWorkspaces.tsx', import.meta.url), 'utf8');
  const platform = source.slice(
    source.indexOf('export function PlatformUsersWorkspace'),
    source.indexOf('export function NetworkUsersWorkspace'),
  );
  const scoped = source.slice(source.indexOf('export function NetworkUsersWorkspace'));

  assert.doesNotMatch(platform, /useAdminRoles|useBulkAssignAdminRole|scope_type:/);
  assert.match(scoped, /scope_type: scope/);
  assert.match(scoped, /roleOptions/);
  assert.match(scoped, /user_ids: selectedUsers\.map/);
});
