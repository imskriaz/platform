import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { access, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createScaffold, scaffoldMarker, scaffoldPlan, scaffoldStatus, recoverScaffold } from './scaffold-target.mjs';

async function fixture(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-scaffold-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return path.join(directory, 'target');
}
function marker(pid, content = 'expected') {
  return { version: 1, token: '7fe0df11-d39b-4582-a8d2-ce43c3b0be51', pid,
    files: [{ name: 'src/example.ts', content: Buffer.from(content).toString('base64') }] };
}
function deadPID() {
  let pid = 2_147_483_647;
  for (; pid > 2_147_480_000; pid--) {
    try { process.kill(pid, 0); } catch (error) { if (error.code === 'ESRCH') return pid; }
  }
  throw new Error('No inactive process identity found for the fixture.');
}
async function partial(root, record, output = 'expect') {
  await mkdir(path.join(root, 'src'), { recursive: true });
  await writeFile(path.join(root, scaffoldMarker), JSON.stringify(record));
  await writeFile(path.join(root, 'src/example.ts'), output);
}

test('preflight rejects unsafe paths, collisions and excessive output before target creation', async (t) => {
  const root = await fixture(t);
  for (const files of [new Map([['../escape', 'x']]), new Map([['a', 'x'], ['A', 'y']]), new Map([['a', 'x'], ['a/b', 'y']]), new Map([['large', Buffer.alloc(513 * 1024)]]), new Map()]) {
    await assert.rejects(createScaffold(root, files), TypeError);
  }
  assert.throws(() => scaffoldPlan(new Map([[scaffoldMarker, 'x']])), TypeError);
  await assert.rejects(access(root), { code: 'ENOENT' });
});

test('exclusive creators publish one complete target and preserve existing work', async (t) => {
  const root = await fixture(t);
  const files = new Map([['src/example.ts', 'expected']]);
  const result = await Promise.allSettled([createScaffold(root, files), createScaffold(root, files)]);
  assert.equal(result.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.equal(result.find(({ status }) => status === 'rejected').reason.code, 'EEXIST');
  assert.equal(await readFile(path.join(root, 'src/example.ts'), 'utf8'), 'expected');
  assert.deepEqual(await scaffoldStatus(root), { root, partial: false });
  await assert.rejects(createScaffold(root, files), { code: 'EEXIST' });
});

test('cancellation settles owned writes, cleans the target, and allows retry', async (t) => {
  const root = await fixture(t);
  let calls = 0;
  const signal = { throwIfAborted() { if (++calls === 3) throw new DOMException('Cancelled', 'AbortError'); } };
  await assert.rejects(createScaffold(root, new Map([['a', 'first'], ['src/b', 'second']]), { signal }), { name: 'AbortError' });
  await assert.rejects(access(root), { code: 'ENOENT' });
  await createScaffold(root, new Map([['a', 'retry']]));
  assert.equal(await readFile(path.join(root, 'a'), 'utf8'), 'retry');
});

test('crash-left partial bytes require matching token and recover without process memory', async (t) => {
  const root = await fixture(t);
  const record = marker(deadPID());
  await partial(root, record);
  const status = await scaffoldStatus(root);
  assert.equal(status.partial, true);
  assert.equal(status.active, false);
  await assert.rejects(recoverScaffold(root, 'wrong'), /matching/u);
  await recoverScaffold(root, status.token);
  await assert.rejects(access(root), { code: 'ENOENT' });
});

test('recovery can resume a crashed recovery owner but refuses a live recovery owner', async (t) => {
  const root = await fixture(t);
  const record = marker(deadPID());
  await partial(root, record);
  const lock = path.join(root, '.platform-scaffold-recovery');
  await writeFile(lock, JSON.stringify({ pid: process.pid, token: record.token }));
  await assert.rejects(recoverScaffold(root, record.token), /already active/u);
  await writeFile(lock, JSON.stringify({ pid: deadPID(), token: record.token }));
  await recoverScaffold(root, record.token);
  await assert.rejects(access(root), { code: 'ENOENT' });
});

test('recovery rejects live creators, foreign entries, changed content and symlinks before deletion', async (t) => {
  const root = await fixture(t);
  const record = marker(process.pid);
  await partial(root, record, 'expected');
  await assert.rejects(recoverScaffold(root, record.token), /inactive/u);
  record.pid = deadPID();
  await writeFile(path.join(root, scaffoldMarker), JSON.stringify(record));
  await writeFile(path.join(root, 'foreign.txt'), 'preserve');
  await assert.rejects(recoverScaffold(root, record.token), /unrelated/u);
  assert.equal(await readFile(path.join(root, 'src/example.ts'), 'utf8'), 'expected');
  await rm(path.join(root, 'foreign.txt'));
  await writeFile(path.join(root, 'src/example.ts'), 'modified');
  await assert.rejects(recoverScaffold(root, record.token), /changed/u);
  await rm(path.join(root, 'src/example.ts'));
  await symlink(path.dirname(root), path.join(root, 'src/example.ts'), process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(recoverScaffold(root, record.token), /symbolic/u);
});

test('a failed output collision retains unrelated work and a recoverable ownership marker', async (t) => {
  const root = await fixture(t);
  let calls = 0;
  const signal = { throwIfAborted() {
    if (++calls === 2) { mkdirSync(path.join(root, 'src')); writeFileSync(path.join(root, 'src/example.ts'), 'foreign'); }
  } };
  await assert.rejects(createScaffold(root, new Map([['src/example.ts', 'expected']]), { signal }), AggregateError);
  assert.equal(await readFile(path.join(root, 'src/example.ts'), 'utf8'), 'foreign');
  assert.equal((await scaffoldStatus(root)).partial, true);
  assert.deepEqual((await readdir(root)).sort(), [scaffoldMarker, 'src'].sort());
});

test('malformed ownership metadata fails closed and keeps the target for inspection', async (t) => {
  const root = await fixture(t);
  await mkdir(root);
  await writeFile(path.join(root, scaffoldMarker), '{interrupted');
  await writeFile(path.join(root, 'unrelated.txt'), 'preserve');
  await assert.rejects(scaffoldStatus(root), SyntaxError);
  await assert.rejects(recoverScaffold(root, 'unknown'), SyntaxError);
  assert.equal(await readFile(path.join(root, 'unrelated.txt'), 'utf8'), 'preserve');
});
