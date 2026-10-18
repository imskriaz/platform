import { createHash, randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import net from 'node:net';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { validateStorageRoots } from '@platform/marketplace-client/storage';
import { loadEnvironment } from './load-env.mjs';
import { fileURLToPath } from 'node:url';
import { webLaunchConfiguration } from '../web/scripts/run-web.mjs';
import { productionBuildIntegrity as checkProductionBuildIntegrity } from './web-build-integrity.mjs';
import { notificationWorkerHealthy } from '../api/src/core/platform/notification-worker-health.ts';
import { notificationWorkerConfiguration } from '../api/src/workers/notification-delivery.ts';
import { resolveResourceProfile } from './resource-profile.mjs';
import { activeWebBuildOwner, acquireWebBuildLock, webBuildLockEnvironment } from './web-build-lock.mjs';

const scriptPath = fileURLToPath(import.meta.url);
const repositoryRoot = path.resolve(path.dirname(scriptPath), '..');
const isWindows = process.platform === 'win32';
const stateRoot = isWindows
  ? path.join(process.env.LOCALAPPDATA || os.homedir(), 'Platform')
  : path.join(process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'platform');
const binDirectory = path.join(stateRoot, 'bin');
const logDirectory = path.join(stateRoot, 'logs');
const statePath = path.join(stateRoot, 'processes.json');
const webFingerprintPath = path.join(stateRoot, 'web-build.fingerprint');
const startLockPath = path.join(stateRoot, 'start.lock');
const DEFAULT_DATABASE_POOL_WARM = 8;
const notificationWorkerReadyPath = path.join(stateRoot, 'notification-worker.ready.json');
const notificationWorkerShutdownPath = path.join(stateRoot, 'notification-worker.shutdown');
const webShutdownPath = path.join(stateRoot, 'web.shutdown');
const notificationWorkerPath = path.join(
  repositoryRoot,
  'api',
  'src',
  'workers',
  'notification-delivery-worker.ts',
);
const runtimeLogMaxBytes = 4 * 1024 * 1024;
const runtimeLogRetainedGenerations = 2;
const notificationWorkerMemoryMB = 128;
export const notificationWorkerStartupTimeoutMs = 60_000;
export const nodeDevelopmentStartupTimeoutMs = 180_000;
export const developmentRouteTimeoutMs = 120_000;
export const developmentRouteWarmConcurrency = 4;

function ensureStateDirectories() {
  mkdirSync(binDirectory, { recursive: true });
  mkdirSync(logDirectory, { recursive: true });
}

function replaceFileSync(temporaryPath, destinationPath) {
  try {
    renameSync(temporaryPath, destinationPath);
    return;
  } catch (error) {
    if (!isWindows) throw error;
  }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      if (existsSync(destinationPath)) unlinkSync(destinationPath);
      renameSync(temporaryPath, destinationPath);
      return;
    } catch (error) {
      if (attempt === 2) throw error;
      waitSynchronously(25 * (attempt + 1));
    }
  }
}

function runtimeEnvironment() {
  const env = loadEnvironment({ cwd: repositoryRoot });
  env.WEB_HOST ||= '127.0.0.1';
  env.WEB_PORT ||= '3000';
  if (!env.DB_PORT && env.DATABASE_URL) {
    try { env.DB_PORT = String(databaseEndpoint(env.DATABASE_URL).port); } catch { /* validation reports the malformed URL */ }
  }
  env.PLATFORM_TOOLS_ROOT ||= isWindows ? 'D:/tools' : '/opt/platform';
  env.PLATFORM_RESOURCE_PROFILE ||= 'auto';
  env.MULTISITE ||= 'false';
  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path');
  const inheritedPath = pathKey ? env[pathKey] : '';
  if (isWindows) {
    for (const key of Object.keys(env)) {
      if (key.toLowerCase() === 'path') delete env[key];
    }
    env.Path = `${binDirectory}${path.delimiter}${inheritedPath}`;
  } else {
    env.PATH = `${binDirectory}${path.delimiter}${inheritedPath}`;
  }
  return env;
}

function loadState() {
  if (!existsSync(statePath)) return { processes: {} };
  try {
    const state = JSON.parse(readFileSync(statePath, 'utf8'));
    if (!state || typeof state !== 'object' || !state.processes || typeof state.processes !== 'object') {
      throw new Error('launcher state must contain a processes object');
    }
    return state;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`launcher state is unreadable (${statePath}): ${detail}. Remove it only after confirming no owned process is running.`, { cause: error });
  }
}

