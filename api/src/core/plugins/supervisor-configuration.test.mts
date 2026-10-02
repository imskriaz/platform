import assert from 'node:assert/strict';
import test from 'node:test';
import { PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS, pluginSupervisorResourceConfiguration,
  validatePluginSupervisorResourceConfiguration } from './supervisor-configuration.ts';

test('Plugin supervisor has one immutable bounded configuration', () => {
  assert.deepEqual(pluginSupervisorResourceConfiguration({}), PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS);
  const value = pluginSupervisorResourceConfiguration({ PLUGIN_MAX_WORKERS: '8', PLUGIN_MAX_STARTING_WORKERS: '2',
    PLUGIN_WORKER_HEAP_MIB: '64', PLUGIN_WORKER_HEAP_BUDGET_MIB: '512', PLUGIN_MAX_INVOCATION_HOST_CALLS: '12' });
  assert.equal(value.maxWorkers, 8); assert.equal(value.maxStarting, 2);
  assert.equal(value.heapBudgetMiB, 512); assert.equal(value.maxHostCallsPerInvocation, 12);
  assert.ok(Object.isFrozen(value));
});

test('Plugin supervisor rejects malformed, excessive and inconsistent budgets', () => {
  for (const raw of ['', '0', '-1', '1.5', ' 8', '65', '999999999999999999']) {
    assert.throws(() => pluginSupervisorResourceConfiguration({ PLUGIN_MAX_WORKERS: raw }));
  }
  for (const change of [{ maxWorkers: 2 }, { heapBudgetMiB: 32 }, { maxInvocations: 1 },
    { restartBackoffMaxMs: 10 }, { maxTransactionCommands: 257 }, { cancellationGraceMs: 0 }]) {
    assert.throws(() => validatePluginSupervisorResourceConfiguration({ ...PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS, ...change }));
  }
});
