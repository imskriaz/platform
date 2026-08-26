import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { orderCommentsByThreadDepth } from './threadOrder.ts';

const source = await readFile(new URL('./CommentsWorkspace.tsx', import.meta.url), 'utf8');
const shellSource = await readFile(new URL('../components/admin-v2/AdminShell.tsx', import.meta.url), 'utf8');
const clientSource = await readFile(new URL('../../../core/api-client/src/index.ts', import.meta.url), 'utf8');

test('comment moderation provides status counts, search, pagination, selection, and responsive shared list rendering', () => {
  for (const status of ['pending', 'approved', 'spam', 'trash']) {
    assert.match(source, new RegExp(`status: '${status}'`));
  }
  assert.match(source, /AdminListSearch/);
  assert.match(source, /AdminListPagination/);
  assert.match(source, /selection=\{/);
  assert.match(source, /AdminListTable/);
  assert.match(source, /renderList: \(comment\) => renderComment\(comment, true\)/);
  assert.match(source, /extended \? '' : 'line-clamp-3'/);
  assert.match(source, /comment-bulk-action-bottom/);
  assert.match(source, /aria-current=\{status === value \? 'page' : undefined\}/);
});

test('comment moderation supports reversible lifecycle actions, editing, and confirmed permanent deletion', () => {
  assert.match(source, /useModerateAdminComment/);
  assert.match(source, /useEditAdminComment/);
  assert.match(source, /useDeleteAdminComment/);
  assert.match(source, /status_before_trash \?\? 'pending'/);
  assert.match(source, /commentsInModerationOrder\(selectedItems\)/);
  assert.match(source, /orderCommentsByThreadDepth\(comments, 'parents-first'\)/);
  assert.match(source, /commentsInDeleteOrder\(deleteSelection\)/);
  assert.match(source, /orderCommentsByThreadDepth\(comments, 'children-first'\)/);
  assert.match(source, /setDeleteSelection\(targets\.filter/);
  assert.match(source, /setSelected\(\(current\) => current\.filter\(\(id\) => !completedIds\.has\(id\)\)\)/);
  assert.match(source, /cannot be undone/);
});

test('threaded moderation updates parents first and permanent deletion removes children first', () => {
  const comments = [
    { id: 'child', parent_comment_id: 'parent' },
    { id: 'root', parent_comment_id: null },
    { id: 'parent', parent_comment_id: 'root' },
  ];

  assert.deepEqual(
    orderCommentsByThreadDepth(comments, 'parents-first').map(({ id }) => id),
    ['root', 'parent', 'child'],
  );
  assert.deepEqual(
    orderCommentsByThreadDepth(comments, 'children-first').map(({ id }) => id),
    ['child', 'parent', 'root'],
  );
});

test('comment moderation renders loading, empty, permission, conflict, error, and success feedback', () => {
  assert.match(source, /loading=\{list\.isLoading\}/);
  assert.match(source, /AdminListEmpty/);
  assert.match(source, /View attachment/);
  assert.match(source, /Clear filters/);
  assert.match(source, /PermissionState/);
  assert.match(source, /changed elsewhere/);
  assert.match(source, /role="alert"/);
  assert.match(source, /role="status"/);
});

test('the Site administration shell exposes Comments and its bounded pending count', () => {
  assert.match(shellSource, /useAdminComments/);
  assert.match(shellSource, /status: 'pending', limit: 1, offset: 0/);
  assert.match(shellSource, /pendingComments\.isFetched && !commentsForbidden/);
  assert.match(shellSource, /href="\/admin\/comments"/);
  assert.match(shellSource, /pendingCommentCount > 99 \? '99\+'/);
  assert.match(shellSource, /navigationItem\.destination === 'comments' && pendingCommentCount > 0/);
  assert.match(shellSource, /aria-hidden="true" className="absolute right-0\.5 top-0\.5/);
});

test('admin comment editing and permanent deletion preserve the API revision contract', () => {
  assert.match(clientSource, /export function useEditAdminComment/);
  assert.match(clientSource, /method: 'PATCH'/);
  assert.match(clientSource, /export function useDeleteAdminComment/);
  assert.match(clientSource, /method: 'DELETE', headers: \{ 'If-Match': `"\$\{revision\}"` \}/);
});
