import assert from 'node:assert/strict';
import test from 'node:test';
import { INSTALLATION_PLAN_BYTE_BUDGET, INSTALLATION_PLAN_EXPANDED_BYTE_BUDGET, INSTALLATION_OPERATION_BOUNDS, installationResourceConfiguration } from './configuration.ts';

test('installation plan byte policy has one bounded frozen startup configuration', () => {
  const defaults = installationResourceConfiguration({});
  assert.equal(defaults.maxPlanBytes, INSTALLATION_PLAN_BYTE_BUDGET.default);
  assert.ok(Object.isFrozen(defaults));
  for (const bytes of [INSTALLATION_PLAN_BYTE_BUDGET.minimum, INSTALLATION_PLAN_BYTE_BUDGET.default, INSTALLATION_PLAN_BYTE_BUDGET.maximum]) {
    assert.equal(installationResourceConfiguration({ EXTENSION_INSTALL_MAX_PLAN_BYTES: String(bytes) }).maxPlanBytes, bytes);
  }
  for (const value of ['', ' ', '01', '+1048576', '1e8', '1048576.0', 'NaN', 'Infinity', '1048575', '1073741825', '9007199254740992']) {
    assert.throws(() => installationResourceConfiguration({ EXTENSION_INSTALL_MAX_PLAN_BYTES: value }), /EXTENSION_INSTALL_MAX_PLAN_BYTES/u);
  }
});

test('expanded file plan configuration is independent from compressed archive bytes and bounded', () => {
  assert.equal(installationResourceConfiguration({}).maxPlanExpandedBytes, INSTALLATION_PLAN_EXPANDED_BYTE_BUDGET.default);
  for (const value of [INSTALLATION_PLAN_EXPANDED_BYTE_BUDGET.minimum, INSTALLATION_PLAN_EXPANDED_BYTE_BUDGET.maximum]) {
    assert.equal(installationResourceConfiguration({ EXTENSION_INSTALL_MAX_EXPANDED_BYTES: String(value) }).maxPlanExpandedBytes, value);
  }
  for (const value of ['', '0', '1048575', '2147483649', '+1048576', '1e8', '1048576.1']) {
    assert.throws(() => installationResourceConfiguration({ EXTENSION_INSTALL_MAX_EXPANDED_BYTES: value }), /EXTENSION_INSTALL_MAX_EXPANDED_BYTES/u);
  }
});

test('operation deadline, cleanup grace and shared concurrency reject malformed or unbounded configuration', () => {
  const fields = [
    ['EXTENSION_INSTALL_TIMEOUT_MS', 'timeoutMs'],
    ['EXTENSION_INSTALL_SETTLEMENT_GRACE_MS', 'settlementGraceMs'],
    ['EXTENSION_INSTALL_CONCURRENCY', 'maxConcurrent'],
  ] as const;
  for (const [name, field] of fields) {
    const bounds = INSTALLATION_OPERATION_BOUNDS[field];
    assert.equal(installationResourceConfiguration({})[field], bounds.default);
    for (const value of [bounds.minimum, bounds.maximum]) assert.equal(installationResourceConfiguration({ [name]: String(value) })[field], value);
    for (const raw of ['', '0', '-1', ' 50', '+50', '1.5', '1e3', 'NaN', String(bounds.minimum - 1), String(bounds.maximum + 1)]) {
      assert.throws(() => installationResourceConfiguration({ [name]: raw }), (error) => error instanceof Error && error.message.includes(name));
    }
  }
});
