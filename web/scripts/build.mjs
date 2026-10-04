import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { acquireWebBuildLock } from '../../tools/web-build-lock.mjs';
import { confinedBuildDirectory, productionBuildIntegrity, writeBuildIntegrity } from '../../tools/web-build-integrity.mjs';
import { resolveResourceProfile } from '../../tools/resource-profile.mjs';
import { writeServerRuntimeAssets } from './server-runtime-assets.mjs';

const scriptPath = fileURLToPath(import.meta.url);
const webRoot = path.resolve(path.dirname(scriptPath), '..');

export async function runWebBuild(environment = process.env, buildImplementation, root = webRoot, promote = renameSync) {
  const directory = confinedBuildDirectory(environment.WEB_BUILD_DIR || 'dist');
  const buildLock = acquireWebBuildLock({ environment, operation: 'production web build', targetDirectory: directory });
  const suffix = directory.replace(/^\./u, '');
  const staging = path.join(root, `.web-build-${suffix}`);
  const previous = path.join(root, `.web-backup-${suffix}`);
  const target = path.join(root, directory);
  let backedUp = false;
  let promoted = false;
  try {
    if (existsSync(previous)) {
      if (!existsSync(target)) {
        if (!productionBuildIntegrity(previous)) throw new Error('An interrupted web build has an incomplete backup; it was preserved for explicit recovery.');
        renameSync(previous, target);
      }
      else if (productionBuildIntegrity(target)) rmSync(previous, { recursive: true, force: true });
      else throw new Error('An interrupted web build requires recovery: the target is corrupt and its backup was preserved.');
    }
    rmSync(staging, { recursive: true, force: true });
    mkdirSync(staging);
    const build = buildImplementation || (await import('vite')).build;
    await build({ root, mode: 'production', build: { outDir: path.join(staging, 'client'), emptyOutDir: true, manifest: true } });
    await build({ root, mode: 'production', build: {
      ssr: path.join(root, 'src', 'server', 'index.ts'), outDir: path.join(staging, 'server'), emptyOutDir: true,
      rollupOptions: { output: { entryFileNames: 'index.mjs' } },
    } });
    writeServerRuntimeAssets(path.join(staging, 'server'));
    writeBuildIntegrity(staging);
    if (!productionBuildIntegrity(staging)) throw new Error('Production build integrity failed.');
    if (existsSync(target)) { renameSync(target, previous); backedUp = true; }
    try { promote(staging, target); promoted = true; }
    catch (error) { if (backedUp) renameSync(previous, target); backedUp = false; throw error; }
    if (backedUp) { rmSync(previous, { recursive: true, force: true }); backedUp = false; }
    return 0;
  } finally {
    // A failed compilation never replaces the currently runnable build. If
    // rollback itself failed, retain its backup for explicit recovery.
    try {
      rmSync(staging, { recursive: true, force: true });
      if (promoted && backedUp) rmSync(previous, { recursive: true, force: true });
    } finally { buildLock.release(); }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === scriptPath) {
  if (process.argv[2] === '--build-worker') {
    try { process.exitCode = await runWebBuild(); }
    catch (error) { console.error(error.message); process.exitCode = 1; }
  } else {
    try {
      const profile = resolveResourceProfile(process.env.PLATFORM_RESOURCE_PROFILE || 'auto');
      const child = spawn(process.execPath, [`--max-old-space-size=${profile.webBuildMemoryMB}`, scriptPath, '--build-worker'], {
        cwd: webRoot, env: { ...process.env, NODE_ENV: 'production' }, stdio: 'inherit', windowsHide: true, detached: process.platform !== 'win32',
      });
      const forceStop = () => {
        if (!child.pid) return;
        if (process.platform === 'win32') {
          spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', timeout: 10_000, windowsHide: true });
        } else {
          try { process.kill(-child.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
        }
      };
      const timeout = setTimeout(() => { console.error('Web build exceeded its 15 minute deadline.'); forceStop(); }, 15 * 60_000);
      let cancellationDeadline;
      const cancel = (signal) => {
        child.kill(signal);
        cancellationDeadline ||= setTimeout(forceStop, 15_000);
      };
      const interrupt = () => cancel('SIGINT');
      const terminate = () => cancel('SIGTERM');
      process.once('SIGINT', interrupt);
      process.once('SIGTERM', terminate);
      const cleanup = () => {
        clearTimeout(timeout);
        clearTimeout(cancellationDeadline);
        process.removeListener('SIGINT', interrupt);
        process.removeListener('SIGTERM', terminate);
      };
      child.once('error', (error) => { cleanup(); console.error(error.message); process.exitCode = 1; });
      child.once('exit', (code) => { cleanup(); process.exitCode = code ?? 1; });
    } catch (error) { console.error(error.message); process.exitCode = 1; }
  }
}
