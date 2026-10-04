import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { webFingerprint } from './platform.mjs';

test('production fingerprint ignores Vite build output but changes for source', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'platform-fingerprint-'));
  try {
    for (const directory of [
      'api',
      'marketplace/client',
      'core/field',
      'core/notification-contracts',
      'core/plugin-ui-sdk',
      'themes/community',
      'core/api-client',
      'core/ui',
      'web/src',
      'web/scripts',
    ]) mkdirSync(path.join(root, directory), { recursive: true });
    for (const workspace of ['marketplace/client', 'core/field', 'core/notification-contracts', 'themes/community', 'core/plugin-ui-sdk']) {
      writeFileSync(path.join(root, workspace, 'package.json'), '{}');
    }
    const sourcePath = path.join(root, 'web', 'src', 'source.ts');
    writeFileSync(sourcePath, 'export const value = 1;');
    const before = webFingerprint(root);

    for (const directory of [
      'dist',
      '.web-production-build',
      '.web-production-aaaaaaaaaaaaaaaa',
      '.web-production-bbbbbbbbbbbbbbbb',
    ]) {
      const output = path.join(root, 'web', directory);
      mkdirSync(output, { recursive: true });
      writeFileSync(path.join(output, 'generated.js'), 'generated output');
    }
    writeFileSync(path.join(root, 'web', 'src', 'source.test.mts'), 'test-only changes');
    mkdirSync(path.join(root, 'api', 'db'), { recursive: true });
    writeFileSync(path.join(root, 'api', 'db', 'migration.sql'), 'not a web build input');
    assert.equal(webFingerprint(root), before);

    writeFileSync(sourcePath, 'export const value = 2;');
    assert.notEqual(webFingerprint(root), before);

    const afterSourceChange = webFingerprint(root);
    writeFileSync(path.join(root, 'web', 'scripts', 'build.mjs'), 'build configuration');
    assert.notEqual(webFingerprint(root), afterSourceChange);
    for (const workspace of ['core/plugin-ui-sdk', 'themes/renamed-theme-folder']) {
      const previous = webFingerprint(root);
      mkdirSync(path.join(root, workspace, 'src'), { recursive: true });
      writeFileSync(path.join(root, workspace, 'package.json'), '{}');
      writeFileSync(path.join(root, workspace, 'src', 'index.ts'), 'export const compiledAuthority = 1;');
      assert.notEqual(webFingerprint(root), previous);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
