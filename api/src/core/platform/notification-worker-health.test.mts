import assert from 'node:assert/strict';
import fs, { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  notificationWorkerHealthy,
  notificationWorkerStatus,
  removeOwnedNotificationWorkerHeartbeat,
  requestNotificationWorkerShutdown,
  writeNotificationWorkerHeartbeat,
} from './notification-worker-health.ts';

test('default readiness samples time after reading a concurrently replaced heartbeat', (context) => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'notification-worker-clock-'));
  const readyPath = path.join(directory, 'ready.json');
  const environment = {
    NOTIFICATION_WORKER_READY_PATH: readyPath,
    NOTIFICATION_WORKER_IDENTITY: 'worker:clock',
    NOTIFICATION_WORKER_HEARTBEAT_STALE_MS: '10000',
  };
  try {
    writeNotificationWorkerHeartbeat(environment, 50_000, 1234);
    // Reproduce a replacement between sampling the clock and the file read.
    context.mock.method(Date, 'now', () => {
      writeNotificationWorkerHeartbeat(environment, 50_001, 1234);
      return 50_000;
    });
    assert.equal(notificationWorkerHealthy(environment, undefined, 1234), true);
    assert.equal(notificationWorkerHealthy(environment, 50_000, 1234), false);
  } finally {
    context.mock.restoreAll();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('heartbeat is atomic, identity-bound, and becomes unhealthy after a crash', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'notification-worker-health-'));
  const readyPath = path.join(directory, 'ready.json');
  const environment = {
    NOTIFICATION_WORKER_READY_PATH: readyPath,
    NOTIFICATION_WORKER_IDENTITY: 'worker:test',
    NOTIFICATION_WORKER_HEARTBEAT_STALE_MS: '10000',
  };
  try {
    writeNotificationWorkerHeartbeat(environment, 50_000, 1234);
    assert.equal(notificationWorkerHealthy(environment, 59_999, 1234), true);
    assert.deepEqual(notificationWorkerStatus(environment, 50_500), {
      configured: true,
      healthy: true,
      pid: 1234,
      heartbeatAt: 50_000,
      ageMs: 500,
      staleAfterMs: 10_000,
    });
    writeNotificationWorkerHeartbeat(environment, 55_000, 1234);
    assert.equal(notificationWorkerHealthy(environment, 64_999, 1234), true);
    assert.equal(notificationWorkerHealthy(environment, 59_999, 5678), false);
    assert.equal(notificationWorkerHealthy(environment, 65_001), false);
    assert.equal(notificationWorkerHealthy({
      ...environment,
      NOTIFICATION_WORKER_IDENTITY: 'worker:replacement',
    }, 50_001), false);
    assert.equal(existsSync(`${readyPath}.1234.tmp`), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('shutdown requests are atomic, identity-bound, and require a healthy worker', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'notification-worker-health-'));
  const readyPath = path.join(directory, 'ready.json');
  const shutdownPath = path.join(directory, 'shutdown.txt');
  const environment = {
    NOTIFICATION_WORKER_READY_PATH: readyPath,
    NOTIFICATION_WORKER_SHUTDOWN_PATH: shutdownPath,
    NOTIFICATION_WORKER_IDENTITY: 'worker:test',
    NOTIFICATION_WORKER_HEARTBEAT_STALE_MS: '10000',
  };
  try {
    assert.throws(() => requestNotificationWorkerShutdown(environment, 50_000), /No healthy background worker/u);
    writeNotificationWorkerHeartbeat(environment, 50_000, 1234);
    assert.equal(requestNotificationWorkerShutdown(environment, 50_001).pid, 1234);
    assert.equal(readFileSync(shutdownPath, 'utf8'), 'worker:test\n');
    assert.equal(existsSync(`${shutdownPath}.${process.pid}.tmp`), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('marker publication retries preserve the previous file and clean only the owned temporary file', (context) => {
  const originalPlatform = process.platform;
  const originalRename = fs.renameSync;
  Object.defineProperty(process, 'platform', { value: 'win32' });
  try {
    for (const publication of ['heartbeat', 'shutdown'] as const) {
      for (const [code, recovers] of [['EACCES', true], ['EBUSY', true], ['EPERM', true], ['EPERM', false], ['ENOSPC', false]] as const) {
        const directory = mkdtempSync(path.join(os.tmpdir(), 'notification-worker-publication-'));
        const readyPath = path.join(directory, 'ready.json');
        const shutdownPath = path.join(directory, 'shutdown.txt');
        const environment = {
          NOTIFICATION_WORKER_READY_PATH: readyPath,
          NOTIFICATION_WORKER_SHUTDOWN_PATH: shutdownPath,
          NOTIFICATION_WORKER_IDENTITY: 'worker:test',
          NOTIFICATION_WORKER_HEARTBEAT_STALE_MS: '10000',
        };
        try {
          writeNotificationWorkerHeartbeat(environment, 50_000, 1234);
          writeFileSync(shutdownPath, 'worker:previous\n');
          const targetPath = publication === 'heartbeat' ? readyPath : shutdownPath;
          const temporaryPath = `${targetPath}.${publication === 'heartbeat' ? 1234 : process.pid}.tmp`;
          const foreignTemporaryPath = `${targetPath}.other-writer.tmp`;
          writeFileSync(foreignTemporaryPath, 'another writer');
          const previous = readFileSync(targetPath, 'utf8');
          const failure = Object.assign(new Error('Publication failed.'), { code });
          let attempts = 0;
          const waits: number[] = [];
          context.mock.method(fs, 'renameSync', (...args: Parameters<typeof fs.renameSync>) => {
            assert.equal(readFileSync(targetPath, 'utf8'), previous);
            assert.equal(notificationWorkerHealthy(environment, 50_001, 1234), true);
            assert.equal(args[0], temporaryPath);
            assert.equal(args[1], targetPath);
            attempts += 1;
            if (!recovers || attempts < 3) throw failure;
            return originalRename(...args);
          });
          context.mock.method(Atomics, 'wait', (_array: Int32Array | BigInt64Array, _index: number, _value: number | bigint, timeout?: number) => {
            assert.equal(readFileSync(targetPath, 'utf8'), previous);
            assert.ok(timeout !== undefined);
            waits.push(timeout);
            return 'timed-out' as const;
          });
          syncBuiltinESMExports();
          const publish = () => publication === 'heartbeat'
            ? writeNotificationWorkerHeartbeat(environment, 55_000, 1234)
            : requestNotificationWorkerShutdown(environment, 50_001);
          if (recovers) publish();
          else assert.throws(publish, (error) => error === failure);
          assert.equal(attempts, code === 'ENOSPC' ? 1 : 3);
          assert.deepEqual(waits, code === 'ENOSPC' ? [] : [25, 50]);
          assert.equal(existsSync(temporaryPath), false);
          assert.equal(readFileSync(foreignTemporaryPath, 'utf8'), 'another writer');
          if (!recovers) {
            assert.equal(readFileSync(targetPath, 'utf8'), previous);
            assert.equal(notificationWorkerHealthy(environment, 60_001, 1234), false);
            context.mock.restoreAll();
            syncBuiltinESMExports();
            publish();
          }
          if (publication === 'heartbeat') assert.equal(notificationWorkerStatus(environment, 55_001).heartbeatAt, 55_000);
          else assert.equal(readFileSync(shutdownPath, 'utf8'), 'worker:test\n');
        } finally {
          context.mock.restoreAll();
          syncBuiltinESMExports();
          rmSync(directory, { recursive: true, force: true });
        }
      }
    }
  } finally {
    Object.defineProperty(process, 'platform', { value: originalPlatform });
  }
});

test('partial marker writes preserve the accepted file and remove their temporary bytes', (context) => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'notification-worker-storage-'));
  const environment = {
    NOTIFICATION_WORKER_READY_PATH: path.join(directory, 'ready.json'),
    NOTIFICATION_WORKER_SHUTDOWN_PATH: path.join(directory, 'shutdown.txt'),
    NOTIFICATION_WORKER_IDENTITY: 'worker:storage',
    NOTIFICATION_WORKER_HEARTBEAT_STALE_MS: '10000',
  };
  const originalWrite = fs.writeFileSync;
  try {
    writeNotificationWorkerHeartbeat(environment, 50_000, 1234);
    writeFileSync(environment.NOTIFICATION_WORKER_SHUTDOWN_PATH, 'previous request\n');
    for (const publication of ['heartbeat', 'shutdown'] as const) {
      const target = publication === 'heartbeat' ? environment.NOTIFICATION_WORKER_READY_PATH : environment.NOTIFICATION_WORKER_SHUTDOWN_PATH;
      const temporary = `${target}.${publication === 'heartbeat' ? 1234 : process.pid}.tmp`;
      const previous = readFileSync(target, 'utf8');
      const failure = Object.assign(new Error('Storage full'), { code: 'ENOSPC' });
      context.mock.method(fs, 'writeFileSync', (...args: Parameters<typeof fs.writeFileSync>) => {
        assert.equal(args[0], temporary);
        originalWrite(temporary, '{partial');
        throw failure;
      });
      syncBuiltinESMExports();
      assert.throws(() => publication === 'heartbeat'
        ? writeNotificationWorkerHeartbeat(environment, 55_000, 1234)
        : requestNotificationWorkerShutdown(environment, 50_001), error => error === failure);
      assert.equal(readFileSync(target, 'utf8'), previous);
      assert.equal(existsSync(temporary), false);
      assert.equal(notificationWorkerHealthy(environment, 50_001, 1234), true);
      context.mock.restoreAll();
      syncBuiltinESMExports();
    }
  } finally {
    context.mock.restoreAll();
    syncBuiltinESMExports();
    rmSync(directory, { recursive: true, force: true });
  }
});

