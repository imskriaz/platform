import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const workspaceURL = new URL('./TaskQueueWorkspace.tsx', import.meta.url);
const entryURL = new URL('./AdminEntry.tsx', import.meta.url);
const navigationURL = new URL('./adminNavigation.ts', import.meta.url);

test('exposes the durable task ledger only in Platform administration', async () => {
  const [workspace, entry, navigation] = await Promise.all([
    readFile(workspaceURL, 'utf8'),
    readFile(entryURL, 'utf8'),
    readFile(navigationURL, 'utf8'),
  ]);
  assert.match(navigation, /href: '\/admin\/platform\/tasks'/u);
  assert.match(entry, /<TaskQueueWorkspace/u);
  assert.match(workspace, /useAdminTasks/u);
  assert.match(workspace, /useAdminQueueHealth/u);
  assert.doesNotMatch(navigation, /\/admin\/(?:network|site)\/tasks/u);
});

test('keeps inspection bounded and separates retry from replay', async () => {
  const source = await readFile(workspaceURL, 'utf8');
  assert.match(source, /const PAGE_SIZE = 50/u);
  assert.match(source, /AdminListPagination/u);
  assert.match(source, /task\.status === 'failed'/u);
  assert.match(source, /useRetryAdminTask/u);
  assert.match(source, /useReplayAdminTask/u);
  assert.match(source, /useShutdownAdminTaskWorker/u);
  assert.match(source, /Stop this worker after its current task batch finishes/u);
  assert.match(source, /disabled=\{!worker\?\.healthy \|\| pending\}/u);
  assert.match(source, /Attempt history/u);
  assert.match(source, /JSON\.stringify\(task\.data\.payload, null, 2\)/u);
});
