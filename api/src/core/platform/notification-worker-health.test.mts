import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
