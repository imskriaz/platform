import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
