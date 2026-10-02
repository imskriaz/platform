import assert from 'node:assert/strict';
import test from 'node:test';
import { registerRuntimeFailureHandler, reportRuntimeFailure, runtimeFailed } from './runtime-failure.ts';

test('unresponsive work poisons readiness and invokes the process supervisor once', () => {
  assert.equal(runtimeFailed(), false);
  const failures: string[] = [];
  const release = registerRuntimeFailureHandler((code) => failures.push(code));
  assert.throws(() => registerRuntimeFailureHandler(() => {}), /already registered/u);
  reportRuntimeFailure('notification_handler_unresponsive');
  reportRuntimeFailure('task_handler_unresponsive');
  assert.equal(runtimeFailed(), true);
  assert.deepEqual(failures, ['notification_handler_unresponsive']);
  release(); release();
  const lateFailures: string[] = [];
  const releaseLate = registerRuntimeFailureHandler((code) => lateFailures.push(code));
  // Unregistering does not repair a poisoned process; replacement is required.
  assert.deepEqual(lateFailures, ['notification_handler_unresponsive']);
  assert.equal(runtimeFailed(), true);
  releaseLate();
});
