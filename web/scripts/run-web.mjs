import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveResourceProfile } from '../../tools/resource-profile.mjs';
import { confinedBuildDirectory, productionBuildIntegrity } from '../../tools/web-build-integrity.mjs';

const scriptPath = fileURLToPath(import.meta.url);
const webRoot = path.resolve(path.dirname(scriptPath), '..');

export function webLaunchConfiguration(mode = 'dev', environment = process.env, root = webRoot) {
  if (!['dev', 'start'].includes(mode)) throw new Error('Web mode must be dev or start.');
  const profile = resolveResourceProfile(environment.PLATFORM_RESOURCE_PROFILE || 'auto');
  const memoryMB = mode === 'start' ? profile.webRuntimeMemoryMB : profile.webDevelopmentMemoryMB;
  const directory = confinedBuildDirectory(environment.WEB_BUILD_DIR || 'dist');
  const developmentPepper = mode === 'dev' && environment.AUTH_OTP_DEV_ECHO === 'true'
    && !environment.AUTH_OTP_PEPPER ? randomBytes(32).toString('base64url') : undefined;
  const env = {
    ...environment,
    NODE_ENV: mode === 'dev' ? 'development' : 'production',
    WEB_BUILD_DIR: directory,
    WEB_HOST: environment.WEB_HOST || '127.0.0.1',
    WEB_PORT: environment.WEB_PORT || '3000',
    NODE_OPTIONS: `--max-old-space-size=${memoryMB}`,
    PLATFORM_RESOURCE_PROFILE: profile.name,
    ...(developmentPepper ? { AUTH_OTP_PEPPER: developmentPepper } : {}),
  };
  delete env.API_INTERNAL_URL;
  delete env.API_UPSTREAM;
  return {
    args: mode === 'dev'
      ? ['--import', 'tsx', path.join(root, 'src', 'server', 'index.ts')]
      : [path.join(root, directory, 'server', 'index.mjs')],
    env,
  };
}

export function runWeb(mode = 'dev', environment = process.env) {
  const launch = webLaunchConfiguration(mode, environment);
  if (mode === 'start' && !productionBuildIntegrity(path.join(webRoot, launch.env.WEB_BUILD_DIR))) {
    throw new Error('Production web build is missing or corrupt. Run the web build before starting it.');
  }
  const child = spawn(process.execPath, launch.args, { cwd: webRoot, stdio: 'inherit', env: launch.env, windowsHide: true });
  let shuttingDown = false;
  let deadline;
  const stop = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    child.kill(signal);
    deadline = setTimeout(() => child.kill('SIGKILL'), 15_000);
    deadline.unref();
  };
  const interrupt = () => stop('SIGINT');
  const terminate = () => stop('SIGTERM');
  const cleanup = () => {
    clearTimeout(deadline);
    process.removeListener('SIGINT', interrupt);
    process.removeListener('SIGTERM', terminate);
  };
  process.once('SIGINT', interrupt);
  process.once('SIGTERM', terminate);
  child.once('error', (error) => {
    cleanup();
    console.error(error.message);
    process.exitCode = 1;
  });
  child.once('exit', (code, signal) => {
    cleanup();
    process.exitCode = code ?? (signal === 'SIGINT' ? 130 : signal === 'SIGTERM' ? 143 : 1);
  });
  return child;
}

if (process.argv[1] && path.resolve(process.argv[1]) === scriptPath) {
  try { runWeb(process.argv[2]); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
