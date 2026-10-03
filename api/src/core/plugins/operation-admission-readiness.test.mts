import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import type { Pool } from 'pg';
import { registerRuntimeFailureHandler, runtimeFailed, type RuntimeFailureCode } from '../platform/runtime-failure.ts';
import { applicationReady } from '../platform/readiness.ts';
import { admitPluginOperation, pluginOperationResourceSnapshot, PluginOperationOverloadedError } from './operation-admission.ts';

test('unsettled cancellation fails readiness once and retains its physical slot until settlement', async () => {
  const before = pluginOperationResourceSnapshot(); const failures: RuntimeFailureCode[] = [];
  const unregister = registerRuntimeFailureHandler(code => { failures.push(code); });
  const controller = new AbortController();
  const lease = admitPluginOperation({ PLUGIN_OPERATION_CLEANUP_GRACE_MS: '50' }, controller.signal);
  try {
    controller.abort(new Error('request cancelled'));
    const deadline = performance.now() + 5000;
    while (!runtimeFailed()) { assert.ok(performance.now() < deadline); await delay(10); }
    assert.deepEqual(failures, ['plugin_operation_unresponsive']);
    let databaseQueries = 0;
    assert.equal(await applicationReady({ query: async () => { databaseQueries += 1; throw new Error('Readiness must fail before database work.'); } } as unknown as Pick<Pool, 'query'>), false);
    assert.equal(databaseQueries, 0);
    assert.deepEqual(pluginOperationResourceSnapshot(), { active_operations: before.active_operations + 1, accepting: false });
    assert.throws(() => admitPluginOperation({}), PluginOperationOverloadedError);
    lease.release(); await delay(80);
    assert.deepEqual(failures, ['plugin_operation_unresponsive']);
    assert.deepEqual(pluginOperationResourceSnapshot(), { active_operations: before.active_operations, accepting: false });
    assert.throws(() => admitPluginOperation({}), PluginOperationOverloadedError);
  } finally { lease.release(); unregister(); }
});
