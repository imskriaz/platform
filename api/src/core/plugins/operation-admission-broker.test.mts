import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { PluginApplicationBroker } from './application-broker.ts';
import { PostgreSQLPluginActivationRepository } from './activation.ts';
import { applicationManifest as manifest, applicationContext as context, applicationDatabase } from './application-test-fixture.mts';
import { pluginOperationResourceSnapshot, PluginOperationOverloadedError, PluginOperationTimeoutError } from './operation-admission.ts';

function gate() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => { release = resolve; });
  return { promise, release };
}
const environment = { PLUGIN_OPERATION_CONCURRENCY: '1' };

test('all brokers share admission before acquisition and retain it through commit response', async () => {
  const before = pluginOperationResourceSnapshot(); const db = applicationDatabase();
  const acquired = gate(), begin = gate(), committing = gate(), committed = gate(); let transactions = 0;
  const run: typeof db.runTransaction = async (scope, operation) => {
    transactions += 1; acquired.release(); await begin.promise;
    const result = await db.runTransaction(scope, operation); committing.release(); await committed.promise;
    scope.assertActive?.(); return result;
  };
  const activation = new PostgreSQLPluginActivationRepository([manifest], run);
  const first = new PluginApplicationBroker(activation, run, environment);
  const second = new PluginApplicationBroker(activation, run, environment);
  const pending = first.invokeOperation(manifest, context, '9', 'first', undefined, async (_host, _client, current, lifetime) => {
    assert.equal(current.transactionContext?.signal, lifetime.signal);
    assert.equal(lifetime.signal.aborted, false);
    assert.ok(lifetime.deadlineAt > Date.now()); return 'result';
  });
  try {
    await acquired.promise;
    await assert.rejects(second.invokeOperation(manifest, context, '9', 'second', undefined, async () => 'other'), PluginOperationOverloadedError);
    assert.equal(transactions, 1);
    begin.release(); await committing.promise;
    await assert.rejects(second.invokeOperation(manifest, context, '9', 'second', undefined, async () => 'other'), PluginOperationOverloadedError);
    assert.equal(pluginOperationResourceSnapshot().active_operations, before.active_operations + 1);
    committed.release(); assert.equal(await pending, 'result');
    assert.equal(await second.invokeOperation(manifest, context, '9', 'second', undefined, async () => 'other'), 'other');
    assert.equal(transactions, 2);
  } finally { begin.release(); committed.release(); await pending.catch(() => undefined); }
  assert.deepEqual(pluginOperationResourceSnapshot(), before);
});

test('cancelled pool acquisition keeps its slot until settlement and never enters the operation', async () => {
  const before = pluginOperationResourceSnapshot(); const db = applicationDatabase();
  const acquired = gate(), hold = gate(); const controller = new AbortController(); let effects = 0;
  const run: typeof db.runTransaction = async (scope, operation) => {
    acquired.release(); await hold.promise; return db.runTransaction(scope, operation);
  };
  const broker = new PluginApplicationBroker(new PostgreSQLPluginActivationRepository([manifest], run), run, environment);
  const pending = assert.rejects(broker.invokeOperation(manifest, context, '9', 'cancel', controller.signal, async () => { effects += 1; }), /request cancelled/u);
  try {
    await acquired.promise; controller.abort(new Error('request cancelled'));
    assert.equal(pluginOperationResourceSnapshot().active_operations, before.active_operations + 1);
    await assert.rejects(broker.invokeOperation(manifest, context, '9', 'retry', undefined, async () => undefined), PluginOperationOverloadedError);
    hold.release(); await pending; assert.equal(effects, 0);
  } finally { hold.release(); await pending; }
  assert.deepEqual(pluginOperationResourceSnapshot(), before);
});