function saveState(state) {
  ensureStateDirectories();
  const temporaryPath = `${statePath}.${process.pid}.tmp`;
  writeFileSync(temporaryPath, `${JSON.stringify(state, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  replaceFileSync(temporaryPath, statePath);
}

export function pidIsRunning(pid) {
  if (!Number.isInteger(pid) || pid < 1 || pid > 2_147_483_647) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    // Permission denial is not proof that a recorded process exited.
    return error.code !== 'ESRCH';
  }
}

function normalizeCommandPart(value) {
  return String(value || '').trim().replaceAll('\\', '/').replaceAll('"', '').toLowerCase();
}

export function processCommandMatchesRecord(record, commandLine) {
  const normalizedCommandLine = normalizeCommandPart(commandLine);
  const requiredParts = [record?.command, ...(record?.args || [])]
    .map(normalizeCommandPart)
    .filter(Boolean);
  return requiredParts.length >= 2
    && requiredParts.every((part) => normalizedCommandLine.includes(part));
}

export function powershellProcessCommandLine(pid, inspect = spawnSync) {
  if (!Number.isInteger(pid) || pid < 1 || pid > 2_147_483_647) return '';
  for (const command of ['pwsh.exe', 'powershell.exe']) {
    try {
      const result = inspect(command, ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden',
        '-Command', `(Get-CimInstance Win32_Process -Filter 'ProcessId = ${pid}').CommandLine`], {
        encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5_000, windowsHide: true,
      });
      const line = result.status === 0 ? String(result.stdout || '').trim() : '';
      if (line) return line;
    } catch { /* Try the next bounded native reader; unknown ownership stays unknown. */ }
  }
  return '';
}

export function processCommandLine(pid) {
  if (!pidIsRunning(pid)) return '';
  try {
    if (isWindows) {
      // Windows can deny or stall CIM inspection even for this process. The
      // launcher can prove its own command line from Node's immutable argv;
      // retain the conservative unknown result for every other PID.
      if (pid === process.pid) return [process.execPath, ...process.argv].join(' ');
      const systemRoot = process.env.SystemRoot || process.env.SYSTEMROOT || 'C:\\Windows';
      const wmicPath = path.join(systemRoot, 'System32', 'wbem', 'WMIC.exe');
      if (existsSync(wmicPath)) {
        const result = spawnSync(wmicPath, [
          'process',
          'where',
          `processid=${pid}`,
          'get',
          'CommandLine',
          '/value',
        ], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
          timeout: 5_000,
          windowsHide: true,
        });
        if (result.status === 0) {
          const commandLine = /^CommandLine=([\s\S]*)$/mu.exec(String(result.stdout || '').trim())?.[1]?.trim();
          if (commandLine) return commandLine;
        }
      }
      return powershellProcessCommandLine(pid);
    }
    const procPath = `/proc/${pid}/cmdline`;
    return String(existsSync(procPath)
      ? readFileSync(procPath, 'utf8').replaceAll('\u0000', ' ')
      : spawnSync('ps', ['-p', String(pid), '-o', 'command='], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
          timeout: 5_000,
        }).stdout ?? '');
  } catch {
    return '';
  }
}

export class ProcessOwnershipUnavailableError extends Error {
  constructor(pid) {
    super(`cannot verify ownership of live process ${pid}; preserving its record`);
    this.name = 'ProcessOwnershipUnavailableError';
  }
}

export function processMatchesRecord(record, inspect = processCommandLine) {
  if (!record || !pidIsRunning(record.pid)) return false;
  if (typeof record.command !== 'string' || !record.command.trim()
    || !Array.isArray(record.args) || record.args.length === 0
    || record.args.some((argument) => typeof argument !== 'string')) {
    throw new Error(`cannot verify ownership of live process ${record.pid}; preserving its record`);
  }
  const commandLine = inspect(record.pid);
  if (!String(commandLine || '').trim()) {
    throw new ProcessOwnershipUnavailableError(record.pid);
  }
  return processCommandMatchesRecord(record, commandLine);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd || repositoryRoot,
    env: options.env || process.env,
    stdio: options.quiet ? 'pipe' : 'inherit',
    encoding: 'utf8',
    timeout: options.timeoutMs,
    windowsHide: true,
  });
  if (result.error) {
    if (result.error.code === 'ETIMEDOUT') {
      throw new Error(`${command} exceeded its ${Math.round(options.timeoutMs / 1000)} second timeout`);
    }
    throw result.error;
  }
  if (result.status !== 0) {
    const detail = options.quiet ? `: ${(result.stderr || result.stdout || '').trim()}` : '';
    throw new Error(`${command} exited with status ${result.status}${detail}`);
  }
  return result.stdout || '';
}

export function webBuildLaunchConfiguration(environment = process.env, root = repositoryRoot) {
  const profile = resolveResourceProfile(environment.PLATFORM_RESOURCE_PROFILE);
  return { command: process.execPath,
    args: [`--max-old-space-size=${profile.webBuildMemoryMB}`, path.join(root, 'web', 'scripts', 'build.mjs'), '--build-worker'],
    cwd: path.join(root, 'web'), env: { ...environment, NODE_ENV: 'production' } };
}

function runWebBuildWithTimeout(options) {
  const launch = webBuildLaunchConfiguration(options.env);
  const command = launch.command;
  return new Promise((resolve, reject) => {
    const child = spawn(command, launch.args, {
      cwd: launch.cwd,
      env: launch.env,
      detached: !isWindows,
      windowsHide: true,
      stdio: 'inherit',
    });
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      stopSpawnedProcessTree(child.pid);
      reject(new Error(`${command} exceeded its ${Math.round(options.timeoutMs / 1000)} second timeout`));
    }, options.timeoutMs);
    child.once('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.once('exit', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`${command} exited with status ${code ?? 'unknown'}`));
    });
  });
}

function stopSpawnedProcessTree(pid) {
  if (!Number.isSafeInteger(pid) || pid < 1) return;
  if (isWindows) {
    spawnSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    return;
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    // The process may have exited between the timeout and termination.
  }
}

export function validateRuntimeEnvironment(env) {
  for (const name of ['DATABASE_URL', 'PLATFORM_URL', 'MARKETPLACE_URL']) {
    if (!env[name]) throw new Error(`${name} is required.`);
  }
  validateMultisiteMode(env.MULTISITE);
  let platformURL;
  try {
    platformURL = new URL(env.PLATFORM_URL);
  } catch {
    throw new Error('PLATFORM_URL must be a canonical absolute root Site URL.');
  }
  if (!['http:', 'https:'].includes(platformURL.protocol) || platformURL.username || platformURL.password || platformURL.pathname !== '/' || platformURL.search || platformURL.hash || platformURL.origin !== env.PLATFORM_URL) {
    throw new Error('PLATFORM_URL must be a canonical absolute root Site URL.');
  }
  const marketplaceURL = new URL(env.MARKETPLACE_URL);
  if (marketplaceURL.protocol !== 'https:' || marketplaceURL.port || marketplaceURL.username || marketplaceURL.password || marketplaceURL.pathname !== '/' || marketplaceURL.search || marketplaceURL.hash || marketplaceURL.origin !== env.MARKETPLACE_URL) {
    throw new Error('MARKETPLACE_URL must be a canonical HTTPS origin without a public port.');
  }
  for (const [name, value] of [['DATABASE_URL', env.DATABASE_URL]]) {
    let databaseURL;
    try {
      databaseURL = new URL(value);
    } catch {
      throw new Error(`${name} must be a valid PostgreSQL connection URL.`);
    }
    if (!['postgres:', 'postgresql:'].includes(databaseURL.protocol) || !databaseURL.hostname) {
      throw new Error(`${name} must include a PostgreSQL host and use the postgres:// protocol.`);
    }
    if (databaseURL.port && (!/^\d+$/u.test(databaseURL.port) || Number(databaseURL.port) < 1 || Number(databaseURL.port) > 65535)) {
      throw new Error(`${name} has an invalid port.`);
    }
  }
  validateStorageRoots(env);
}

export function validateMultisiteMode(value = 'false') {
  if (!['true', 'false'].includes(value)) throw new Error('MULTISITE must be true or false.');
  return value === 'true';
}

export function databaseEndpoint(connectionString) {
  const value = new URL(connectionString);
  return { host: (value.hostname || '127.0.0.1').replace(/^\[|\]$/gu, ''), port: Number(value.port || 5432) };
}

export function databaseMigrationCommand(mode) {
  return mode === 'dev' ? 'dev-up' : 'up';
}

