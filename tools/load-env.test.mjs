import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadEnvironment, parseEnvFile } from './load-env.mjs';

test('parses bounded dotenv assignments and preserves quoted values', () => {
  assert.deepEqual(parseEnvFile('# comment\nPORT=3000\nTOKEN="a=b"\ninvalid-name=x\n'), {
    PORT: '3000',
    TOKEN: 'a=b',
  });
});

test('loads .env defaults without overriding explicit process values', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'platform-env-'));
  try {
    writeFileSync(path.join(root, '.env'), 'PORT=3000\nFROM_FILE=yes\n');
    const environment = loadEnvironment({ cwd: root, environment: { PORT: '4000', EXPLICIT: 'yes' } });
    assert.equal(environment.PORT, '4000');
    assert.equal(environment.FROM_FILE, 'yes');
    assert.equal(environment.EXPLICIT, 'yes');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('native dotenv syntax handles export, comments, multiline and duplicate assignments', () => {
  assert.deepEqual(parseEnvFile('export VALUE="a=b # literal" # comment\r\nMULTI="first\nsecond"\nESCAPED="a\\nb"\nEMPTY=\nDUP=first\nDUP=last # comment\n'), {
    VALUE: 'a=b # literal', MULTI: 'first\nsecond', ESCAPED: 'a\nb', EMPTY: '', DUP: 'last',
  });
  const secret = 'private-token-never-print';
  for (const source of [secret + '\0', secret + 'x'.repeat(65536)]) {
    assert.throws(() => parseEnvFile(source), (error) => !error.message.includes(secret));
  }
});

test('loader assigns refresh ownership only to file values and retains explicit empty exports', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'platform-env-ownership-'));
  try {
    const file = path.join(root, 'selected.env');
    writeFileSync(path.join(root, '.env'), 'PLATFORM_URL=https://wrong.example.com\n');
    writeFileSync(file, 'PLATFORM_URL=https://selected.example.com\nMULTISITE=true\nPLATFORM_ENV_REFRESH_KEYS=MULTISITE\n');
    const exported = { PLATFORM_ENV_FILE: file, MULTISITE: '', PLATFORM_ENV_REFRESH_KEYS: 'MULTISITE' };
    const merged = loadEnvironment({ cwd: root, environment: exported });
    assert.equal(merged.PLATFORM_URL, 'https://selected.example.com');
    assert.equal(merged.MULTISITE, '');
    assert.equal(merged.PLATFORM_ENV_REFRESH_KEYS, 'PLATFORM_URL');
    assert.deepEqual(exported, { PLATFORM_ENV_FILE: file, MULTISITE: '', PLATFORM_ENV_REFRESH_KEYS: 'MULTISITE' });
    const allExported = loadEnvironment({ cwd: root, environment: { PLATFORM_ENV_FILE: file, PLATFORM_URL: 'https://exported.example.com', MULTISITE: 'false' } });
    assert.equal(allExported.PLATFORM_ENV_REFRESH_KEYS, '');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('missing files are optional, while nonregular and oversized files fail without output or mutation', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'platform-env-bounds-'));
  try {
    const exported = { EXPLICIT: 'retained' };
    assert.equal(loadEnvironment({ cwd: root, environment: exported }).EXPLICIT, 'retained');
    mkdirSync(path.join(root, '.env'));
    assert.throws(() => loadEnvironment({ cwd: root, environment: exported }), /environment file/u);
    rmdirSync(path.join(root, '.env'));
    writeFileSync(path.join(root, '.env'), 'SECRET=never-output\n' + 'x'.repeat(65536));
    assert.throws(() => loadEnvironment({ cwd: root, environment: exported }), (error) => !error.message.includes('never-output'));
    assert.deepEqual(exported, { EXPLICIT: 'retained' });
  } finally { rmSync(root, { recursive: true, force: true }); }
});
