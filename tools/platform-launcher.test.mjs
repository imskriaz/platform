import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test, { mock } from 'node:test';
import { resolveResourceProfile } from './resource-profile.mjs';
import { webBuildLaunchConfiguration, writePlatformShortcut } from './platform.mjs';

test('help and generator preflight run without environment reads or launcher startup state', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'platform-command-help-'));
  try {
    const blockedEnv = path.join(directory, 'blocked-env');
    fs.mkdirSync(blockedEnv);
    const script = fileURLToPath(new URL('./platform.mjs', import.meta.url));
    const environment = { ...process.env, LOCALAPPDATA: directory, XDG_STATE_HOME: directory,
      PLATFORM_ENV_FILE: blockedEnv, DATABASE_URL: 'secret-value-never-print', LOG_LEVEL: 'invalid' };
    for (const args of [['--help'], ['help'], ['extension', 'help'], ['api-feature', 'help']]) {
      const output = execFileSync(process.execPath, [script, ...args], { cwd: directory, env: environment, encoding: 'utf8', timeout: 30000 });
      assert.ok(output.length > 20);
      assert.ok(!output.includes(environment.DATABASE_URL));
      assert.deepEqual(fs.readdirSync(directory), ['blocked-env']);
    }
    const pluginRoot = path.join(directory, 'plugin');
    const output = execFileSync(process.execPath, [script, 'extension', 'create', '--family', 'plugin', '--root', pluginRoot,
      '--key', 'help-fixture', '--name', 'Help Fixture', '--author', 'Fixture', '--license', 'MIT', '--dry-run', 'true'],
    { cwd: directory, env: environment, encoding: 'utf8', timeout: 30000 });
    assert.equal(JSON.parse(output).dryRun, true);
    const featureRoot = path.join(directory, 'feature');
    const feature = execFileSync(process.execPath, [script, 'api-feature', 'create', '--family', 'admin-terms', '--root', featureRoot, '--dry-run', 'true'],
      { cwd: directory, env: environment, encoding: 'utf8', timeout: 30000 });
    assert.equal(JSON.parse(feature).dryRun, true);
    assert.deepEqual(fs.readdirSync(directory), ['blocked-env']);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('production build directly launches one resource-bounded Node worker without a package-manager layer', () => {
  const environment = { PLATFORM_RESOURCE_PROFILE: 'constrained', NODE_ENV: 'development', WEB_BUILD_DIR: '.web-verification' };
  const root = path.resolve('output/build-verification');
  const launch = webBuildLaunchConfiguration(environment, root);
  assert.equal(launch.command, process.execPath);
  assert.deepEqual(launch.args, [`--max-old-space-size=${resolveResourceProfile('constrained').webBuildMemoryMB}`,
    path.join(root, 'web', 'scripts', 'build.mjs'), '--build-worker']);
  assert.equal(launch.cwd, path.join(root, 'web'));
  assert.equal(launch.env.NODE_ENV, 'production');
  assert.equal(launch.env.WEB_BUILD_DIR, environment.WEB_BUILD_DIR);
  assert.equal(environment.NODE_ENV, 'development');
});

for (const windows of [true, false]) {
  test(`${windows ? 'Windows' : 'POSIX'} shortcut upgrade removes only its owned package-manager wrapper and is retry-safe`, () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'platform-shortcut-'));
    const script = path.join(directory, 'project space', 'platform.mjs');
    const obsolete = path.join(directory, windows ? 'pnpm.cmd' : 'pnpm');
    const owned = windows ? '@echo off\r\ncorepack pnpm %*\r\n' : '#!/bin/sh\nexec corepack pnpm "$@"\n';
    try {
      fs.writeFileSync(obsolete, owned);
      const destination = writePlatformShortcut(directory, script, windows);
      assert.equal(fs.existsSync(obsolete), false);
      const content = fs.readFileSync(destination, 'utf8');
      assert.match(content, /node/u); assert.doesNotMatch(content, /corepack|pnpm/u);
      assert.equal(writePlatformShortcut(directory, script, windows), destination);
      assert.equal(fs.readFileSync(destination, 'utf8'), content);
      fs.writeFileSync(obsolete, 'unrelated package-manager command');
      writePlatformShortcut(directory, script, windows);
      assert.equal(fs.readFileSync(obsolete, 'utf8'), 'unrelated package-manager command');
      assert.deepEqual(fs.readdirSync(directory).sort(), [path.basename(obsolete), path.basename(destination)].sort());
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
  });
}

test('foreign and missing-directory shortcuts fail without replacing or deleting unrelated files', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'platform-shortcut-'));
  const destination = path.join(directory, 'platform');
  try {
    fs.writeFileSync(destination, 'unrelated command');
    assert.throws(() => writePlatformShortcut(directory, '/projects/platform/tools/platform.mjs', false), /not owned/u);
    assert.equal(fs.readFileSync(destination, 'utf8'), 'unrelated command');
    assert.throws(() => writePlatformShortcut(path.join(directory, 'missing'), '/projects/platform/tools/platform.mjs', false), { code: 'ENOENT' });
    fs.unlinkSync(destination); fs.mkdirSync(destination);
    assert.throws(() => writePlatformShortcut(directory, '/projects/platform/tools/platform.mjs', false), /not owned/u);
    assert.deepEqual(fs.readdirSync(directory), ['platform']);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('partial storage failure preserves the published shortcut and cleans only the staging file before retry', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'platform-shortcut-'));
  const script = '/projects/platform/tools/platform.mjs';
  try {
    const destination = writePlatformShortcut(directory, script, false);
    const before = fs.readFileSync(destination, 'utf8');
    const originalWrite = fs.writeFileSync;
    const partial = mock.method(fs, 'writeFileSync', (descriptor, ...args) => {
      if (typeof descriptor !== 'number') return originalWrite(descriptor, ...args);
      originalWrite(descriptor, 'partial');
      throw Object.assign(new Error('storage full'), { code: 'ENOSPC' });
    });
    syncBuiltinESMExports();
    try {
      assert.throws(() => writePlatformShortcut(directory, script, false), { code: 'ENOSPC' });
      assert.equal(fs.readFileSync(destination, 'utf8'), before);
      assert.deepEqual(fs.readdirSync(directory), ['platform']);
    } finally { partial.mock.restore(); syncBuiltinESMExports(); }
    assert.equal(writePlatformShortcut(directory, script, false), destination);
  }
  finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('shortcut paths quote POSIX shell substitutions and literal Windows percent characters', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'platform-shortcut-'));
  try {
    const posix = writePlatformShortcut(directory, "/projects/user's $(touch unsafe)/platform.mjs", false);
    assert.ok(fs.readFileSync(posix, 'utf8').includes("'/projects/user'\\''s $(touch unsafe)/platform.mjs'"));
    const windows = writePlatformShortcut(directory, 'D:\\Projects\\%PATH%\\platform.mjs', true);
    assert.ok(fs.readFileSync(windows, 'utf8').includes('%%PATH%%'));
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
