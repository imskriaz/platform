import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { webFingerprint } from './platform.mjs';

test('production fingerprint ignores Next build output but changes for source', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'alumnicommons-fingerprint-'));
  try {
    for (const directory of [
      'api',
      'packages/marketplace-client',
      'packages/field',
      'packages/notification-contracts',
      'packages/theme-alumnicommons',
      'packages/api-client',
      'packages/ui',
      'web/src',
      'web/scripts',
    ]) mkdirSync(path.join(root, directory), { recursive: true });
    const sourcePath = path.join(root, 'web', 'src', 'source.ts');
    writeFileSync(sourcePath, 'export const value = 1;');
    const before = webFingerprint(root);

    for (const directory of [
      '.next',
      '.next-node-dev',
      '.next-production-aaaaaaaaaaaaaaaa',
      '.next-production-bbbbbbbbbbbbbbbb',
    ]) {
      const output = path.join(root, 'web', directory);
      mkdirSync(output, { recursive: true });
      writeFileSync(path.join(output, 'generated.js'), 'generated output');
    }
    writeFileSync(path.join(root, 'web', 'next-env.d.ts'), 'generated route references');
    mkdirSync(path.join(root, 'api', 'db'), { recursive: true });
    writeFileSync(path.join(root, 'api', 'db', 'migration.sql'), 'not a web build input');
    assert.equal(webFingerprint(root), before);

    writeFileSync(sourcePath, 'export const value = 2;');
    assert.notEqual(webFingerprint(root), before);

    const afterSourceChange = webFingerprint(root);
    writeFileSync(path.join(root, 'web', 'scripts', 'build-next.mjs'), 'build configuration');
    assert.notEqual(webFingerprint(root), afterSourceChange);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
