import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveResourceProfile } from '../../tools/resource-profile.mjs';

const require = createRequire(import.meta.url);
const nextBin = require.resolve('next/dist/bin/next');

export function nextLaunchConfiguration(modeInput = 'dev', environment = process.env) {
  const mode = modeInput === 'start' ? 'start' : 'dev';
  const profile = resolveResourceProfile(environment.PLATFORM_RESOURCE_PROFILE || 'auto');
  const memoryMB = mode === 'start' ? profile.webRuntimeMemoryMB : profile.webDevelopmentMemoryMB;
  const args = [nextBin, mode, '-p', environment.WEB_PORT || '3000', '-H', environment.WEB_HOST || '127.0.0.1'];
  if (mode === 'dev') args.push(`--${profile.webBundler}`);
  const developmentPepper = environment.AUTH_OTP_DEV_ECHO === 'true'
    && !environment.AUTH_OTP_PEPPER
    ? randomBytes(32).toString('base64url')
    : undefined;
  return {
    args,
    env: {
      ...environment,
      NEXT_DIST_DIR: mode === 'dev' ? '.next-node-dev' : environment.NEXT_DIST_DIR || '.next',
      NODE_OPTIONS: `--max-old-space-size=${memoryMB}`,
      PLATFORM_RESOURCE_PROFILE: profile.name,
      ...(developmentPepper ? { AUTH_OTP_PEPPER: developmentPepper } : {}),
    },
  };
}

const scriptPath = fileURLToPath(import.meta.url);
if (path.resolve(process.argv[1] || '') === path.resolve(scriptPath)) {
  const launch = nextLaunchConfiguration(process.argv[2]);
  const child = spawn(process.execPath, launch.args, { stdio: 'inherit', env: launch.env });

  child.on('exit', (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    process.exit(code ?? 1);
  });
}
