import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { confinedBuildDirectory, productionBuildIntegrity, writeBuildIntegrity } from '../../tools/web-build-integrity.mjs';
import { acquireWebBuildLock, activeWebBuildOwner } from '../../tools/web-build-lock.mjs';
import { runWebBuild } from './build.mjs';
import { webLaunchConfiguration } from './run-web.mjs';

function fixture() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'platform-vite-build-'));
  const env = { WEB_BUILD_DIR: 'dist', PLATFORM_STATE_ROOT: path.join(root, 'state') };
  return { root, env, cleanup() { rmSync(root, { recursive: true, force: true }); } };
}

function clientOutput(directory) {
  mkdirSync(path.join(directory, '.vite'), { recursive: true });
  mkdirSync(path.join(directory, 'assets'), { recursive: true });
  writeFileSync(path.join(directory, '.vite', 'manifest.json'), JSON.stringify({
    'index.html': { file: 'assets/app.js', isEntry: true, css: ['assets/app.css'], imports: ['shared'] },
    shared: { file: 'assets/shared.js' },
  }));
  for (const file of ['app.js', 'shared.js', 'app.css']) writeFileSync(path.join(directory, 'assets', file), 'fixture output');
}

function serverOutput(directory) {
  mkdirSync(directory, { recursive: true });
  writeFileSync(path.join(directory, 'index.mjs'), 'fixture server');
  for (const file of ['isolated-plugin-worker.mjs', 'plugin-sql-policy.mjs', 'plugin-command-identity.mjs']) {
    writeFileSync(path.join(directory, file), `fixture ${file}`);
  }
}

async function compiler(options) {
  if (options.build.ssr) serverOutput(options.build.outDir);
  else clientOutput(options.build.outDir);
}

test('build directory rejects traversal, absolute targets, and nested output', () => {
  for (const value of ['..', '../dist', '/tmp/dist', 'C:\\dist', 'dist/client', '.web-../../other', '']) {
    assert.throws(() => confinedBuildDirectory(value), /WEB_BUILD_DIR/u);
  }
  assert.equal(confinedBuildDirectory(), 'dist');
  assert.equal(confinedBuildDirectory('.web-production-aaaaaaaaaaaaaaaa'), '.web-production-aaaaaaaaaaaaaaaa');
});

test('complete client and server build promotes checked output and releases ownership', async () => {
  const f = fixture();
  try {
    assert.equal(await runWebBuild(f.env, compiler, f.root), 0);
    assert.equal(productionBuildIntegrity(path.join(f.root, 'dist')), true);
    assert.equal(activeWebBuildOwner({ environment: f.env }), undefined);
    assert.equal(existsSync(path.join(f.root, '.web-build-dist')), false);
    assert.equal(existsSync(path.join(f.root, '.web-backup-dist')), false);
  } finally { f.cleanup(); }
});

test('partial, disk-full, and dependency-failed build preserves prior release and cleans staging', async () => {
  const f = fixture();
  try {
    await runWebBuild(f.env, compiler, f.root);
    const previous = readFileSync(path.join(f.root, 'dist', 'build.json'), 'utf8');
    for (const failure of ['ENOSPC', 'missing package', 'compile timeout']) {
      await assert.rejects(runWebBuild(f.env, async (options) => {
        if (!options.build.ssr) clientOutput(options.build.outDir);
        else throw new Error(failure);
      }, f.root), new RegExp(failure, 'u'));
      assert.equal(readFileSync(path.join(f.root, 'dist', 'build.json'), 'utf8'), previous);
      assert.equal(productionBuildIntegrity(path.join(f.root, 'dist')), true);
      assert.equal(existsSync(path.join(f.root, '.web-build-dist')), false);
      assert.equal(activeWebBuildOwner({ environment: f.env }), undefined);
    }
  } finally { f.cleanup(); }
});

