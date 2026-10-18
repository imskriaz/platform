import assert from 'node:assert/strict';
import test from 'node:test';

import {
  processCommandLine,
  powershellProcessCommandLine,
  processCommandMatchesRecord,
  processMatchesRecord,
  pidIsRunning,
  lockOwnerIsActive,
  cleanupFailedRuntimeStart,
  cleanupFailedRuntimeReadiness,
  ProcessOwnershipUnavailableError,
  notificationWorkerReady,
  waitForNotificationWorkerReadiness,
} from './platform.mjs';

test('PowerShell process inspection accepts only successful nonempty native output', () => {
  const calls = [];
  const line = '"C:\\Program Files\\nodejs\\node.exe" D:\\platform\\server.mjs';
  assert.equal(powershellProcessCommandLine(1234, (command, args, options) => {
    calls.push(command);
    assert.equal(options.timeout, 5000); assert.equal(options.windowsHide, true);
    assert(args.includes('Hidden')); assert(args.at(-1).includes('ProcessId = 1234'));
    return { status: 0, stdout: ` ${line}\r\n` };
  }), line);
  assert.deepEqual(calls, ['pwsh.exe']);
});

test('unavailable, timed-out and empty PowerShell 7 inspection falls back once', () => {
  for (const first of [{ status: null, error: { code: 'ENOENT' }, stdout: 'untrusted' },
    { status: null, error: { code: 'ETIMEDOUT' }, stdout: 'untrusted' }, { status: 0, stdout: '  ' },
    new Error('inspection failed')]) {
    const calls = [];
    assert.equal(powershellProcessCommandLine(1234, (command, _args, options) => {
      calls.push(command); assert.equal(options.timeout, 5000);
      if (calls.length === 1) { if (first instanceof Error) throw first; return first; }
      return { status: 0, stdout: 'node server.mjs' };
    }), 'node server.mjs');
    assert.deepEqual(calls, ['pwsh.exe', 'powershell.exe']);
  }
});

test('failed readers preserve unknown ownership and malformed PIDs never invoke a reader', () => {
  let calls = 0;
  assert.equal(powershellProcessCommandLine(process.pid, () => { calls++; return { status: 1, stdout: 'untrusted' }; }), '');
  assert.equal(calls, 2);
  assert.throws(() => processMatchesRecord({ pid: process.pid, command: 'node', args: ['server.mjs'] },
    () => powershellProcessCommandLine(process.pid, () => ({ status: 1, stdout: 'untrusted' }))), /cannot verify ownership/u);
  for (const pid of [undefined, null, '1', '1;exit', 0, -1, 1.5, NaN, Infinity, 2_147_483_648]) {
    assert.equal(powershellProcessCommandLine(pid, () => { throw new Error('must not invoke'); }), '');
  }
});

test('process ownership requires the complete recorded command and arguments', () => {
  const record = {
    command: 'C:\\Program Files\\nodejs\\node.exe',
    args: ['D:\\platform\\tools\\platform.mjs', 'start'],
  };

  assert.equal(processCommandMatchesRecord(
    record,
    '"C:\\Program Files\\nodejs\\node.exe" D:\\platform\\tools\\platform.mjs start',
  ), true);
  assert.equal(processCommandMatchesRecord(
    record,
    '"C:\\Program Files\\nodejs\\node.exe" D:\\other\\server.mjs start',
  ), false);
  assert.equal(
    processCommandMatchesRecord({ command: 'node', args: [] }, 'node unrelated.mjs'),
    false,
  );
});