test('failed invocation retains admission while rollback settles and permits a safe retry', async () => {
  const before = pluginOperationResourceSnapshot(); const db = applicationDatabase();
  const rollingBack = gate(), rolledBack = gate();
  const run: typeof db.runTransaction = async (scope, operation) => {
    try { return await db.runTransaction(scope, operation); }
    catch (error) { rollingBack.release(); await rolledBack.promise; throw error; }
  };
  const broker = new PluginApplicationBroker(new PostgreSQLPluginActivationRepository([manifest], run), run, environment);
  const pending = assert.rejects(broker.invokeOperation(manifest, context, '9', 'failed', undefined, async () => { throw new Error('worker failed'); }), /worker failed/u);
  try {
    await rollingBack.promise;
    await assert.rejects(broker.invokeOperation(manifest, context, '9', 'retry', undefined, async () => undefined), PluginOperationOverloadedError);
    rolledBack.release(); await pending;
    assert.equal(await broker.invokeOperation(manifest, context, '9', 'retry', undefined, async () => 'recovered'), 'recovered');
  } finally { rolledBack.release(); await pending; }
  assert.deepEqual(pluginOperationResourceSnapshot(), before);
});

test('expired requester setup cannot advance to another phase or executable code', async () => {
  const before = pluginOperationResourceSnapshot(); const db = applicationDatabase(); const originalNow = Date.now;
  let effects = 0, languageLocks = 0;
  const run: typeof db.runTransaction = (scope, operation) => db.runTransaction(scope, client => operation({
    query: async (sql: string, values: unknown[]) => {
      const result = await client.query(sql, values);
      if (sql.includes('lock_current_requester')) Date.now = () => originalNow() + 60_001;
      if (sql.includes('pg_advisory_xact_lock')) languageLocks += 1;
      return result;
    },
  } as unknown as PoolClient));
  const broker = new PluginApplicationBroker(new PostgreSQLPluginActivationRepository([manifest], run), run, environment);
  try {
    await assert.rejects(broker.invokeOperation(manifest, context, '9', 'expired', undefined, async () => { effects += 1; }), PluginOperationTimeoutError);
    assert.equal(effects, 0); assert.equal(languageLocks, 0);
  } finally { Date.now = originalNow; }
  assert.deepEqual(pluginOperationResourceSnapshot(), before);
});

test('an inherited cancelled context denies before a client is acquired', async () => {
  const before = pluginOperationResourceSnapshot(); const db = applicationDatabase(); let transactions = 0;
  const controller = new AbortController(); controller.abort(new Error('inherited cancellation'));
  const run: typeof db.runTransaction = async (scope, operation) => { transactions += 1; return db.runTransaction(scope, operation); };
  const broker = new PluginApplicationBroker(new PostgreSQLPluginActivationRepository([manifest], run), run, environment);
  await assert.rejects(broker.invokeOperation(manifest, { ...context, transactionContext: { ...context.transactionContext, signal: controller.signal } },
    '9', 'cancelled', undefined, async () => undefined), /inherited cancellation/u);
  assert.equal(transactions, 0); assert.deepEqual(pluginOperationResourceSnapshot(), before);
});

test('cancellation after commit leaves committed effects intact and releases truthful admission', async () => {
  const before = pluginOperationResourceSnapshot(); const db = applicationDatabase(); const controller = new AbortController();
  const run: typeof db.runTransaction = async (scope, operation) => {
    const result = await db.runTransaction(scope, operation);
    controller.abort(new Error('commit response lost')); return result;
  };
  const broker = new PluginApplicationBroker(new PostgreSQLPluginActivationRepository([manifest], run), run, environment,
    { authorization: { allowed: async () => true } });
  await assert.rejects(broker.invokeOperation(manifest, context, '9', 'committed', controller.signal, async host => host('plugin.tasks.enqueue',
    { key: 'text-analysis.verify', payload: { words: 1, characters: 1 }, deduplicationKey: 'committed' }, new AbortController().signal)), /commit response lost/u);
  assert.equal(db.jobs().length, 1);
  assert.deepEqual(pluginOperationResourceSnapshot(), before);
});
