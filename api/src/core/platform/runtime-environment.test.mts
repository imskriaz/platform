import assert from 'node:assert/strict';
import fs, { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test, { mock } from 'node:test';
import { readEnvironmentFile, refreshRuntimeEnvironment } from './runtime-environment.ts';

test('refreshes routing environment without restarting the process', async () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'platform-runtime-env-'));
  const file = path.join(directory, '.env');
  const environment = { PLATFORM_ENV_FILE: file, PLATFORM_ENV_REFRESH_KEYS: 'PLATFORM_URL,MULTISITE', PLATFORM_URL: 'http://old.localhost:3000', MULTISITE: 'false' } as NodeJS.ProcessEnv;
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
    const a = { PLATFORM_ENV_FILE: first, PLATFORM_ENV_REFRESH_KEYS: 'PLATFORM_URL,MULTISITE' };
    const b = { PLATFORM_ENV_FILE: second, PLATFORM_ENV_REFRESH_KEYS: 'PLATFORM_URL,MULTISITE' };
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
  const environment = { PLATFORM_ENV_FILE: path.join(directory, 'missing'), PLATFORM_ENV_REFRESH_KEYS: 'PLATFORM_URL,MULTISITE', PLATFORM_URL: 'https://saved.example.com', MULTISITE: 'true' };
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
    writeFileSync(environment.PLATFORM_ENV_FILE, 'PLATFORM_URL=https://restored.example.com\nMULTISITE=false\n');
    refreshRuntimeEnvironment(environment);
    assert.equal(environment.PLATFORM_URL, 'https://restored.example.com');
    assert.equal(environment.MULTISITE, 'false');
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('direct exported environments retain ownership and explicit refresh subsets preserve other keys', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'platform-env-exported-'));
  try {
    const file = path.join(directory, '.env');
    writeFileSync(file, 'export PLATFORM_URL="https://file.example.com" # comment\nMULTISITE=false\n');
    const exported = { PLATFORM_ENV_FILE: file, PLATFORM_URL: 'https://exported.example.com', MULTISITE: 'true' };
    refreshRuntimeEnvironment(exported);
    assert.equal(exported.PLATFORM_URL, 'https://exported.example.com');
    const owned = { ...exported, PLATFORM_ENV_REFRESH_KEYS: 'PLATFORM_URL' };
    refreshRuntimeEnvironment(owned);
    assert.equal(owned.PLATFORM_URL, 'https://file.example.com');
    assert.equal(owned.MULTISITE, 'true');
    for (const keys of ['DATABASE_URL', 'PLATFORM_URL,PLATFORM_URL', 'PLATFORM_URL,']) {
      const invalid = { ...exported, PLATFORM_ENV_REFRESH_KEYS: keys };
      refreshRuntimeEnvironment(invalid);
      assert.equal(invalid.PLATFORM_URL, 'https://exported.example.com');
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('invalid and incomplete routing snapshots preserve both keys until complete native publication', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'platform-env-invalid-'));
  const environment = { PLATFORM_ENV_FILE: '', PLATFORM_ENV_REFRESH_KEYS: 'PLATFORM_URL,MULTISITE', PLATFORM_URL: 'https://saved.example.com', MULTISITE: 'true' };
  try {
    const sources = ['PLATFORM_URL="https://partial.example.com\nMULTISITE=false\n', 'PLATFORM_URL=\nMULTISITE=false\n',
      'PLATFORM_URL=https://new.example.com\nMULTISITE=invalid\n', 'PLATFORM_URL=http://foreign.example.com\nMULTISITE=false\n',
      'PLATFORM_URL=https://user:secret@example.com\nMULTISITE=false\n', 'PLATFORM_URL=https://partial.example.com\n'];
    for (let index = 0; index < sources.length; index++) {
      environment.PLATFORM_ENV_FILE = path.join(directory, `invalid-${index}`);
      writeFileSync(environment.PLATFORM_ENV_FILE, sources[index]);
      refreshRuntimeEnvironment(environment);
      assert.equal(environment.PLATFORM_URL, 'https://saved.example.com');
      assert.equal(environment.MULTISITE, 'true');
    }
    environment.PLATFORM_ENV_FILE = path.join(directory, 'complete');
    writeFileSync(environment.PLATFORM_ENV_FILE, 'export PLATFORM_URL="https://complete.example.com"\nexport MULTISITE=false # comment\n');
    refreshRuntimeEnvironment(environment);
    assert.equal(environment.PLATFORM_URL, 'https://complete.example.com');
    assert.equal(environment.MULTISITE, 'false');
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('bounded reader rejects directories, symbolic links, invalid encoding and null bytes', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'platform-env-file-'));
  try {
    const folder = path.join(directory, 'folder');
    mkdirSync(folder);
    const link = path.join(directory, 'linked');
    symlinkSync(folder, link, process.platform === 'win32' ? 'junction' : 'dir');
    for (const file of [folder, link]) assert.throws(() => readEnvironmentFile(file), /environment file/u);
    const invalid = path.join(directory, 'invalid');
    for (const bytes of [Buffer.from([0xff]), Buffer.from('SECRET=do-not-output\0')]) {
      writeFileSync(invalid, bytes);
      assert.throws(() => readEnvironmentFile(invalid), (error: Error) => !error.message.includes('do-not-output'));
    }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('changed and prematurely truncated reads fail safely, close descriptors and recover on retry', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'platform-env-torn-'));
  const file = path.join(directory, '.env');
  const originalRead = fs.readSync;
  try {
    writeFileSync(file, 'PLATFORM_URL=https://before.example.com\nMULTISITE=true\n');
    const changed = mock.method(fs, 'readSync', (...args: Parameters<typeof fs.readSync>) => {
      const result = Reflect.apply(originalRead, fs, args);
      writeFileSync(file, 'PLATFORM_URL=https://after.example.com\nMULTISITE=false\nEXTRA=changed\n');
      return result;
    });
    syncBuiltinESMExports();
    try { assert.throws(() => readEnvironmentFile(file), /environment file/u); }
    finally { changed.mock.restore(); syncBuiltinESMExports(); }
    const truncated = mock.method(fs, 'readSync', () => 0);
    syncBuiltinESMExports();
    try { assert.throws(() => readEnvironmentFile(file), /environment file/u); }
    finally { truncated.mock.restore(); syncBuiltinESMExports(); }
    assert.equal(readEnvironmentFile(file)?.values.PLATFORM_URL, 'https://after.example.com');
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('read failures reveal no source or path values and retry the same selected file', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'platform-env-read-failure-'));
  const file = path.join(directory, '.env');
  try {
    writeFileSync(file, 'PLATFORM_URL=https://recovered.example.com\nMULTISITE=false\n');
    const denied = mock.method(fs, 'openSync', () => { throw Object.assign(new Error('secret-value-in-error'), { code: 'EACCES' }); });
    syncBuiltinESMExports();
    try { assert.throws(() => readEnvironmentFile(file, { optional: true }), (error: Error) => !error.message.includes('secret-value-in-error')); }
    finally { denied.mock.restore(); syncBuiltinESMExports(); }
    assert.equal(readEnvironmentFile(file)?.values.MULTISITE, 'false');
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
