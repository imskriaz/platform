import assert from 'node:assert/strict';
import test from 'node:test';
import { InstallationOperations } from './operations.ts';
import { installationResourceConfiguration } from './configuration.ts';
import { MarketplaceInstallationTimeoutError, MarketplaceInstallationUnresponsiveError } from './errors.ts';
import { applicationReady } from '../platform/readiness.ts';
import { registerRuntimeFailureHandler, runtimeFailed, type RuntimeFailureCode } from '../platform/runtime-failure.ts';

test('default installation cleanup failure closes readiness and new admission without releasing physical work', async () => {
  assert.equal(runtimeFailed(), false);
  const failures: RuntimeFailureCode[] = [];
  const unregister = registerRuntimeFailureHandler((code) => { failures.push(code); });
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => { finish = resolve; });
  const operations = new InstallationOperations(installationResourceConfiguration({ EXTENSION_INSTALL_TIMEOUT_MS: '50', EXTENSION_INSTALL_SETTLEMENT_GRACE_MS: '50' }));
  const pending = operations.run('plugin', 'sample', '1', async ({ assertActive }) => { await gate; assertActive(); return true; });
  try {
    await assert.rejects(pending, MarketplaceInstallationTimeoutError);
    assert.deepEqual(failures, ['extension_installation_unresponsive']);
    assert.equal(runtimeFailed(), true);
    assert.equal(operations.snapshot().active, 1);
    assert.equal(await applicationReady({ query: async () => { throw new Error('Unavailable runtime must not query storage'); } }), false);
    await assert.rejects(operations.run('language', 'sample', '1', async () => true), MarketplaceInstallationUnresponsiveError);
    const replacementAuthority = new InstallationOperations(installationResourceConfiguration({}));
    await assert.rejects(replacementAuthority.run('theme', 'sample', '1', async () => true), MarketplaceInstallationUnresponsiveError);
  } finally {
    finish(); await new Promise<void>((resolve) => setImmediate(resolve)); unregister();
  }
  assert.equal(operations.snapshot().active, 0);
  assert.deepEqual(failures, ['extension_installation_unresponsive']);
  assert.equal(runtimeFailed(), true);
});