test('worker readiness re-inspects unavailable ownership within its unchanged deadline', async () => {
  const worker = { record: { pid: process.pid, command: 'node', args: ['worker.mjs'] }, environment: {} };
  let inspection = '';
  let heartbeat = false;
  let markerReads = 0;
  const check = () => notificationWorkerReady(worker, {
    matches: (record) => processMatchesRecord(record, () => inspection),
    healthy: (environment, _now, pid) => {
      assert.equal(environment, worker.environment); assert.equal(pid, process.pid);
      markerReads++; return heartbeat;
    },
  });
  await waitForNotificationWorkerReadiness(check, async (_name, poll, timeoutMs) => {
    assert.equal(timeoutMs, 60000);
    assert.equal(await poll(), false); assert.equal(markerReads, 0);
    inspection = 'node worker.mjs';
    assert.equal(await poll(), false); assert.equal(markerReads, 1);
    heartbeat = true;
    assert.equal(await poll(), true); assert.equal(markerReads, 2);
  });
});

test('worker readiness never accepts foreign, malformed or persistently unavailable ownership', async () => {
  const record = { pid: process.pid, command: 'node', args: ['worker.mjs'] };
  const check = (inspection, change = {}) => notificationWorkerReady({ record: { ...record, ...change }, environment: {} }, {
    matches: (value) => processMatchesRecord(value, () => inspection),
    healthy: () => assert.fail('Unverified ownership must not read or accept a heartbeat'),
  });
  assert.equal(check('node unrelated.mjs'), false);
  for (const empty of ['', ' ', null, undefined]) {
    assert.throws(() => processMatchesRecord(record, () => empty), ProcessOwnershipUnavailableError);
    assert.equal(check(empty), false);
  }
  for (const change of [{ command: undefined }, { args: [] }, { args: [false] }]) {
    assert.throws(() => check('', change), (error) => error instanceof Error && !(error instanceof ProcessOwnershipUnavailableError));
  }
  const failure = new Error('Native inspection failed');
  assert.throws(() => notificationWorkerReady({ record }, { matches: () => { throw failure; } }), (error) => error === failure);
  await assert.rejects(waitForNotificationWorkerReadiness(() => check(''), async (_name, poll, timeoutMs) => {
    assert.equal(timeoutMs, 60000);
    for (let elapsed = 0; elapsed < timeoutMs; elapsed += 500) assert.equal(await poll(), false);
    throw new Error('Readiness deadline reached');
  }), /Readiness deadline reached/u);
});

test('Windows process ownership can inspect a running process headlessly', {
  skip: process.platform !== 'win32',
}, () => {
  assert.match(processCommandLine(process.pid), /node(?:\.exe)?/iu);
});

test('inaccessible live process ownership is never treated as stale', () => {
  const record = { pid: process.pid, command: 'node', args: ['platform.mjs'] };
  for (const unavailable of ['', '  ', undefined, null]) {
    assert.throws(() => processMatchesRecord(record, () => unavailable), /cannot verify ownership/u);
    assert.equal(lockOwnerIsActive(record, () => unavailable), true);
  }
  assert.equal(processMatchesRecord(record, () => 'node platform.mjs start'), true);
  assert.equal(processMatchesRecord(record, () => 'node unrelated.mjs'), false);
  assert.equal(lockOwnerIsActive({ ...record, operation: 'start' }, () => 'node platform.mjs start'), true);
  assert.equal(lockOwnerIsActive({ ...record, operation: 'start' }, () => 'node unrelated.mjs'), false);
  assert.equal(lockOwnerIsActive({ ...record, operation: 'start' }, () => 'node platform.mjs build'), false);
  assert.throws(() => lockOwnerIsActive(record, () => { throw new Error('inspection failed'); }), /inspection failed/u);
  for (const change of [{ command: undefined }, { args: undefined }, { args: [] }, { args: [false] }]) {
    assert.throws(() => processMatchesRecord({ ...record, ...change }, () => 'node platform.mjs start'), /cannot verify ownership/u);
  }
});

