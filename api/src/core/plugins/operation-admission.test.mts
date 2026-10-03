import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { DEFAULT_POOL_SIZE } from '../../database/pool.ts';
import { admitPluginOperation, pluginOperationResources, pluginOperationResourceSnapshot,
  PluginOperationOverloadedError, PluginOperationTimeoutError } from './operation-admission.ts';

test('operation limits are typed, bounded and derive pool capacity from its authority', () => {
  assert.deepEqual(pluginOperationResources({}), { concurrency: 2, timeoutMs: 5000, cleanupGraceMs: 1000, poolSize: DEFAULT_POOL_SIZE });
  const configured = pluginOperationResources({ PLUGIN_OPERATION_CONCURRENCY: '3', PLUGIN_OPERATION_TIMEOUT_MS: '100',
    PLUGIN_OPERATION_CLEANUP_GRACE_MS: '50', DATABASE_URL: 'postgresql://localhost/test?pool_max_conns=2' });
  assert.deepEqual(configured, { concurrency: 3, timeoutMs: 100, cleanupGraceMs: 50, poolSize: 2 });
  assert.equal(Object.isFrozen(configured), true);
  for (const [key, invalid] of [
    ['PLUGIN_OPERATION_CONCURRENCY', ['0', '17', '1.5', '', '2\n', ' 2']],
    ['PLUGIN_OPERATION_TIMEOUT_MS', ['99', '60001', '100\n', '-100']],
    ['PLUGIN_OPERATION_CLEANUP_GRACE_MS', ['49', '5001', '50\n', 'NaN']],
  ] as const) for (const value of invalid) assert.throws(() => pluginOperationResources({ [key]: value }), /resource limit is invalid/u);
  assert.throws(() => pluginOperationResources({ DATABASE_URL: 'not-a-database' }), /valid PostgreSQL URL/u);
  assert.throws(() => pluginOperationResources({ DATABASE_URL: '' }), /DATABASE_URL is required/u);
});

test('admission has no waiting queue and reserves a non-Plugin pool slot', () => {
  const before = pluginOperationResourceSnapshot();
  const environment = { DATABASE_URL: 'postgresql://localhost/test?pool_max_conns=2' };
  const lease = admitPluginOperation(environment);
  try {
    assert.equal(pluginOperationResourceSnapshot().active_operations, before.active_operations + 1);
    assert.throws(() => admitPluginOperation(environment), PluginOperationOverloadedError);
    assert.throws(() => admitPluginOperation({ DATABASE_URL: 'postgresql://localhost/test?pool_max_conns=1' }), PluginOperationOverloadedError);
  } finally { lease.release(); lease.release(); }
  assert.deepEqual(pluginOperationResourceSnapshot(), before);
  assert.throws(() => lease.assertActive(), PluginOperationOverloadedError);
  const retry = admitPluginOperation(environment); retry.assertActive(); retry.release();
});

test('pre-cancelled and malformed configuration never acquire admission', () => {
  const before = pluginOperationResourceSnapshot();
  const controller = new AbortController(); controller.abort(new Error('request cancelled'));
  assert.throws(() => admitPluginOperation({}, controller.signal), /request cancelled/u);
  assert.throws(() => admitPluginOperation({ PLUGIN_OPERATION_CONCURRENCY: '0' }), /resource limit/u);
  assert.deepEqual(pluginOperationResourceSnapshot(), before);
});

test('cancellation keeps truthful capacity until release and clears cleanup supervision', async () => {
  const before = pluginOperationResourceSnapshot();
  const controller = new AbortController(); let failures = 0;
  const environment = { PLUGIN_OPERATION_CONCURRENCY: '1', PLUGIN_OPERATION_CLEANUP_GRACE_MS: '50' };
  const lease = admitPluginOperation(environment, controller.signal, () => { failures += 1; });
  controller.abort(new Error('request cancelled'));
  assert.equal(lease.signal.aborted, true);
  assert.throws(() => lease.assertActive(), /request cancelled/u);
  assert.throws(() => admitPluginOperation(environment), PluginOperationOverloadedError);
  assert.equal(pluginOperationResourceSnapshot().active_operations, before.active_operations + 1);
  lease.release(); await delay(80);
  assert.equal(failures, 0); assert.deepEqual(pluginOperationResourceSnapshot(), before);
});

test('wall-clock deadline rejects before delayed timers without leaking admission', () => {
  const before = pluginOperationResourceSnapshot(); const originalNow = Date.now;
  const lease = admitPluginOperation({});
  try {
    Date.now = () => lease.deadlineAt;
    assert.throws(() => lease.assertActive(), PluginOperationTimeoutError);
    assert.equal(lease.signal.aborted, true);
  } finally { Date.now = originalNow; lease.release(); }
  assert.deepEqual(pluginOperationResourceSnapshot(), before);
});

test('monotonic deadline survives delayed timers and a backward wall-clock shift, then permits retry after settlement', () => {
  const before = pluginOperationResourceSnapshot(); const originalNow = Date.now;
  const environment = { PLUGIN_OPERATION_TIMEOUT_MS: '100' };
  const lease = admitPluginOperation(environment);
  try {
    Date.now = () => originalNow() - 60_000;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120);
    assert.equal(lease.signal.aborted, false, 'the deadline timer cannot run while the event loop is blocked');
    assert.throws(() => lease.assertActive(), PluginOperationTimeoutError);
    assert.equal(pluginOperationResourceSnapshot().active_operations, before.active_operations + 1);
  } finally { Date.now = originalNow; lease.release(); }
  const retry = admitPluginOperation(environment); retry.assertActive(); retry.release();
  assert.deepEqual(pluginOperationResourceSnapshot(), before);
});