test('heartbeat validation fails closed for missing, malformed, oversized, and future markers', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'notification-worker-health-'));
  const readyPath = path.join(directory, 'ready.json');
  const environment = {
    NOTIFICATION_WORKER_READY_PATH: readyPath,
    NOTIFICATION_WORKER_IDENTITY: 'worker:test',
    NOTIFICATION_WORKER_HEARTBEAT_STALE_MS: '10000',
  };
  try {
    assert.equal(notificationWorkerHealthy(environment, 50_000), false);
    writeFileSync(readyPath, '{broken');
    assert.equal(notificationWorkerHealthy(environment, 50_000), false);
    writeFileSync(readyPath, 'x'.repeat(1_025));
    assert.equal(notificationWorkerHealthy(environment, 50_000), false);
    writeFileSync(readyPath, JSON.stringify({
      version: 1,
      pid: 1234,
      identity: 'worker:test',
      heartbeatAt: 50_001,
    }));
    assert.equal(notificationWorkerHealthy(environment, 50_000), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('heartbeat cleanup cannot remove a replacement worker marker', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'notification-worker-health-'));
  const readyPath = path.join(directory, 'ready.json');
  const environment = {
    NOTIFICATION_WORKER_READY_PATH: readyPath,
    NOTIFICATION_WORKER_IDENTITY: 'worker:test',
    NOTIFICATION_WORKER_HEARTBEAT_STALE_MS: '10000',
  };
  try {
    writeNotificationWorkerHeartbeat(environment, 50_000, 5678);
    removeOwnedNotificationWorkerHeartbeat(environment, 1234);
    assert.equal(existsSync(readyPath), true);
    removeOwnedNotificationWorkerHeartbeat(environment, 5678);
    assert.equal(existsSync(readyPath), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
