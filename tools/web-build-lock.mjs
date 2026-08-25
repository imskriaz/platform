import { randomUUID } from 'node:crypto';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const inheritedTokenName = 'ALUMNICOMMONS_WEB_BUILD_LOCK_TOKEN';

export function webBuildLockPath(environment = process.env) {
  const stateRoot = environment.ALUMNICOMMONS_STATE_ROOT || (process.platform === 'win32'
    ? path.join(environment.LOCALAPPDATA || os.homedir(), 'AlumniCommons')
    : path.join(environment.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'alumnicommons'));
  return path.join(stateRoot, 'web-build.lock');
}

export function acquireWebBuildLock({
  environment = process.env,
  operation = 'production web build',
  targetDirectory = '.next',
  pid = process.pid,
  now = () => new Date(),
  pidRunning = defaultPidRunning,
} = {}) {
  const lockPath = webBuildLockPath(environment);
  const inheritedToken = environment[inheritedTokenName];
  if (inheritedToken) {
    const owner = readOwner(lockPath);
    if (owner?.token !== inheritedToken || !pidRunning(owner.pid)) {
      throw new Error('The inherited production build lock is no longer owned by the parent operation.');
    }
    return { token: inheritedToken, inherited: true, release() {} };
  }

  mkdirSync(path.dirname(lockPath), { recursive: true });
  const token = randomUUID();
  const owner = {
    version: 1,
    token,
    pid,
    operation,
    target_directory: targetDirectory,
    started_at: now().toISOString(),
  };

  for (let attempt = 0; attempt < 12; attempt += 1) {
    try {
      const descriptor = openSync(lockPath, 'wx', 0o600);
      try {
        writeFileSync(descriptor, `${JSON.stringify(owner)}\n`, 'utf8');
      } finally {
        closeSync(descriptor);
      }
      return {
        token,
        inherited: false,
        release() {
          const current = readOwner(lockPath);
          if (current?.token === token) unlinkSync(lockPath);
        },
      };
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      const current = readOwner(lockPath);
      if (!current && attempt < 10) {
        waitSynchronously(25);
        continue;
      }
      if (current && pidRunning(current.pid)) throw buildAlreadyRunningError(current);
      if (existsSync(lockPath)) unlinkSync(lockPath);
    }
  }
  throw new Error('Could not acquire the production web build lock.');
}

export function webBuildLockEnvironment(token) {
  return { [inheritedTokenName]: token };
}

export function activeWebBuildOwner({
  environment = process.env,
  pidRunning = defaultPidRunning,
} = {}) {
  const owner = readOwner(webBuildLockPath(environment));
  if (!owner || !pidRunning(owner.pid)) return undefined;
  return {
    pid: owner.pid,
    operation: typeof owner.operation === 'string' ? owner.operation : 'production web build',
    targetDirectory: typeof owner.target_directory === 'string' ? owner.target_directory : '.next',
    startedAt: typeof owner.started_at === 'string' ? owner.started_at : undefined,
  };
}

function readOwner(lockPath) {
  try {
    const parsed = JSON.parse(readFileSync(lockPath, 'utf8'));
    if (!parsed || !Number.isInteger(parsed.pid) || typeof parsed.token !== 'string') return undefined;
    return parsed;
  } catch {
    return undefined;
  }
}

function buildAlreadyRunningError(owner) {
  const operation = typeof owner.operation === 'string' ? owner.operation : 'production web build';
  const startedAt = typeof owner.started_at === 'string' ? ` since ${owner.started_at}` : '';
  const target = typeof owner.target_directory === 'string' ? ` for ${owner.target_directory}` : '';
  return new Error(`Another ${operation} is already running (pid ${owner.pid}${startedAt}${target}). Wait for it to finish; the current production build remains available.`);
}

function defaultPidRunning(pid) {
  if (!Number.isInteger(pid) || pid < 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function waitSynchronously(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}
