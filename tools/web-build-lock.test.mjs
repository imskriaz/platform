import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  activeWebBuildOwner,
  acquireWebBuildLock,
  webBuildLockEnvironment,
  webBuildLockPath,
} from './web-build-lock.mjs';

test('a concurrent build reports its owner and leaves the active lock intact', () => {
  const stateRoot = mkdtempSync(path.join(os.tmpdir(), 'alumnicommons-build-lock-'));
  const environment = { ALUMNICOMMONS_STATE_ROOT: stateRoot };
  const first = acquireWebBuildLock({
    environment,
    operation: 'platform production build',
    targetDirectory: '.next-production-one',
    pid: 101,
    now: () => new Date('2026-08-25T09:00:00.000Z'),
    pidRunning: (pid) => pid === 101,
  });
  try {
    assert.deepEqual(activeWebBuildOwner({ environment, pidRunning: (pid) => pid === 101 }), {
      pid: 101,
      operation: 'platform production build',
      targetDirectory: '.next-production-one',
      startedAt: '2026-08-25T09:00:00.000Z',
    });
    assert.throws(() => acquireWebBuildLock({
      environment,
      pid: 202,
      pidRunning: (pid) => pid === 101,
    }), /pid 101.*2026-08-25T09:00:00.000Z.*\.next-production-one.*current production build remains available/u);
    assert.equal(JSON.parse(readFileSync(webBuildLockPath(environment), 'utf8')).token, first.token);
  } finally {
    first.release();
    rmSync(stateRoot, { recursive: true, force: true });
  }
});

test('a child build inherits the parent lock without releasing it', () => {
  const stateRoot = mkdtempSync(path.join(os.tmpdir(), 'alumnicommons-build-lock-'));
  const environment = { ALUMNICOMMONS_STATE_ROOT: stateRoot };
  const parent = acquireWebBuildLock({ environment, pid: process.pid });
  try {
    const child = acquireWebBuildLock({
      environment: { ...environment, ...webBuildLockEnvironment(parent.token) },
    });
    assert.equal(child.inherited, true);
    child.release();
    assert.equal(JSON.parse(readFileSync(webBuildLockPath(environment), 'utf8')).token, parent.token);
  } finally {
    parent.release();
    rmSync(stateRoot, { recursive: true, force: true });
  }
});

test('a stale build lock is replaced safely', () => {
  const stateRoot = mkdtempSync(path.join(os.tmpdir(), 'alumnicommons-build-lock-'));
  const environment = { ALUMNICOMMONS_STATE_ROOT: stateRoot };
  writeFileSync(webBuildLockPath(environment), JSON.stringify({ token: 'stale', pid: 404 }), 'utf8');
  const owner = acquireWebBuildLock({ environment, pid: 505, pidRunning: () => false });
  try {
    assert.equal(JSON.parse(readFileSync(webBuildLockPath(environment), 'utf8')).pid, 505);
  } finally {
    owner.release();
    rmSync(stateRoot, { recursive: true, force: true });
  }
});
