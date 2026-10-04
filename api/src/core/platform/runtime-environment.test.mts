import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { refreshRuntimeEnvironment } from './runtime-environment.ts';

test('refreshes routing environment without restarting the process', async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'platform-runtime-env-'));
  const file = path.join(directory, '.env');
  const environment = { PLATFORM_ENV_FILE: file, PLATFORM_URL: 'http://old.localhost:3000', MULTISITE: 'false' } as NodeJS.ProcessEnv;
  try {
    writeFileSync(file, 'PLATFORM_URL=http://first.localhost:3000\nMULTISITE=false\n');
    refreshRuntimeEnvironment(environment);
    assert.equal(environment.PLATFORM_URL, 'http://first.localhost:3000');
    assert.equal(environment.MULTISITE, 'false');
    await new Promise((resolve) => setTimeout(resolve, 300));
    writeFileSync(file, 'PLATFORM_URL=http://second.localhost:3000\nMULTISITE=true\n');
    refreshRuntimeEnvironment(environment);
    assert.equal(environment.PLATFORM_URL, 'http://second.localhost:3000');
    assert.equal(environment.MULTISITE, 'true');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('refresh state is isolated by environment and follows a changed configured file', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'platform-env-isolation-'));
  try {
    const first = path.join(directory, 'first');
    const second = path.join(directory, 'second');
    writeFileSync(first, 'PLATFORM_URL=https://first.example.com\nMULTISITE=true\n');
    writeFileSync(second, 'PLATFORM_URL=https://other.example.com\nMULTISITE=false\n');
    const a = { PLATFORM_ENV_FILE: first };
    const b = { PLATFORM_ENV_FILE: second };
    refreshRuntimeEnvironment(a); refreshRuntimeEnvironment(b);
    assert.equal((a as NodeJS.ProcessEnv).MULTISITE, 'true');
    assert.equal((b as NodeJS.ProcessEnv).MULTISITE, 'false');
    a.PLATFORM_ENV_FILE = second;
    refreshRuntimeEnvironment(a);
    assert.equal((a as NodeJS.ProcessEnv).PLATFORM_URL, 'https://other.example.com');
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('missing, oversized and partial files retain last routing values and recover on a new publication', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'platform-env-failure-'));
  const environment = { PLATFORM_ENV_FILE: path.join(directory, 'missing'), PLATFORM_URL: 'https://saved.example.com', MULTISITE: 'true' };
  try {
    refreshRuntimeEnvironment(environment);
    assert.equal(environment.PLATFORM_URL, 'https://saved.example.com');
    for (const [name, source] of [['large', 'PLATFORM_URL=https://bad.example.com\n' + 'x'.repeat(65536)], ['partial', 'MULTISITE=false\n']]) {
      environment.PLATFORM_ENV_FILE = path.join(directory, name);
      writeFileSync(environment.PLATFORM_ENV_FILE, source);
      refreshRuntimeEnvironment(environment);
      assert.equal(environment.PLATFORM_URL, 'https://saved.example.com');
      assert.equal(environment.MULTISITE, 'true');
    }
    environment.PLATFORM_ENV_FILE = path.join(directory, 'complete');
    writeFileSync(environment.PLATFORM_ENV_FILE, 'PLATFORM_URL=https://restored.example.com\n');
    refreshRuntimeEnvironment(environment);
    assert.equal(environment.PLATFORM_URL, 'https://restored.example.com');
    assert.equal(environment.MULTISITE, 'false');
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
