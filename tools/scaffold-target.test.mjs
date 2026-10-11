import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { access, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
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

function scaffoldProcess(root, scenario, expectedStatus) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const child = spawnSync(process.execPath, [fileURLToPath(new URL('./scaffold-fault-process.mjs', import.meta.url)), root, JSON.stringify(scenario)], {
    env, encoding: 'utf8', timeout: 10_000, maxBuffer: 32 * 1024, windowsHide: true
  });
  assert.ifError(child.error);
  assert.equal(child.signal, null);
  assert.equal(child.status, expectedStatus, child.stderr || child.stdout);
  assert.equal(child.stderr, '');
  return JSON.parse(child.stdout);
}

function faultProcess(root, scenario) {
  const result = scaffoldProcess(root, scenario, 1);
  assert.equal(result.success, false);
  assert.equal(result.faults, 1, 'The intended real filesystem operation must be reached.');
  assert.ok(result.errors.some(({ code }) => code === 'ENOSPC'));
  return result;
}

function recoverProcess(root, token) {
  const result = scaffoldProcess(root, { target: 'lock', method: 'recover', token }, 0);
  assert.equal(result.success, true);
  assert.equal(result.faults, 0);
  assert.equal(result.result.recovered, true);
}

async function retryCreate(root) {
  const result = await createScaffold(root, new Map([['src/example.ts', 'expected']]));
  assert.deepEqual(result.files, ['src/example.ts']);
  assert.equal(await readFile(path.join(root, 'src/example.ts'), 'utf8'), 'expected');
  assert.deepEqual(await scaffoldStatus(root), { root, partial: false });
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

test('operational marker and output write, sync and close failures never publish success and permit one explicit retry', async (t) => {
  for (const target of ['marker', 'output']) {
    for (const method of ['write', 'sync', 'close']) {
      await t.test(`${target} ${method}`, async (t) => {
        const root = await fixture(t);
        faultProcess(root, { target, method });
        await assert.rejects(access(root), { code: 'ENOENT' });
        await retryCreate(root);
      });
    }
  }
});

test('operational recovery lock write, sync and close failures preserve owned output and allow explicit recovery after restart', async (t) => {
  for (const method of ['write', 'sync', 'close']) {
    await t.test(method, async (t) => {
      const root = await fixture(t);
      const record = marker(deadPID());
      await partial(root, record);
      faultProcess(root, { target: 'lock', method, token: record.token });
      assert.equal(await readFile(path.join(root, 'src/example.ts'), 'utf8'), 'expect');
      assert.equal((await scaffoldStatus(root)).token, record.token);
      await assert.rejects(access(path.join(root, '.platform-scaffold-recovery')), { code: 'ENOENT' });
      await recoverScaffold(root, record.token);
      await assert.rejects(access(root), { code: 'ENOENT' });
      await retryCreate(root);
    });
  }
});

test('persistent disk-full cleanup keeps valid ownership and the original failure for bounded recovery after restart', async (t) => {
  for (const target of ['marker', 'output', 'lock']) {
    await t.test(target, async (t) => {
      const root = await fixture(t);
      const record = marker(deadPID());
      if (target === 'lock') await partial(root, record);
      const result = faultProcess(root, { target, method: target === 'output' ? 'write' : 'sync', cleanupFails: true, token: record.token });
      assert.ok(result.cleanupFaults > 0);
      assert.ok(result.errors.filter(({ code }) => code === 'ENOSPC').length >= 2, 'Both write and cleanup evidence must survive.');
      const status = await scaffoldStatus(root);
      assert.equal(status.partial, true);
      assert.equal(status.active, false);
      await recoverScaffold(root, status.token);
      await assert.rejects(access(root), { code: 'ENOENT' });
      await retryCreate(root);
    });
  }
});

test('operational partial write preserves foreign output and refuses recovery until the foreign owner removes it', async (t) => {
  const root = await fixture(t);
  faultProcess(root, { target: 'output', method: 'write', foreign: true });
  const status = await scaffoldStatus(root);
  assert.equal(status.active, false);
  assert.equal(await readFile(path.join(root, 'foreign.txt'), 'utf8'), 'preserve');
  await assert.rejects(recoverScaffold(root, status.token), /unrelated/u);
  assert.equal(await readFile(path.join(root, 'foreign.txt'), 'utf8'), 'preserve');
  await rm(path.join(root, 'foreign.txt'));
  await recoverScaffold(root, status.token);
  await retryCreate(root);
});

test('interrupted marker plus failed cleanup stays inspectable and never invents a recovery token', async (t) => {
  const root = await fixture(t);
  const result = faultProcess(root, { target: 'marker', method: 'write', cleanupFails: true, foreign: true });
  assert.match(result.errors[0].message, /recover only with a valid ownership token/u);
  assert.equal(await readFile(path.join(root, scaffoldMarker), 'utf8'), '{"ver');
  await assert.rejects(scaffoldStatus(root), SyntaxError);
  await assert.rejects(recoverScaffold(root, 'invented'), SyntaxError);
  assert.equal(await readFile(path.join(root, 'foreign.txt'), 'utf8'), 'preserve');
});

test('simultaneous operational write and close failures retain both causes and clean owned output', async (t) => {
  const root = await fixture(t);
  const result = faultProcess(root, { target: 'output', method: 'write', closeAlsoFails: true });
  assert.ok(result.errors.some(({ message }) => message === 'Injected ENOSPC during write'));
  assert.ok(result.errors.some(({ message }) => message === 'Injected ENOSPC during close'));
  await assert.rejects(access(root), { code: 'ENOENT' });
  await retryCreate(root);
});

test('recovery marker unlink failure retains its retry token and holds ownership until cleanup settles', async (t) => {
  const root = await fixture(t);
  const record = marker(deadPID());
  await partial(root, record);
  const result = faultProcess(root, { target: 'marker', method: 'unlink', token: record.token, concurrent: true });
  assert.match(result.concurrentFailure, /already active/u);
  assert.deepEqual(JSON.parse(await readFile(path.join(root, scaffoldMarker), 'utf8')), record);
  assert.equal((await scaffoldStatus(root)).token, record.token);
  await assert.rejects(access(path.join(root, '.platform-scaffold-recovery')), { code: 'ENOENT' });
  await assert.rejects(access(path.join(root, 'src')), { code: 'ENOENT' });
  recoverProcess(root, record.token);
  await assert.rejects(access(root), { code: 'ENOENT' });
  await retryCreate(root);
});

test('recovery lock unlink failure preserves both failure causes and makes missing-marker inspection explicit', async (t) => {
  for (const cleanupFails of [false, true]) {
    await t.test(cleanupFails ? 'persistent lock cleanup failure' : 'transient lock cleanup failure', async (t) => {
      const root = await fixture(t);
      const record = marker(deadPID());
      await partial(root, record);
      const result = faultProcess(root, { target: 'lock', method: 'unlink', token: record.token, cleanupFails });
      assert.match(result.errors[0].message, /ownership marker.*inspection; token recovery is unavailable/u);
      assert.ok(result.errors.some(({ message }) => message === 'Injected ENOSPC during unlink'));
      assert.equal(result.errors.some(({ message }) => message === 'Injected ENOSPC during cleanup'), cleanupFails);
      assert.deepEqual(await scaffoldStatus(root), { root, partial: false });
      await assert.rejects(recoverScaffold(root, record.token), /matching/u);
      await assert.rejects(createScaffold(root, new Map([['src/example.ts', 'expected']])), { code: 'EEXIST' });
      assert.deepEqual(await readdir(root), cleanupFails ? ['.platform-scaffold-recovery'] : []);
      if (cleanupFails) {
        const owner = JSON.parse(await readFile(path.join(root, '.platform-scaffold-recovery'), 'utf8'));
        assert.equal(owner.token, record.token);
        assert.throws(() => process.kill(owner.pid, 0), { code: 'ESRCH' });
      }
    });
  }
});
