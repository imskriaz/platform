import assert from 'node:assert/strict';
import test from 'node:test';
import {
  dependenciesNeedingActivation,
  moduleLifecycleAction,
  packageDependencyState,
} from './moduleLifecycleUI.ts';

const inactive = {
  available: true,
  exact_state: 'inherit' as const,
  effective_state: 'disabled' as const,
  blockers: [] as Array<{ code: string }>,
};

test('does not expose Site activation for Network-only modules', () => {
  assert.deepEqual(
    moduleLifecycleAction({ ...inactive, blockers: [{ code: 'scope_not_supported' }] }, 'site'),
    { desiredState: null, disabled: true, statusLabel: 'Network only', inheritAllowed: false },
  );
});

test('does not expose a Site override for a Network-activated module', () => {
  assert.deepEqual(
    moduleLifecycleAction({
      ...inactive,
      exact_state: 'disabled',
      effective_state: 'enabled',
      blockers: [{ code: 'network_activated' }],
    }, 'site'),
    { desiredState: null, disabled: true, statusLabel: 'Active across Network', inheritAllowed: false },
  );
});

test('applies dependency blockers only to the unsafe direction', () => {
  const inactiveWithDependent = moduleLifecycleAction({
    ...inactive,
    blockers: [{ code: 'active_dependent' }],
  }, 'site');
  assert.equal(inactiveWithDependent.desiredState, 'enabled');
  assert.equal(inactiveWithDependent.disabled, false);

  const activeWithMissingDependency = moduleLifecycleAction({
    ...inactive,
    exact_state: 'enabled',
    effective_state: 'enabled',
    blockers: [{ code: 'dependency_inactive' }],
  }, 'site');
  assert.equal(activeWithMissingDependency.desiredState, 'disabled');
  assert.equal(activeWithMissingDependency.disabled, false);
});

test('allows activation to co-activate inactive dependencies but blocks missing packages', () => {
  const coActivation = moduleLifecycleAction({
    ...inactive,
    blockers: [{ code: 'dependency_inactive', package_key: 'profile' }],
  }, 'network');
  assert.equal(coActivation.desiredState, 'enabled');
  assert.equal(coActivation.disabled, false);

  const missing = moduleLifecycleAction({
    ...inactive,
    blockers: [{ code: 'dependency_unavailable', package_key: 'profile' }],
  }, 'network');
  assert.equal(missing.desiredState, 'enabled');
  assert.equal(missing.disabled, true);
});

test('derives dependency status from the package-key blocker contract', () => {
  const item = {
    dependencies: [
      { key: 'active', version: '1.0.0' },
      { key: 'inactive', version: '2.0.0' },
      { key: 'missing', version: '3.0.0' },
    ],
    blockers: [
      { code: 'dependency_inactive', package_key: 'inactive' },
      { code: 'dependency_unavailable', package_key: 'missing' },
    ],
  };

  assert.equal(packageDependencyState(item, 'active'), 'active');
  assert.equal(packageDependencyState(item, 'inactive'), 'needs_activation');
  assert.equal(packageDependencyState(item, 'missing'), 'unavailable');
  assert.deepEqual(dependenciesNeedingActivation(item), [{ key: 'inactive', version: '2.0.0' }]);
});