function applyDatabaseMigrations(env, mode = 'start') {
  console.log('Applying PostgreSQL migrations...');
  try {
    run(process.execPath, [path.join(repositoryRoot, 'api', 'scripts', 'migrate.mjs'), databaseMigrationCommand(mode)], {
      env,
      timeoutMs: 120_000,
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Database migration failed. Check MIGRATION_DATABASE_URL/DATABASE_URL, migration checksums, and database locks. ${detail}`, { cause: error });
  }
}

function processLogPaths(name) {
  return {
    stdout: path.join(logDirectory, `${name}.log`),
    stderr: path.join(logDirectory, `${name}.err.log`),
  };
}

export function rotateLog(logPath, maxBytes = runtimeLogMaxBytes, retainedGenerations = runtimeLogRetainedGenerations) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new Error('maxBytes must be a positive integer');
  if (!Number.isSafeInteger(retainedGenerations) || retainedGenerations < 1) {
    throw new Error('retainedGenerations must be a positive integer');
  }
  if (!existsSync(logPath) || statSync(logPath).size < maxBytes) return false;

  for (let generation = retainedGenerations; generation >= 1; generation -= 1) {
    const source = generation === 1 ? logPath : `${logPath}.${generation - 1}`;
    const destination = `${logPath}.${generation}`;
    if (existsSync(destination)) unlinkSync(destination);
    if (existsSync(source)) {
      trimLogFile(source, maxBytes);
      renameSync(source, destination);
    }
  }
  return true;
}

function trimLogFile(logPath, maxBytes) {
  const size = statSync(logPath).size;
  if (size <= maxBytes) return;

  const input = openSync(logPath, 'r');
  const tail = Buffer.allocUnsafe(maxBytes);
  let bytesRead = 0;
  try {
    while (bytesRead < maxBytes) {
      const count = readSync(input, tail, bytesRead, maxBytes - bytesRead, size - maxBytes + bytesRead);
      if (count === 0) break;
      bytesRead += count;
    }
  } finally {
    closeSync(input);
  }
  writeFileSync(logPath, tail.subarray(0, bytesRead));
}

function startOwnedProcess(state, name, command, args, env, cwd = repositoryRoot, identity = '') {
  const existing = state.processes[name];
  if (existing && processMatchesRecord(existing) && (!identity || existing.identity === identity)) return existing;
  if (existing && processMatchesRecord(existing)) stopProcess(existing);

  ensureStateDirectories();
  const logs = processLogPaths(name);
  rotateLog(logs.stdout);
  rotateLog(logs.stderr);
  appendFileSync(logs.stdout, `\n[${new Date().toISOString()}] starting ${name}\n`, 'utf8');
  const stdout = openSync(logs.stdout, 'a');
  const stderr = openSync(logs.stderr, 'a');
  const child = spawn(command, args, {
    cwd,
    env,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', stdout, stderr],
  });
  child.unref();
  closeSync(stdout);
  closeSync(stderr);

  const record = { pid: child.pid, command, args, identity, startedAt: new Date().toISOString(), ...logs };
  state.processes[name] = record;
  saveState(state);
  return record;
}

function waitSynchronously(milliseconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function lockOwnerRecord(content) {
  try {
    const parsed = JSON.parse(content);
    if (!parsed || !Number.isInteger(parsed.pid)) return undefined;
    return parsed;
  } catch {
    const legacyPid = Number.parseInt(content.trim(), 10);
    if (!Number.isInteger(legacyPid)) return undefined;
    return { pid: legacyPid, command: process.execPath, args: [scriptPath] };
  }
}

export function lockOwnerIsActive(owner, inspect = processCommandLine) {
  if (!owner || !pidIsRunning(owner.pid)) return false;
  const commandLine = normalizeCommandPart(inspect(owner.pid));
  if (!commandLine) return true;
  const operation = normalizeCommandPart(owner.operation);
  return commandLine.includes('platform.mjs')
    && (!operation || commandLine.includes(operation));
}

function acquireStartLock(operation) {
  ensureStateDirectories();
  const token = randomUUID();
  const owner = { token, pid: process.pid, operation, command: process.execPath, args: [scriptPath] };
  for (let attempt = 0; attempt < 12; attempt += 1) {
    try {
      const descriptor = openSync(startLockPath, 'wx');
      try {
        writeFileSync(descriptor, `${JSON.stringify(owner)}\n`, 'utf8');
      } finally {
        closeSync(descriptor);
      }
      return () => {
        try {
          const current = lockOwnerRecord(readFileSync(startLockPath, 'utf8'));
          if (current?.token === token) unlinkSync(startLockPath);
        } catch {
          // A missing lock already represents the released state.
        }
      };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      let current;
      try {
        current = lockOwnerRecord(readFileSync(startLockPath, 'utf8'));
      } catch {
        // The creator may still be writing the newly-created lock.
      }
      if (!current && attempt < 10) {
        waitSynchronously(50);
        continue;
      }
      if (lockOwnerIsActive(current)) {
        throw new Error(`startup lock is held by a live process (pid ${current.pid}); ownership must be verified before recovery`, { cause: error });
      }
      unlinkSync(startLockPath);
    }
  }
  throw new Error('could not acquire the platform startup lock');
}

function stopProcess(record) {
  if (!processMatchesRecord(record)) return;
  const isNotificationWorker = record.args?.includes(notificationWorkerPath) ?? false;
  const isWeb = record.identity?.startsWith('web:') ?? false;
  if (isNotificationWorker || isWeb) {
    writeFileSync(isWeb ? webShutdownPath : notificationWorkerShutdownPath, `${record.identity || ''}\n`, { encoding: 'utf8', mode: 0o600 });
    if (!isWindows) process.kill(-record.pid, 'SIGTERM');
    const deadline = Date.now() + 20_000;
    const waiter = new Int32Array(new SharedArrayBuffer(4));
    while (pidIsRunning(record.pid) && Date.now() < deadline) {
      Atomics.wait(waiter, 0, 0, 100);
    }
    if (!pidIsRunning(record.pid)) return;
  }
  if (isWindows) {
    const result = spawnSync('taskkill.exe', ['/PID', String(record.pid), '/T', '/F'], {
      stdio: 'ignore',
      timeout: 20_000,
      windowsHide: true,
    });
    if (result.status !== 0 && processMatchesRecord(record)) {
      throw new Error(`could not stop owned process ${record.pid}`);
    }
    return;
  }
  process.kill(-record.pid, isNotificationWorker || isWeb ? 'SIGKILL' : 'SIGTERM');
  const deadline = Date.now() + 20_000;
  while (processMatchesRecord(record) && Date.now() < deadline) waitSynchronously(100);
  if (processMatchesRecord(record)) {
    process.kill(-record.pid, 'SIGKILL');
  }
}

export function changedRuntimeProcessNames(state, previousProcesses) {
  return ['notification-worker', 'web'].filter((name) => {
    const current = state.processes[name];
    const previous = previousProcesses[name];
    if (!current) return false;
    return !previous
      || current.pid !== previous.pid
      || current.identity !== previous.identity
      || current.startedAt !== previous.startedAt;
  });
}

export function cleanupFailedRuntimeStart(state, previousProcesses, {
  stopOwned = stopProcess, matches = processMatchesRecord, persist = saveState,
} = {}) {
  const failures = [];
  for (const name of changedRuntimeProcessNames(state, previousProcesses)) {
    const record = state.processes[name];
    try {
      stopOwned(record);
      if (!matches(record)) delete state.processes[name];
    } catch (error) {
      failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  persist(state);
  if (failures.length > 0) console.warn(`Could not fully clean up failed startup: ${failures.join('; ')}`);
}

export function cleanupFailedRuntimeReadiness(state, name, failure, cleanup = cleanupFailedRuntimeStart) {
  try {
    cleanup(state, { ...state.processes, [name]: undefined });
  } catch (cleanupFailure) {
    throw new AggregateError([failure, cleanupFailure], `${name} readiness failed; startup cleanup is incomplete.`, { cause: failure });
  }
  throw failure;
}

function tcpReady(host, port, timeoutMs = 800) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port: Number(port) });
    const finish = (ready) => {
      socket.destroy();
      resolve(ready);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

function probeHeaders(requestOrigin) {
  if (!requestOrigin) return undefined;
  try {
    const origin = new URL(requestOrigin);
    return { host: origin.host, 'x-forwarded-proto': origin.protocol.slice(0, -1) };
  } catch {
    return undefined;
  }
}

function probeResponse(url, timeoutMs, requestOrigin, readBody = false) {
  return new Promise((resolve, reject) => {
    const destination = new URL(url);
    const request = (destination.protocol === 'https:' ? httpsRequest : httpRequest)(destination, {
      headers: probeHeaders(requestOrigin), signal: AbortSignal.timeout(timeoutMs),
    }, (response) => {
      const status = response.statusCode ?? 0;
      if (!readBody) {
        response.destroy();
        resolve({ status });
        return;
      }
      const chunks = [];
      let bytes = 0;
      response.on('data', (chunk) => {
        bytes += chunk.length;
        if (bytes > 64 * 1024) request.destroy(new Error('Readiness response exceeds its limit.'));
        else chunks.push(chunk);
      });
      response.once('end', () => resolve({ status, body: Buffer.concat(chunks).toString('utf8') }));
      response.once('error', reject);
    });
    request.once('error', reject);
    request.end();
  });
}

async function httpReady(url, acceptedStatuses = [200], timeoutMs = 5000, requestOrigin) {
  try {
    const response = await probeResponse(url, timeoutMs, requestOrigin);
    return acceptedStatuses.includes(response.status);
  } catch {
    return false;
  }
}

export async function siteApiReady(url, timeoutMs = 5000, requestOrigin) {
  try {
    const response = await probeResponse(url, timeoutMs, requestOrigin, true);
    if (response.status !== 200) return false;
    const payload = JSON.parse(response.body);
    return payload !== null
      && typeof payload === 'object'
      && typeof payload.network_id === 'string'
      && payload.network_id.length > 0
      && typeof payload.site_id === 'string'
      && payload.site_id.length > 0
      && typeof payload.url === 'string'
      && payload.url.length > 0;
  } catch {
    return false;
  }
}

export async function monolithReady(applicationURL, timeoutMs = 5000, requestOrigin = applicationURL) {
  if (!await httpReady(`${applicationURL}/ready`, [200], timeoutMs, requestOrigin)) return false;
  if (!await siteApiReady(`${applicationURL}/api/v1/info`, timeoutMs, requestOrigin)) return false;
  // Exercise the same proxy path browsers use. A process can expose /ready
  // and /api/v1/info while the proxy still points at an obsolete API port.
  return httpReady(`${applicationURL}/login`, [200, 301, 302, 303, 307, 308], timeoutMs, requestOrigin);
}

export async function apiHealthReady(url, timeoutMs = 5000) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: 'manual' });
    if (response.status !== 200) return false;
    const payload = await response.json();
    return payload?.status === 'ok' && payload?.service === 'platform-api';
  } catch {
    return false;
  }
}

async function waitFor(name, check, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`${name} did not become ready within ${Math.round(timeoutMs / 1000)} seconds`);
}

async function waitForPortToClose(host, port, timeoutMs = 20_000) {
  await waitFor('Former web server shutdown', async () => !(await tcpReady(host, port)), timeoutMs);
}

function walkFiles(directory, matcher, files = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (
      ['node_modules', '.git', '.turbo', 'coverage', 'dist'].includes(entry.name)
      || entry.name.startsWith('.web-')
    ) continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) walkFiles(fullPath, matcher, files);
    else if (matcher(fullPath)) files.push(fullPath);
  }
  return files;
}

function workspacePackagePaths(repositoryRootInput = repositoryRoot) {
  const paths = [];
  for (const family of ['core', 'plugins', 'themes', 'languages', 'marketplace']) {
    const familyRoot = path.join(repositoryRootInput, family);
    if (!existsSync(familyRoot)) continue;
    for (const entry of readdirSync(familyRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const packagePath = path.join(family, entry.name);
      if (existsSync(path.join(repositoryRootInput, packagePath, 'package.json'))) paths.push(packagePath);
    }
  }
  return paths.sort();
}

function productionWebFiles(repositoryRootInput = repositoryRoot) {
  const workspacePaths = workspacePackagePaths(repositoryRootInput);
  const sourceRoots = [
    path.join(repositoryRootInput, 'api', 'src'),
    path.join(repositoryRootInput, 'web', 'src'),
    path.join(repositoryRootInput, 'web', 'public'),
    ...workspacePaths.map((workspacePath) => path.join(repositoryRootInput, workspacePath)),
  ].filter(existsSync);
  const files = sourceRoots.flatMap((root) => walkFiles(root, (file) => {
    const name = path.basename(file);
    return !file.endsWith('.tsbuildinfo') && !/\.test\.[cm]?[jt]sx?$/u.test(name)
      && !name.startsWith('.') && name !== 'tsconfig.check.json'
      && /\.(?:[cm]?[jt]sx?|json|css|html|po|pot|mo|svg|png|jpe?g|webp|woff2?|ttf|otf)$/u.test(name);
  }));
  // Runtime secrets and credentials are deliberately excluded from the build
  // fingerprint. Rotating a secret must not force a web rebuild or persist a
  // secret-derived digest in launcher state.
  const buildConfigurationFiles = [
    '.env.example',
    'package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    'api/package.json',
    'api/tsconfig.json',
    'web/package.json',
    'web/vite.config.ts',
    'web/index.html',
    'tools/web-build-integrity.mjs',
    'tools/resource-profile.mjs',
    'web/postcss.config.mjs',
    'web/tsconfig.json',
    'web/scripts/build.mjs',
    'web/scripts/run-web.mjs',
    ...workspacePaths.flatMap((workspacePath) => [
      `${workspacePath}/package.json`,
      `${workspacePath}/tsconfig.json`,
    ]),
  ];
  for (const name of buildConfigurationFiles) {
    const file = path.join(repositoryRootInput, name);
    if (existsSync(file)) files.push(file);
  }
  return [...new Set(files)].sort();
}

export function discoverStaticPageRoutes(appRoot = path.join(repositoryRoot, 'web', 'src', 'app')) {
  const routes = [];
  for (const file of walkFiles(appRoot, (candidate) => path.basename(candidate) === 'page.tsx')) {
    const relativeDirectory = path.relative(appRoot, path.dirname(file));
    const segments = relativeDirectory === '' ? [] : relativeDirectory.split(path.sep);
    if (segments.some((segment) => segment.startsWith('['))) continue;
    const publicSegments = segments.filter((segment) => !segment.startsWith('(') && !segment.startsWith('@'));
    routes.push(publicSegments.length === 0 ? '/' : `/${publicSegments.join('/')}`);
  }
  // Compile the public list path before readiness so the first real request
  // observes application startup, rather than Vite's lazy module transform.
  routes.push('/api/v1/posts?limit=50&offset=0');
  return [...new Set(routes)].sort();
}

export function webFingerprint(repositoryRootInput = repositoryRoot) {
  const hash = createHash('sha256');
  for (const file of productionWebFiles(repositoryRootInput)) {
    hash.update(path.relative(repositoryRootInput, file));
    hash.update(readFileSync(file));
  }
  return hash.digest('hex');
}

function newestProductionWebSourceTime() {
  return Math.max(...productionWebFiles().map((file) => statSync(file).mtimeMs));
}

export function productionBuildIntegrity(buildRoot = path.join(repositoryRoot, 'web', 'dist')) {
  return checkProductionBuildIntegrity(buildRoot);
}

export function productionWebBuildDirectory(fingerprint, webRoot = path.join(repositoryRoot, 'web')) {
  if (!/^[a-f0-9]{64}$/u.test(fingerprint)) throw new Error('Production web fingerprint must be a SHA-256 digest.');
  return path.join(webRoot, `.web-production-${fingerprint.slice(0, 16)}`);
}

export function productionWebStagingDirectory(webRoot = path.join(repositoryRoot, 'web'), fingerprint = '') {
  const suffix = fingerprint && /^[a-f0-9]{64}$/u.test(fingerprint) ? `-${fingerprint.slice(0, 16)}` : '';
  return path.join(webRoot, `.web-production-build${suffix}`);
}

export function pruneProductionWebBuilds(
  activeDirectory,
  webRoot = path.join(repositoryRoot, 'web'),
  retainedBuilds = 2,
) {
  if (!Number.isInteger(retainedBuilds) || retainedBuilds < 1 || retainedBuilds > 10) throw new Error('Retained builds must be between one and ten.');
  if (path.dirname(path.resolve(activeDirectory)) !== path.resolve(webRoot)) throw new Error('The active build must be directly inside the web workspace.');
  const buildPattern = /^\.web-production-[a-f0-9]{16}$/u;
  const candidates = readdirSync(webRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && buildPattern.test(entry.name))
    .map((entry) => ({
      name: entry.name,
      path: path.join(webRoot, entry.name),
      modifiedAt: statSync(path.join(webRoot, entry.name)).mtimeMs,
    }))
    .sort((left, right) => right.modifiedAt - left.modifiedAt);
  const activeName = path.basename(activeDirectory);
  const keep = new Set([activeName]);
  for (const candidate of candidates) {
    if (keep.size >= retainedBuilds) break;
    keep.add(candidate.name);
  }
  const removed = [];
  for (const candidate of candidates) {
    if (keep.has(candidate.name)) continue;
    rmSync(candidate.path, { recursive: true, force: true });
    removed.push(candidate.name);
  }
  return removed;
}

async function ensureProductionWebBuild(env, fingerprint) {
  const buildRoot = productionWebBuildDirectory(fingerprint);
  const buildRecordPath = path.join(buildRoot, 'build.json');
  const stored = existsSync(webFingerprintPath) ? readFileSync(webFingerprintPath, 'utf8').trim() : '';
  const expected = `production-v3:${fingerprint}`;
  const healthy = productionBuildIntegrity(buildRoot);
  if (healthy && stored === expected) return;
  if (healthy && statSync(buildRecordPath).mtimeMs >= newestProductionWebSourceTime()) {
    writeFileSync(webFingerprintPath, `${expected}\n`, 'utf8');
    return;
  }
  console.log('Building the production web application...');
  const stagingRoot = productionWebStagingDirectory(path.join(repositoryRoot, 'web'), fingerprint);
  const buildLock = acquireWebBuildLock({ environment: env, operation: 'platform production web build', targetDirectory: path.basename(buildRoot) });
  try {
    rmSync(stagingRoot, { recursive: true, force: true });
    await runWebBuildWithTimeout({
      env: { ...env, ...webBuildLockEnvironment(buildLock.token), WEB_BUILD_DIR: path.basename(stagingRoot) },
      timeoutMs: 15 * 60_000,
    });
    if (!productionBuildIntegrity(stagingRoot)) throw new Error('Production web build is incomplete or corrupt.');
    if (webFingerprint() !== fingerprint) throw new Error('Production sources changed during the build. Run platform start again.');
    const backupRoot = `${buildRoot}-backup`;
    // All fixed paths are confined to the workspace and protected by the build lock.
    if (existsSync(backupRoot)) {
      if (!existsSync(buildRoot)) {
        if (!productionBuildIntegrity(backupRoot)) throw new Error('An interrupted production build has an incomplete backup; preserve it for recovery.');
        renameSync(backupRoot, buildRoot);
      } else if (productionBuildIntegrity(buildRoot)) rmSync(backupRoot, { recursive: true, force: true });
      else throw new Error('An interrupted production build has a corrupt target; its backup was preserved for recovery.');
    }
    if (existsSync(buildRoot)) renameSync(buildRoot, backupRoot);
    try { renameSync(stagingRoot, buildRoot); }
    catch (error) {
      if (existsSync(backupRoot)) renameSync(backupRoot, buildRoot);
      throw error;
    }
    rmSync(backupRoot, { recursive: true, force: true });
  } finally {
    try { rmSync(stagingRoot, { recursive: true, force: true }); }
    finally { buildLock.release(); }
  }
  writeFileSync(webFingerprintPath, `${expected}\n`, 'utf8');
}

export function resetDevelopmentBundlerCache(webRoot = path.join(repositoryRoot, 'web')) {
  const cachePath = path.join(webRoot, 'node_modules', '.vite');
  rmSync(cachePath, { recursive: true, force: true });
}

/** Remove only complete generated dist output after production has been retired. */
export function removeProductionBuildForDevelopment(webRoot = path.join(repositoryRoot, 'web'), environment = process.env) {
  const root = path.resolve(webRoot);
  const target = path.join(root, 'dist');
  const entry = lstatSync(target, { throwIfNoEntry: false });
  if (!entry?.isDirectory() || entry.isSymbolicLink()) return false;
  const buildLock = acquireWebBuildLock({ environment, operation: 'development artifact cleanup', targetDirectory: 'dist' });
  try {
    // Physical confinement and integrity must both hold immediately before deletion.
    const current = lstatSync(target, { throwIfNoEntry: false });
    if (!current?.isDirectory() || current.isSymbolicLink() || lstatSync(root).isSymbolicLink()
      || path.dirname(realpathSync(target)) !== realpathSync(root) || !productionBuildIntegrity(target)) return false;
    rmSync(target, { recursive: true, force: true });
    return true;
  } finally { buildLock.release(); }
}

function webProcessIdentity(mode, env, profile, fingerprint = '') {
  const distDir = mode === 'dev' ? 'vite-development' : env.WEB_BUILD_DIR || 'dist';
  const memoryMB = mode === 'dev' ? profile.webDevelopmentMemoryMB : profile.webRuntimeMemoryMB;
  return [
    'web', mode, env.WEB_HOST, env.WEB_PORT, profile.webBundler, memoryMB,
    distDir, fingerprint, env.NOTIFICATION_WORKER_IDENTITY || '',
  ].join(':');
}

export function notificationWorkerLaunchConfiguration(mode, environment, fingerprint = '') {
  if (!['start', 'dev'].includes(mode)) throw new Error('Notification worker mode must be start or dev.');
  const workerConfiguration = notificationWorkerConfiguration(environment);
  const databaseURL = new URL(environment.DATABASE_URL);
  databaseURL.searchParams.set('pool_max_conns', '2');
  databaseURL.searchParams.set('pool_min_conns', '0');
  const workerEnvironment = {
    ...runtimeNodeEnvironment(environment, mode),
    DATABASE_URL: databaseURL.toString(),
    NODE_OPTIONS: `--max-old-space-size=${notificationWorkerMemoryMB}`,
  };
  const databaseIdentity = [databaseURL.hostname, databaseURL.port || '5432', databaseURL.pathname].join(':');
  const identity = [
    'notification-worker',
    mode,
    databaseIdentity,
    workerConfiguration.batchSize,
    workerConfiguration.pollMs,
    workerConfiguration.heartbeatMs,
    workerConfiguration.heartbeatStaleMs,
    notificationWorkerMemoryMB,
    fingerprint,
  ].join(':');
  workerEnvironment.NOTIFICATION_WORKER_READY_PATH = notificationWorkerReadyPath;
  workerEnvironment.NOTIFICATION_WORKER_SHUTDOWN_PATH = notificationWorkerShutdownPath;
  workerEnvironment.NOTIFICATION_WORKER_IDENTITY = identity;
  workerEnvironment.NOTIFICATION_WORKER_HEARTBEAT_MS = String(workerConfiguration.heartbeatMs);
  workerEnvironment.NOTIFICATION_WORKER_HEARTBEAT_STALE_MS = String(workerConfiguration.heartbeatStaleMs);
  return {
    command: process.execPath,
    args: [notificationWorkerPath],
    cwd: path.join(repositoryRoot, 'api'),
    env: workerEnvironment,
    identity,
  };
}

function startNotificationWorker(state, launch) {
  const existing = state.processes['notification-worker'];
  const reusable = existing
    && processMatchesRecord(existing)
    && existing.identity === launch.identity
    && !notificationWorkerShutdownPending(launch.identity);
  if (!reusable && existsSync(notificationWorkerReadyPath)) unlinkSync(notificationWorkerReadyPath);
  if (!reusable && existsSync(notificationWorkerShutdownPath)) unlinkSync(notificationWorkerShutdownPath);
  stopOwnedProcessWhenIdentityChanges(state, 'notification-worker', launch.identity);
  const record = startOwnedProcess(
    state,
    'notification-worker',
    launch.command,
    launch.args,
    launch.env,
    launch.cwd,
    launch.identity,
  );
  return { record, identity: launch.identity, environment: launch.env };
}

function notificationWorkerShutdownPending(identity) {
  try {
    return existsSync(notificationWorkerShutdownPath)
      && readFileSync(notificationWorkerShutdownPath, 'utf8').trim() === identity;
  } catch {
    return false;
  }
}

export function notificationWorkerReady(worker, {
  matches = processMatchesRecord, healthy = notificationWorkerHealthy,
} = {}) {
  try {
    return matches(worker.record)
      && healthy(worker.environment, undefined, worker.record.pid);
  } catch (error) {
    // A missing inspection can recover within the existing readiness deadline.
    if (error instanceof ProcessOwnershipUnavailableError) return false;
    throw error;
  }
}

async function waitForNotificationWorker(state, worker) {
  try {
    await waitForNotificationWorkerReadiness(() => notificationWorkerReady(worker));
  } catch (error) {
    cleanupFailedRuntimeReadiness(state, 'notification-worker', error);
  }
}

export async function waitForNotificationWorkerReadiness(
  check,
  waitForReady = waitFor,
) {
  await waitForReady(
    'Notification delivery worker',
    check,
    notificationWorkerStartupTimeoutMs,
  );
}

function stopOwnedProcessWhenIdentityChanges(state, name, identity) {
  const existing = state.processes[name];
  if (!existing || !processMatchesRecord(existing) || existing.identity === identity) return;
  stopProcess(existing);
  delete state.processes[name];
  saveState(state);
}

async function ensureWebRuntime(state, env, mode, identity, waitForReady = true) {
  const applicationURL = `http://${env.WEB_HOST}:${env.WEB_PORT}`;
  const existing = state.processes.web;
  const reusable = existing
    && processMatchesRecord(existing)
    && existing.identity === identity
    && (waitForReady ? await monolithReady(applicationURL, 5000, env.PLATFORM_URL) : await tcpReady(env.WEB_HOST, env.WEB_PORT));
  if (reusable) {
    if (mode === 'dev') removeProductionBuildForDevelopment(path.join(repositoryRoot, 'web'), env);
    return existing;
  }

  if (existing && processMatchesRecord(existing)) {
    stopProcess(existing);
    await waitForPortToClose(env.WEB_HOST, env.WEB_PORT);
  }
  delete state.processes.web;
  saveState(state);

  if (await tcpReady(env.WEB_HOST, env.WEB_PORT)) {
    throw new Error(`Web port ${env.WEB_HOST}:${env.WEB_PORT} is occupied by a process the launcher does not own.`);
  }

  const webRoot = path.join(repositoryRoot, 'web');
  if (mode === 'dev') removeProductionBuildForDevelopment(webRoot, env);
  const launch = webLaunchConfiguration(mode, runtimeNodeEnvironment(env, mode));
  if (existsSync(webShutdownPath)) unlinkSync(webShutdownPath);
  launch.env.WEB_SHUTDOWN_PATH = webShutdownPath;
  launch.env.WEB_RUNTIME_IDENTITY = identity;
  if (mode === 'dev') resetDevelopmentBundlerCache(webRoot);
  const record = startOwnedProcess(
    state,
    'web',
    process.execPath,
    launch.args,
    launch.env,
    webRoot,
    identity,
  );
  try {
    const timeoutMs = mode === 'dev' ? nodeDevelopmentStartupTimeoutMs : 60_000;
    await waitFor(waitForReady ? 'Node readiness' : 'Node listener',
      () => waitForReady ? monolithReady(applicationURL, 5000, env.PLATFORM_URL) : tcpReady(env.WEB_HOST, env.WEB_PORT), timeoutMs);
    return record;
  } catch (error) {
    cleanupFailedRuntimeReadiness(state, 'web', error);
  }
}

async function warmDevelopmentRoutes(env) {
  const routes = discoverStaticPageRoutes();
  const started = Date.now();
  let nextRoute = 0;
  const warmRoute = async (route) => {
    let lastError;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await new Promise((resolve, reject) => {
          const request = httpRequest({
            host: env.WEB_HOST,
            port: Number(env.WEB_PORT),
            path: route,
            method: 'GET',
            headers: { Host: `localhost:${env.WEB_PORT}` },
            signal: AbortSignal.timeout(developmentRouteTimeoutMs),
          }, (response) => {
            response.resume();
            response.once('end', () => {
              if ((response.statusCode ?? 500) >= 500) {
                reject(new Error(`returned ${response.statusCode}`));
                return;
              }
              resolve();
            });
          });
          request.once('error', reject);
          request.end();
        });
        lastError = undefined;
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (lastError) throw new Error(`could not prepare development route ${route}: ${lastError.message}`);
  };
  const warmWorker = async () => {
    while (nextRoute < routes.length) {
      const route = routes[nextRoute];
      nextRoute += 1;
      await warmRoute(route);
    }
  };
  const workerCount = Math.min(developmentRouteWarmConcurrency, routes.length);
  await Promise.all(Array.from({ length: workerCount }, () => warmWorker()));
  // Establish the normal public-list connection/plan set before readiness. A
  // single warmed request leaves the remaining pool connections cold, which
  // makes the first concurrent public read pay connection setup repeatedly.
  const publicPostsRoute = '/api/v1/posts?limit=50&offset=0';
  await Promise.all(Array.from({ length: DEFAULT_DATABASE_POOL_WARM }, () => warmRoute(publicPostsRoute)));
  console.log(`Prepared ${routes.length} development routes in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
}

export function nodeDevelopmentEnvironment(environment) {
  return runtimeNodeEnvironment(environment, 'dev');
}

export function runtimeNodeEnvironment(environment, mode = 'start') {
  const currentEnvironment = { ...environment };
  delete currentEnvironment.API_INTERNAL_URL;
  delete currentEnvironment.API_UPSTREAM;
  return {
    ...currentEnvironment,
    NODE_ENV: mode === 'dev' ? 'development' : 'production',
  };
}

async function startNativeInfrastructure(env) {
  const endpoint = databaseEndpoint(env.DATABASE_URL);
  if (!(await tcpReady(endpoint.host, endpoint.port))) {
    throw new Error(`PostgreSQL is unavailable on ${endpoint.host}:${endpoint.port}. Start the configured PostgreSQL service.`);
  }
}

export function writePlatformShortcut(directory = binDirectory, platformScript = scriptPath, windows = isWindows) {
  const quotedScript = windows ? `"${platformScript.replaceAll('%', '%%')}"` : `'${platformScript.replaceAll("'", "'\\''")}'`;
  const content = windows ? `@echo off\r\nnode ${quotedScript} %*\r\n` : `#!/bin/sh\nexec node ${quotedScript} "$@"\n`;
  const oldPlatform = windows ? `@echo off\r\nnode "${platformScript}" %*\r\n` : `#!/bin/sh\nexec node "${platformScript}" "$@"\n`;
  const destination = path.join(directory, windows ? 'platform.cmd' : 'platform');
  const existing = lstatSync(destination, { throwIfNoEntry: false });
  if (existing && (!existing.isFile() || ![content, oldPlatform].includes(readFileSync(destination, 'utf8')))) {
    throw new Error('The existing Platform shortcut is not owned by this launcher.');
  }
  const temporary = `${destination}.${randomUUID()}.tmp`;
  let ownsTemporary = false;
  try {
    const descriptor = openSync(temporary, 'wx', 0o755);
    ownsTemporary = true;
    try { writeFileSync(descriptor, content, 'utf8'); }
    finally { closeSync(descriptor); }
    renameSync(temporary, destination);
  } finally { if (ownsTemporary && existsSync(temporary)) unlinkSync(temporary); }
  const obsolete = path.join(directory, windows ? 'pnpm.cmd' : 'pnpm');
  const owned = windows ? '@echo off\r\ncorepack pnpm %*\r\n' : '#!/bin/sh\nexec corepack pnpm "$@"\n';
  if (lstatSync(obsolete, { throwIfNoEntry: false })?.isFile() && readFileSync(obsolete, 'utf8') === owned) unlinkSync(obsolete);
  return destination;
}

function installUserCommands(env) {
  ensureStateDirectories();
  writePlatformShortcut();
  if (isWindows) {
    const registryExecutable = path.join(env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows', 'System32', 'reg.exe');

    const query = spawnSync(registryExecutable, ['query', 'HKCU\\Environment', '/v', 'Path'], {
      env,
      encoding: 'utf8',
      windowsHide: true,
    });
    const match = query.status === 0 ? query.stdout.match(/Path\s+REG_(?:EXPAND_)?SZ\s+(.+)$/imu) : null;
    const current = match ? match[1].trim() : '';
    const entries = current.split(';').filter(Boolean);
    if (!entries.some((entry) => entry.toLowerCase() === binDirectory.toLowerCase())) {
      const updated = [...entries, binDirectory].join(';');
      run(registryExecutable, ['add', 'HKCU\\Environment', '/v', 'Path', '/t', 'REG_EXPAND_SZ', '/d', updated, '/f'], {
        env,
        quiet: true,
      });
    }
    return;
  }
}

async function start(command = 'start') {
  ensureStateDirectories();
  const env = runtimeNodeEnvironment(runtimeEnvironment(), command);
  const profile = resolveResourceProfile(env.PLATFORM_RESOURCE_PROFILE);
  const webMode = command === 'dev' ? 'dev' : 'start';
  const fingerprint = webMode === 'start' ? webFingerprint() : '';
  env.PLATFORM_RESOURCE_PROFILE = profile.name;
  validateRuntimeEnvironment(env);
  installUserCommands(env);
  const state = loadState();
  const previousProcesses = { ...state.processes };

  try {
    if (command === 'dev') {
      const developmentEnvironment = nodeDevelopmentEnvironment(env);
      const workerLaunch = notificationWorkerLaunchConfiguration(
        'dev',
        developmentEnvironment,
        webFingerprint(),
      );
      applyNotificationWorkerHealthEnvironment(developmentEnvironment, workerLaunch.env);
      await startNodeDevelopment(
        state,
        developmentEnvironment,
        profile,
        workerLaunch,
      );
      return;
    }

    env.WEB_BUILD_DIR = path.basename(productionWebBuildDirectory(fingerprint));
    const workerLaunch = notificationWorkerLaunchConfiguration(webMode, env, fingerprint);
    applyNotificationWorkerHealthEnvironment(env, workerLaunch.env);
    const webIdentity = webProcessIdentity(webMode, env, profile, fingerprint);
    const webMemoryMB = webMode === 'dev' ? profile.webDevelopmentMemoryMB : profile.webRuntimeMemoryMB;
    console.log(`Resource profile: ${profile.name} (${webMemoryMB} MB web limit, ${profile.webBundler})`);
    console.log(`Web mode: ${webMode === 'dev' ? 'development' : 'production'}`);
    console.log('Infrastructure mode: installed PostgreSQL');
    await startNativeInfrastructure(env);
    requireConstrainedDatabaseEnvelope(profile, databaseEnvelopeStatus(env));
    if (webMode === 'start') await ensureProductionWebBuild(env, fingerprint);
    // Start the listener before migrations so a slow or contended DDL change
    // cannot leave the platform offline. Readiness independently checks the
    // configured platform URL, complete migration inventory, and worker health.
    await ensureWebRuntime(state, env, webMode, webIdentity, false);
    applyDatabaseMigrations(env);
    const notificationWorker = startNotificationWorker(state, workerLaunch);
    await waitForNotificationWorker(state, notificationWorker);
    await ensureWebRuntime(state, env, webMode, webIdentity);
    try {
      pruneProductionWebBuilds(productionWebBuildDirectory(fingerprint));
    } catch (error) {
      console.warn(`Could not prune old production builds: ${error instanceof Error ? error.message : String(error)}`);
    }

    saveState(state);
    console.log('Platform is ready.');
    console.log(`Web:   http://${env.WEB_HOST}:${env.WEB_PORT}`);
    console.log(`API:   http://${env.WEB_HOST}:${env.WEB_PORT}/api/v1`);
    console.log('Shortcut: platform');
  } catch (error) {
    cleanupFailedRuntimeStart(state, previousProcesses);
    throw error;
  }
}

async function startNodeDevelopment(state, env, profile, workerLaunch) {
  const webIdentity = webProcessIdentity('dev', env, profile);
  console.log(`Resource profile: ${profile.name} (${profile.webDevelopmentMemoryMB} MB Node development limit, ${profile.webBundler})`);
  console.log('Application runtime: Node.js monolith');
  console.log('Infrastructure mode: installed PostgreSQL');
  await startNativeInfrastructure(env);
  requireConstrainedDatabaseEnvelope(profile, databaseEnvelopeStatus(env));
  await ensureWebRuntime(state, env, 'dev', webIdentity, false);
  applyDatabaseMigrations(env, 'dev');
  const notificationWorker = startNotificationWorker(state, workerLaunch);
  await waitForNotificationWorker(state, notificationWorker);
  await ensureWebRuntime(state, env, 'dev', webIdentity);
  saveState(state);
  const applicationURL = `http://${env.WEB_HOST}:${env.WEB_PORT}`;
  await warmDevelopmentRoutes(env);
  saveState(state);
  console.log('Platform Node development runtime is ready.');
  console.log(`Application: ${applicationURL}`);
  console.log(`API:         ${applicationURL}/api/v1`);
  console.log('Shortcut: platform');
}

export function applyNotificationWorkerHealthEnvironment(environment, workerEnvironment) {
  environment.NOTIFICATION_WORKER_READY_PATH = workerEnvironment.NOTIFICATION_WORKER_READY_PATH;
  environment.NOTIFICATION_WORKER_IDENTITY = workerEnvironment.NOTIFICATION_WORKER_IDENTITY;
  environment.NOTIFICATION_WORKER_HEARTBEAT_STALE_MS = workerEnvironment.NOTIFICATION_WORKER_HEARTBEAT_STALE_MS;
}

async function status() {
  const env = runtimeEnvironment();
  const buildOwner = activeWebBuildOwner({ environment: env });
  const profile = resolveResourceProfile(env.PLATFORM_RESOURCE_PROFILE);
  const state = loadState();
  const nodeDevelopment = state.processes.web?.identity?.startsWith('web:dev:') ?? false;
  const notificationWorker = state.processes['notification-worker'];
  const workerConfiguration = notificationWorkerConfiguration(env);
  const workerHealthEnvironment = {
    ...env,
    NOTIFICATION_WORKER_READY_PATH: notificationWorkerReadyPath,
    NOTIFICATION_WORKER_IDENTITY: notificationWorker?.identity,
    NOTIFICATION_WORKER_HEARTBEAT_STALE_MS: String(workerConfiguration.heartbeatStaleMs),
  };
  const notificationWorkerRunning = Boolean(
    notificationWorker
    && processMatchesRecord(notificationWorker)
    && notificationWorkerReady({
      record: notificationWorker,
      identity: notificationWorker.identity,
      environment: workerHealthEnvironment,
    }),
  );
  const databaseReady = await tcpReady(databaseEndpoint(env.DATABASE_URL).host, databaseEndpoint(env.DATABASE_URL).port);
  const checks = nodeDevelopment
    ? [
        ['PostgreSQL', databaseReady],
        ['Node monolith', await monolithReady(`http://${env.WEB_HOST}:${env.WEB_PORT}`, 5000, env.PLATFORM_URL)],
        ['Notification worker', notificationWorkerRunning],
      ]
    : [
        ['PostgreSQL', databaseReady],
        ['Node monolith', await monolithReady(`http://${env.WEB_HOST}:${env.WEB_PORT}`, 5000, env.PLATFORM_URL)],
        ['Notification worker', notificationWorkerRunning],
      ];
  if (profile.name === 'constrained') {
    const envelope = databaseReady
      ? databaseEnvelopeStatus(env)
      : { ready: false, detail: 'PostgreSQL is unavailable.' };
    checks.push(['PostgreSQL resource envelope', envelope.ready]);
    if (!envelope.ready) console.log(`detail ${envelope.detail}`);
  }
  for (const [name, ready] of checks) console.log(`${ready ? 'ready' : 'down '}  ${name}`);
  for (const [name, record] of Object.entries(state.processes)) {
    console.log(`${processMatchesRecord(record) ? 'owned' : 'stale'}  ${name} (pid ${record.pid})`);
  }
  if (buildOwner) {
    const startedAt = buildOwner.startedAt ? ` since ${buildOwner.startedAt}` : '';
    console.log(`busy   ${buildOwner.operation} (pid ${buildOwner.pid}${startedAt}, target ${buildOwner.targetDirectory})`);
  }
  if (checks.some(([, ready]) => !ready)) process.exitCode = 1;
}

function stop() {
  const state = loadState();
  for (const [name, processRecord] of Object.entries(state.processes)) {
    stopProcess(processRecord);
    delete state.processes[name];
  }
  if (existsSync(notificationWorkerReadyPath)) unlinkSync(notificationWorkerReadyPath);
  if (existsSync(notificationWorkerShutdownPath)) unlinkSync(notificationWorkerShutdownPath);
  saveState(state);
  console.log('Stopped processes owned by the Platform launcher. External PostgreSQL was left running.');
}

function logs() {
  ensureStateDirectories();
  console.log(logDirectory);
  const state = loadState();
  for (const [name, record] of Object.entries(state.processes)) {
    console.log(`${name}: ${record.stdout} | ${record.stderr}`);
  }
}

async function doctor() {
  const env = runtimeEnvironment();
  const profile = resolveResourceProfile(env.PLATFORM_RESOURCE_PROFILE);
  const availableMemoryMB = Math.round(os.freemem() / 1024 ** 2);
  const databaseEnvelope = databaseEnvelopeStatus(env);
  const checks = [
    ['Node.js', true, process.version],
    ['PostgreSQL', await tcpReady(databaseEndpoint(env.DATABASE_URL).host, databaseEndpoint(env.DATABASE_URL).port), `${databaseEndpoint(env.DATABASE_URL).host}:${databaseEndpoint(env.DATABASE_URL).port}`],
    ['PostgreSQL resource envelope', databaseEnvelope.ready, databaseEnvelope.detail],
    ['Environment file', existsSync(path.join(repositoryRoot, '.env')), path.join(repositoryRoot, '.env')],
    ['Resource profile', true, `${profile.name}; ${profile.webRuntimeMemoryMB} MB production web limit; ${profile.webDevelopmentMemoryMB} MB development web limit; ${availableMemoryMB} MB currently free`],
  ];
  for (const [name, ready, detail] of checks) {
    const state = ready ? 'ok  ' : 'fail';
    console.log(`${state} ${name}: ${detail}`);
  }
  if (checks.some(([, ready]) => !ready)) process.exitCode = 1;
}

export function databaseEnvelopeStatus(env) {
  const script = path.join(repositoryRoot, 'api', 'scripts', 'check-database-envelope.mjs');
  const result = spawnSync(process.execPath, [script], {
    cwd: repositoryRoot,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    timeout: 10_000,
  });
  if (result.status === 0) {
    return { ready: true, detail: String(result.stdout || '').trim() || 'verified' };
  }
  const output = String(result.stderr || result.stdout || '').trim();
  return {
    ready: false,
    detail: output || (result.error ? result.error.message : `check exited with status ${result.status}`),
  };
}

export function requireConstrainedDatabaseEnvelope(profile, status) {
  if (profile.name !== 'constrained' || status.ready) return;
  throw new Error(`PostgreSQL does not fit the constrained runtime envelope. ${status.detail}`);
}

export function parseCommand(args) {
  const requested = args[0] || 'start';
  const command = ['--help', '-h'].includes(requested) ? 'help' : requested;
  const allowed = new Set(['start', 'dev', 'status', 'stop', 'logs', 'doctor', 'help', 'extension', 'api-feature']);
  if (!allowed.has(command)) throw new Error('Unknown command. Use help to see supported commands.');
  if (!['extension', 'api-feature'].includes(command) && args.length > 1) throw new Error('This command takes no arguments. Use help to see supported commands.');
  return command;
}

async function main() {
  const arguments_ = process.argv.slice(2);
  const command = parseCommand(arguments_);
  if (command === 'help') {
    console.log('platform <start|dev|status|stop|logs|doctor>\nplatform extension help\nplatform api-feature help\nGenerator help, create --dry-run, check, test, status and recover run before startup locks or environment loading.');
    return;
  }
  if (command === 'extension' || command === 'api-feature') {
    const module = command === 'extension' ? await import('./extension.mjs') : await import('./api-feature.mjs');
    const result = await (command === 'extension' ? module.runExtensionTool : module.runApiFeatureTool)(arguments_.slice(1).length ? arguments_.slice(1) : ['help']);
    console.log('usage' in result ? result.usage : JSON.stringify(result));
    return;
  }
  if (command === 'start' || command === 'dev' || command === 'stop') {
    const release = acquireStartLock(command);
    try {
      if (command === 'stop') stop();
      else await start(command);
    } finally {
      release();
    }
  }
  else if (command === 'status') await status();
  else if (command === 'logs') logs();
  else if (command === 'doctor') await doctor();
}

if (path.resolve(process.argv[1] || '') === path.resolve(scriptPath)) {
  main().catch((error) => {
    console.error(`platform: ${error.message}`);
    process.exitCode = 1;
  });
}
