import assert from 'node:assert/strict';
import test from 'node:test';
import { isWorkerStartupFailureCode, workerStartupFailureCode } from './worker-startup-failure.ts';

test('startup failures retain allowlisted Plugin and database causes without error text', () => {
  for (const diagnosticCode of ['worker.start_failed', 'worker.start_timeout', 'worker.exited', 'worker.overloaded', 'worker.restart_backoff']) {
    assert.equal(workerStartupFailureCode(Object.assign(new Error('private plugin path'), { diagnosticCode })), diagnosticCode);
  }
  for (const code of ['08006', '28P01', '42P01', '42501', '53300', '55P03', '57014', '57P01']) {
    const database = Object.assign(new Error('private database connection'), { code });
    const wrapped = Object.assign(new Error('private release metadata', { cause: database }), { diagnosticCode: 'worker.start_failed' });
    assert.equal(workerStartupFailureCode(wrapped), `postgres.${code}`);
  }
  assert.equal(workerStartupFailureCode({ code: 'migration_ledger_conflict' }), 'lifecycle.migration_ledger_conflict');
  for (const value of [undefined, null, true, 42, 'private secret', [], new Error('password'), { diagnosticCode: 'private.secret' }, { code: 'secret' }, { code: '08006\n' }]) {
    assert.equal(workerStartupFailureCode(value), 'startup.failed');
  }
  for (const value of ['startup.failed', 'postgres.08006', 'worker.start_failed', 'lifecycle.timeout']) assert.ok(isWorkerStartupFailureCode(value));
  for (const value of [null, {}, 'password', 'postgres.99999', 'worker.arbitrary', 'worker.start_failed\n']) assert.equal(isWorkerStartupFailureCode(value), false);
});

test('malformed, cyclic, throwing and oversized cause chains stay bounded and data-only', () => {
  const cycle: { cause?: unknown; code: string } = { code: '53300' }; cycle.cause = cycle;
  assert.equal(workerStartupFailureCode(cycle), 'postgres.53300');
  let accessors = 0;
  const accessorsOnly = Object.defineProperties({}, Object.fromEntries(['diagnosticCode', 'code', 'cause'].map((key) => [key, { get() { accessors++; throw new Error('secret accessor'); } }])));
  assert.equal(workerStartupFailureCode(accessorsOnly), 'startup.failed'); assert.equal(accessors, 0);
  const throwing = new Proxy({}, { getOwnPropertyDescriptor() { throw new Error('private proxy'); } });
  assert.equal(workerStartupFailureCode(throwing), 'startup.failed');
  const revoked = Proxy.revocable({}, {}); revoked.revoke();
  assert.equal(workerStartupFailureCode(revoked.proxy), 'startup.failed');
  let chain: object = { code: '08006' };
  for (let index = 0; index < 8; index++) chain = { cause: chain };
  assert.equal(workerStartupFailureCode(chain), 'startup.failed');
  assert.equal(workerStartupFailureCode({ diagnosticCode: 'worker.exited', cause: chain }), 'worker.exited');
  assert.equal(workerStartupFailureCode(Object.create({ code: '08006' })), 'startup.failed');
});