test('permission-denied liveness remains live while missing and malformed PIDs are stale', (context) => {
  const probe = context.mock.method(process, 'kill', () => { throw Object.assign(new Error('denied'), { code: 'EPERM' }); });
  assert.equal(pidIsRunning(1234), true);
  assert.equal(lockOwnerIsActive({ pid: 1234 }, () => ''), true);
  assert.throws(() => processMatchesRecord({ pid: 1234, command: 'node', args: ['platform.mjs'] }, () => ''), /cannot verify ownership/u);
  for (const pid of [undefined, null, '1234', -1, 0, 1.5, NaN, Infinity, 2_147_483_648]) assert.equal(pidIsRunning(pid), false);
  for (const code of ['EACCES', 'EIO']) {
    probe.mock.mockImplementation(() => { throw Object.assign(new Error('unavailable'), { code }); });
    assert.equal(pidIsRunning(1234), true);
  }
  probe.mock.mockImplementation(() => { throw Object.assign(new Error('missing'), { code: 'ESRCH' }); });
  assert.equal(pidIsRunning(1234), false);
  assert.equal(processMatchesRecord({ pid: 1234 }, () => { throw new Error('must not inspect dead PID'); }), false);
  assert.equal(lockOwnerIsActive({ pid: 1234 }, () => { throw new Error('must not inspect dead PID'); }), false);
});

test('readiness cleanup preserves the original failure and never touches another runtime record', (context) => {
  context.mock.method(console, 'warn', () => undefined);
  const failure = new Error('Node readiness deadline reached');
  for (const name of ['web', 'notification-worker']) {
    for (const unknown of [false, true]) {
      const web = { pid: 1234, identity: 'web', startedAt: 'before' };
      const worker = { pid: 5678, identity: 'worker', startedAt: 'after' };
      const state = { processes: { web, 'notification-worker': worker } };
      const target = state.processes[name]; const visited = []; const persisted = [];
      assert.throws(() => cleanupFailedRuntimeReadiness(state, name, failure, (current, previous) =>
        cleanupFailedRuntimeStart(current, previous, {
          stopOwned: (record) => { visited.push(record); if (unknown) throw new ProcessOwnershipUnavailableError(record.pid); },
          matches: () => false, persist: (value) => persisted.push(value),
        })), (error) => error === failure);
      assert.deepEqual(visited, [target]); assert.deepEqual(persisted, [state]);
      assert.equal(state.processes[name], unknown ? target : undefined);
      const other = name === 'web' ? 'notification-worker' : 'web';
      assert.equal(state.processes[other], other === 'web' ? web : worker);
    }
  }
});

test('readiness and state persistence failures retain both causes without deleting unknown processes', () => {
  const failure = new Error('Node readiness deadline reached');
  const storage = new Error('State storage full');
  const record = { pid: 1234, identity: 'web', startedAt: 'before' };
  const state = { processes: { web: record } };
  assert.throws(() => cleanupFailedRuntimeReadiness(state, 'web', failure, () => { throw storage; }), (error) => {
    assert.ok(error instanceof AggregateError); assert.equal(error.cause, failure);
    assert.deepEqual(error.errors, [failure, storage]); return true;
  });
  assert.equal(state.processes.web, record);
});

test('failed-start cleanup persists unverifiable live records and removes only confirmed stale records', (context) => {
  const warning = context.mock.method(console, 'warn', () => undefined);
  const existing = { pid: 1234, identity: 'existing', startedAt: 'before' };
  const changed = { pid: 5678, identity: 'new', startedAt: 'after' };
  for (const failingPhase of ['stop', 'inspection', 'none']) {
    const state = { processes: { web: changed, 'notification-worker': existing } };
    const saved = [];
    const visited = [];
    cleanupFailedRuntimeStart(state, { 'notification-worker': existing }, {
      stopOwned: (record) => { visited.push(record); if (failingPhase === 'stop') throw new Error('ownership unavailable'); },
      matches: () => { if (failingPhase === 'inspection') throw new Error('ownership unavailable'); return false; },
      persist: (value) => saved.push(value),
    });
    assert.deepEqual(visited, [changed]);
    assert.equal(state.processes['notification-worker'], existing);
    assert.equal(state.processes.web, failingPhase === 'none' ? undefined : changed);
    assert.deepEqual(saved, [state]);
  }
  assert.equal(warning.mock.callCount(), 2);
});
