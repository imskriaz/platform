import assert from 'node:assert/strict';
import test from 'node:test';
import { InstallationOperations } from './operations.ts';
import { installationResourceConfiguration } from './configuration.ts';
import { MarketplaceInstallBusyError, MarketplaceInstallationTimeoutError, MarketplaceInstallationUnresponsiveError } from './errors.ts';

test('one admission map coalesces duplicates and bounds different owners across all families', async () => {
  const operations = new InstallationOperations(installationResourceConfiguration({ EXTENSION_INSTALL_CONCURRENCY: '2' }));
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => { finish = resolve; });
  let calls = 0;
  const first = operations.run('plugin', 'sample', '1', async () => { calls += 1; await gate; return 'plugin'; });
  const duplicate = operations.run('plugin', 'sample', '1', async () => { throw new Error('Duplicate must not execute'); });
  const second = operations.run('theme', 'sample', '1', async () => { calls += 1; await gate; return 'theme'; });
  try {
    assert.equal(first, duplicate);
    await assert.rejects(operations.run('plugin', 'sample', '2', async () => 'conflict'), MarketplaceInstallBusyError);
    await assert.rejects(operations.run('language', 'sample', '1', async () => 'full'), MarketplaceInstallBusyError);
    assert.equal(operations.snapshot().active, 2);
  } finally { finish(); }
  assert.deepEqual(await Promise.all([first, duplicate, second]), ['plugin', 'plugin', 'theme']);
  assert.equal(calls, 2);
  assert.equal(operations.snapshot().active, 0);
  assert.equal(await operations.run('language', 'sample', '1', async () => 'recovered'), 'recovered');
});

test('synchronous and asynchronous dependency failures return their lease for a retry', async () => {
  const operations = new InstallationOperations(installationResourceConfiguration({ EXTENSION_INSTALL_CONCURRENCY: '1' }));
  for (const execute of [() => { throw new Error('offline'); }, async () => { throw new Error('storage full'); }]) {
    await assert.rejects(operations.run('plugin', 'sample', '1', execute), /offline|storage full/u);
    assert.equal(operations.snapshot().active, 0);
  }
  assert.equal(await operations.run('plugin', 'sample', '1', async () => true), true);
});

test('responsive deadline cancellation settles before admission is returned', async () => {
  let reports = 0;
  let effects = 0;
  const operations = new InstallationOperations(installationResourceConfiguration({ EXTENSION_INSTALL_TIMEOUT_MS: '50' }), {
    onUnresponsive: () => { reports += 1; },
  });
  await assert.rejects(operations.run('plugin', 'sample', '1', async ({ signal, assertActive }) => {
    await new Promise<void>((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    assertActive(); effects += 1; return true;
  }), MarketplaceInstallationTimeoutError);
  assert.equal(effects, 0);
  assert.equal(reports, 0);
  assert.equal(operations.snapshot().active, 0);
  assert.equal(await operations.run('plugin', 'sample', '1', async () => true), true);
});

test('non-responsive work fails once, retains physical capacity and never resumes after late settlement', async () => {
  let reports = 0;
  let effects = 0;
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => { finish = resolve; });
  const operations = new InstallationOperations(installationResourceConfiguration({ EXTENSION_INSTALL_TIMEOUT_MS: '50', EXTENSION_INSTALL_SETTLEMENT_GRACE_MS: '50' }), {
    onUnresponsive: () => { reports += 1; },
  });
  const pending = operations.run('plugin', 'sample', '1', async ({ assertActive }) => {
    await gate; assertActive(); effects += 1; return true;
  });
  try {
    await assert.rejects(pending, MarketplaceInstallationTimeoutError);
    assert.equal(operations.snapshot().active, 1);
    assert.equal(operations.snapshot().unresponsive, true);
    assert.equal(reports, 1);
    await assert.rejects(operations.run('theme', 'sample', '1', async () => true), MarketplaceInstallationUnresponsiveError);
    await assert.rejects(operations.run('plugin', 'sample', '1', async () => true), MarketplaceInstallationUnresponsiveError);
  } finally { finish(); await new Promise<void>((resolve) => setImmediate(resolve)); }
  assert.equal(operations.snapshot().active, 0);
  assert.equal(effects, 0);
  assert.equal(reports, 1);
  await assert.rejects(operations.run('plugin', 'sample', '1', async () => true), MarketplaceInstallationUnresponsiveError);
});

test('monotonic checks stop expired synchronous work before another phase without waiting for the timer', async () => {
  let now = 0;
  let effects = 0;
  let reports = 0;
  const operations = new InstallationOperations(installationResourceConfiguration({ EXTENSION_INSTALL_TIMEOUT_MS: '50' }), {
    now: () => now, onUnresponsive: () => { reports += 1; },
  });
  await assert.rejects(operations.run('language', 'sample', '1', async ({ assertActive }) => {
    now = 50; assertActive(); effects += 1; return true;
  }), MarketplaceInstallationTimeoutError);
  assert.equal(effects, 0);
  assert.equal(reports, 0);
  assert.equal(operations.snapshot().active, 0);
  assert.equal(await operations.run('language', 'sample', '1', async () => true), true);
});

test('a late commit response is reported as uncertain without discarding the complete durable result', async () => {
  let now = 0;
  let durable = false;
  const operations = new InstallationOperations(installationResourceConfiguration({ EXTENSION_INSTALL_TIMEOUT_MS: '50' }), { now: () => now });
  await assert.rejects(operations.run('plugin', 'sample', '1', async () => { durable = true; now = 50; return 'staged'; }), MarketplaceInstallationTimeoutError);
  assert.equal(durable, true);
  assert.equal(operations.snapshot().active, 0);
  assert.equal(await operations.run('plugin', 'sample', '1', async () => durable ? 'staged' : 'missing'), 'staged');
});