test('reboot during promotion restores the prior release before retrying a failed build', async () => {
  const f = fixture();
  try {
    await runWebBuild(f.env, compiler, f.root);
    renameSync(path.join(f.root, 'dist'), path.join(f.root, '.web-backup-dist'));
    mkdirSync(path.join(f.root, '.web-build-dist'));
    writeFileSync(path.join(f.root, '.web-build-dist', 'partial'), 'partial output');
    await assert.rejects(runWebBuild(f.env, async () => { throw new Error('provider unavailable'); }, f.root), /provider unavailable/u);
    assert.equal(productionBuildIntegrity(path.join(f.root, 'dist')), true);
    assert.equal(existsSync(path.join(f.root, '.web-backup-dist')), false);
  } finally { f.cleanup(); }
});

test('duplicate build refuses active ownership and leaves the running release intact', async () => {
  const f = fixture();
  try {
    await runWebBuild(f.env, compiler, f.root);
    const owner = acquireWebBuildLock({ environment: f.env });
    try {
      await assert.rejects(runWebBuild(f.env, compiler, f.root), /already running/u);
      assert.equal(productionBuildIntegrity(path.join(f.root, 'dist')), true);
    } finally { owner.release(); }
  } finally { f.cleanup(); }
});

test('failed atomic promotion restores the complete prior release without a partial copy', async () => {
  const f = fixture();
  try {
    await runWebBuild(f.env, compiler, f.root);
    const previous = readFileSync(path.join(f.root, 'dist', 'build.json'), 'utf8');
    await assert.rejects(runWebBuild(f.env, compiler, f.root, () => {
      throw Object.assign(new Error('promotion denied'), { code: 'EPERM' });
    }), /promotion denied/u);
    assert.equal(readFileSync(path.join(f.root, 'dist', 'build.json'), 'utf8'), previous);
    assert.equal(productionBuildIntegrity(path.join(f.root, 'dist')), true);
    assert.equal(existsSync(path.join(f.root, '.web-backup-dist')), false);
    assert.equal(activeWebBuildOwner({ environment: f.env }), undefined);
  } finally { f.cleanup(); }
});

test('integrity rejects traversal, missing imports, and corrupt server contents', () => {
  const f = fixture();
  const output = path.join(f.root, 'dist');
  try {
    clientOutput(path.join(output, 'client'));
    serverOutput(path.join(output, 'server'));
    writeBuildIntegrity(output);
    assert.equal(productionBuildIntegrity(output), true);
    for (const file of ['isolated-plugin-worker.mjs', 'plugin-sql-policy.mjs', 'plugin-command-identity.mjs']) {
      rmSync(path.join(output, 'server', file));
      assert.throws(() => writeBuildIntegrity(output));
      assert.equal(productionBuildIntegrity(output), false);
      serverOutput(path.join(output, 'server'));
    }
    writeFileSync(path.join(output, 'server', 'index.mjs'), 'changed server');
    assert.equal(productionBuildIntegrity(output), false);
    for (const entry of [
      { file: '../server/index.mjs', isEntry: true },
      { file: 'assets/app.js', isEntry: true, imports: ['missing'] },
      { file: 'assets/missing.js', isEntry: true },
    ]) {
      writeFileSync(path.join(output, 'client', '.vite', 'manifest.json'), JSON.stringify({ 'index.html': entry }));
      assert.throws(() => writeBuildIntegrity(output));
      assert.equal(productionBuildIntegrity(output), false);
    }
  } finally { f.cleanup(); }
});

test('runtime refuses unknown modes and build targets while keeping production auth configured', () => {
  assert.throws(() => webLaunchConfiguration('unknown'), /mode/u);
  assert.throws(() => webLaunchConfiguration('start', { WEB_BUILD_DIR: '../other' }), /WEB_BUILD_DIR/u);
  const launch = webLaunchConfiguration('start', {
    AUTH_OTP_DEV_ECHO: 'true', API_UPSTREAM: 'obsolete', API_INTERNAL_URL: 'obsolete',
    NODE_ENV: 'development', PLATFORM_RESOURCE_PROFILE: 'constrained',
  });
  assert.equal(launch.env.AUTH_OTP_PEPPER, undefined);
  assert.equal(launch.env.NODE_ENV, 'production');
  assert.equal(Object.hasOwn(launch.env, 'API_UPSTREAM'), false);
  assert.equal(Object.hasOwn(launch.env, 'API_INTERNAL_URL'), false);
});
