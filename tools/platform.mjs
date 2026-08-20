import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  chmodSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import net from 'node:net';
import { request as httpRequest } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nextLaunchConfiguration } from '../web/scripts/run-next.mjs';
import { resolveResourceProfile } from './resource-profile.mjs';

const scriptPath = fileURLToPath(import.meta.url);
const repositoryRoot = path.resolve(path.dirname(scriptPath), '..');
const isWindows = process.platform === 'win32';
const stateRoot = isWindows
  ? path.join(process.env.LOCALAPPDATA || os.homedir(), 'AlumniCommons')
  : path.join(process.env.XDG_STATE_HOME || path.join(os.homedir(), '.local', 'state'), 'alumnicommons');
const binDirectory = path.join(stateRoot, 'bin');
const logDirectory = path.join(stateRoot, 'logs');
const statePath = path.join(stateRoot, 'processes.json');
const fingerprintPath = path.join(stateRoot, 'go-build.fingerprint');
const webFingerprintPath = path.join(stateRoot, 'web-build.fingerprint');
const startLockPath = path.join(stateRoot, 'start.lock');
const runtimeLogMaxBytes = 4 * 1024 * 1024;
const runtimeLogRetainedGenerations = 2;

function ensureStateDirectories() {
  mkdirSync(binDirectory, { recursive: true });
  mkdirSync(logDirectory, { recursive: true });
}

export function parseEnv(content) {
  const values = {};
  for (const rawLine of content.split(/\r?\n/u)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator < 1) continue;
    const name = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[name] = value;
  }
  return values;
}

function runtimeEnvironment() {
  const envPath = path.join(repositoryRoot, '.env');
  const fileValues = existsSync(envPath) ? parseEnv(readFileSync(envPath, 'utf8')) : {};
  const env = { ...fileValues, ...process.env };
  env.API_HOST ||= '127.0.0.1';
  env.API_PORT ||= '8080';
  env.WEB_HOST ||= '127.0.0.1';
  env.WEB_PORT ||= '3000';
  env.PROXY_PORT ||= '80';
  env.PROXY_ADDRESS ||= `:${env.PROXY_PORT}`;
  env.API_UPSTREAM ||= `${env.API_HOST}:${env.API_PORT}`;
  env.WEB_UPSTREAM ||= `${env.WEB_HOST}:${env.WEB_PORT}`;
  env.VALKEY_URL ||= 'valkey://127.0.0.1:6379/0';
  env.PLATFORM_TOOLS_ROOT ||= isWindows ? 'D:/tools' : '/opt/alumnicommons';
  env.PLATFORM_RESOURCE_PROFILE ||= 'auto';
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
    return JSON.parse(readFileSync(statePath, 'utf8'));
  } catch {
    return { processes: {} };
  }
}

function saveState(state) {
  ensureStateDirectories();
  writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}

function pidIsRunning(pid) {
  if (!Number.isInteger(pid) || pid < 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function commandExists(command, env) {
  const checker = isWindows ? 'where.exe' : 'which';
  return spawnSync(checker, [command], { env, stdio: 'ignore', windowsHide: true }).status === 0;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd || repositoryRoot,
    env: options.env || process.env,
    stdio: options.quiet ? 'pipe' : 'inherit',
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = options.quiet ? `: ${(result.stderr || result.stdout || '').trim()}` : '';
    throw new Error(`${command} exited with status ${result.status}${detail}`);
  }
  return result.stdout || '';
}

function runPackageManager(args, options = {}) {
  const corepackScript = path.join(path.dirname(process.execPath), 'node_modules', 'corepack', 'dist', 'corepack.js');
  if (existsSync(corepackScript)) {
    return run(process.execPath, [corepackScript, 'pnpm', ...args], options);
  }
  return run('corepack', ['pnpm', ...args], options);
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
  if (existing && pidIsRunning(existing.pid) && (!identity || existing.identity === identity)) return existing;
  if (existing && pidIsRunning(existing.pid)) stopProcess(existing);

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

function acquireStartLock() {
  ensureStateDirectories();
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const descriptor = openSync(startLockPath, 'wx');
      writeFileSync(descriptor, `${process.pid}\n`, 'utf8');
      closeSync(descriptor);
      return () => {
        try {
          unlinkSync(startLockPath);
        } catch {
          // A missing lock already represents the released state.
        }
      };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const owner = Number.parseInt(readFileSync(startLockPath, 'utf8').trim(), 10);
      if (pidIsRunning(owner)) {
        throw new Error(`another platform start is already running (pid ${owner})`);
      }
      unlinkSync(startLockPath);
    }
  }
  throw new Error('could not acquire the platform startup lock');
}

function stopProcess(record) {
  if (!record || !pidIsRunning(record.pid)) return;
  if (isWindows) {
    spawnSync('taskkill.exe', ['/PID', String(record.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    return;
  }
  process.kill(-record.pid, 'SIGTERM');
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

async function httpReady(url, acceptedStatuses = [200], timeoutMs = 5000) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: 'manual' });
    return acceptedStatuses.includes(response.status);
  } catch {
    return false;
  }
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

function walkFiles(directory, matcher, files = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (['node_modules', '.git', '.next', '.next-dev', '.next-node-dev', '.turbo', 'coverage', 'dist'].includes(entry.name)) continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) walkFiles(fullPath, matcher, files);
    else if (matcher(fullPath)) files.push(fullPath);
  }
  return files;
}

function productionGoFiles() {
  const apiRoot = path.join(repositoryRoot, 'services', 'api');
  const files = walkFiles(apiRoot, (file) => file.endsWith('.go') && !file.endsWith('_test.go'));
  for (const name of ['go.mod', 'go.sum']) files.push(path.join(apiRoot, name));
  files.sort();
  return files;
}

function goFingerprint() {
  const files = productionGoFiles();
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(path.relative(repositoryRoot, file));
    hash.update(readFileSync(file));
  }
  return hash.digest('hex');
}

function newestProductionGoSourceTime() {
  return Math.max(...productionGoFiles().map((file) => statSync(file).mtimeMs));
}

function productionWebFiles() {
  const roots = [
    path.join(repositoryRoot, 'api'),
    path.join(repositoryRoot, 'web'),
    path.join(repositoryRoot, 'packages', 'api-client'),
    path.join(repositoryRoot, 'packages', 'design-tokens'),
    path.join(repositoryRoot, 'packages', 'ui'),
  ];
  const files = roots.flatMap((root) => walkFiles(root, (file) => !file.endsWith('.tsbuildinfo')));
  for (const name of ['.env', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'turbo.json']) {
    const file = path.join(repositoryRoot, name);
    if (existsSync(file)) files.push(file);
  }
  files.sort();
  return files;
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
  return [...new Set(routes)].sort();
}

function webFingerprint() {
  const hash = createHash('sha256');
  for (const file of productionWebFiles()) {
    hash.update(path.relative(repositoryRoot, file));
    hash.update(readFileSync(file));
  }
  return hash.digest('hex');
}

function newestProductionWebSourceTime() {
  return Math.max(...productionWebFiles().map((file) => statSync(file).mtimeMs));
}

function ensureProductionWebBuild(env, fingerprint) {
  const buildIDPath = path.join(repositoryRoot, 'web', '.next', 'BUILD_ID');
  const stored = existsSync(webFingerprintPath) ? readFileSync(webFingerprintPath, 'utf8').trim() : '';
  const expected = `production-v1:${fingerprint}`;
  if (existsSync(buildIDPath) && stored === expected) return;
  if (existsSync(buildIDPath) && statSync(buildIDPath).mtimeMs >= newestProductionWebSourceTime()) {
    writeFileSync(webFingerprintPath, `${expected}\n`, 'utf8');
    return;
  }

  console.log('Building the production web application...');
  runPackageManager(['--filter', 'web', 'build'], { env });
  writeFileSync(webFingerprintPath, `${expected}\n`, 'utf8');
}

function webProcessIdentity(mode, env, profile, fingerprint = '') {
  const distDir = mode === 'dev' ? '.next-node-dev' : '.next';
  const memoryMB = mode === 'dev' ? profile.webDevelopmentMemoryMB : profile.webRuntimeMemoryMB;
  return ['web', mode, env.WEB_HOST, env.WEB_PORT, profile.webBundler, memoryMB, distDir, fingerprint].join(':');
}

function stopOwnedProcessWhenIdentityChanges(state, name, identity) {
  const existing = state.processes[name];
  if (!existing || !pidIsRunning(existing.pid) || existing.identity === identity) return;
  stopProcess(existing);
  delete state.processes[name];
  saveState(state);
}

async function warmDevelopmentRoutes(env) {
  const routes = discoverStaticPageRoutes();
  const started = Date.now();
  for (const route of routes) {
    let lastError;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        await new Promise((resolve, reject) => {
          const request = httpRequest({
            host: env.WEB_HOST,
            port: Number(env.WEB_PORT),
            path: route,
            method: 'GET',
            headers: { Host: 'localhost' },
            signal: AbortSignal.timeout(30_000),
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
  }
  console.log(`Prepared ${routes.length} development routes in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
}

function buildGoBinaries(env, profile) {
  ensureStateDirectories();
  const extension = isWindows ? '.exe' : '';
  const apiBinary = path.join(binDirectory, `alumnicommons-api${extension}`);
  const fingerprint = goFingerprint();
  const storedFingerprint = existsSync(fingerprintPath) ? readFileSync(fingerprintPath, 'utf8').trim() : '';
  const previous = storedFingerprint.startsWith('production-v1:') ? storedFingerprint.slice('production-v1:'.length) : '';

  const apiFresh = existsSync(apiBinary);

  if (previous === '' && storedFingerprint !== '' && apiFresh) {
    if (statSync(apiBinary).mtimeMs >= newestProductionGoSourceTime()) {
      writeFileSync(fingerprintPath, `production-v1:${fingerprint}\n`, 'utf8');
      return { apiBinary, fingerprint };
    }
  }

  if (fingerprint !== previous || !apiFresh) {
    console.log('Building stable API binary...');
    const apiRoot = path.join(repositoryRoot, 'services', 'api');
    const buildEnv = { ...env, GOMAXPROCS: String(profile.goBuildMaxProcs) };
    if (!apiFresh || fingerprint !== previous) run('go', ['build', '-p', String(profile.goBuildParallelism), '-trimpath', '-o', apiBinary, './cmd/api'], { cwd: apiRoot, env: buildEnv });
    writeFileSync(fingerprintPath, `production-v1:${fingerprint}\n`, 'utf8');
  }
  return { apiBinary, fingerprint };
}

export function apiLaunchEnvironment(environment, profile) {
  return {
    ...environment,
    GOMEMLIMIT: `${profile.apiMemoryMB}MiB`,
    GOMAXPROCS: String(profile.apiMaxProcs),
  };
}

export function apiProcessIdentity(env, profile, fingerprint) {
  const configurationHash = createHash('sha256')
    .update(JSON.stringify([
      env.API_HOST,
      env.API_PORT,
      env.DATABASE_URL,
      env.VALKEY_URL,
      env.PLATFORM_URL,
      env.AUTH_OTP_DEV_ECHO,
      env.AUTH_OTP_PEPPER,
      env.OTEL_EXPORTER_OTLP_ENDPOINT,
    ]))
    .digest('hex')
    .slice(0, 16);
  return ['api', fingerprint, profile.apiMemoryMB, profile.apiMaxProcs, configurationHash].join(':');
}

export function nodeDevelopmentEnvironment(environment) {
  return {
    ...environment,
    API_INTERNAL_URL: `http://${environment.WEB_HOST}:${environment.WEB_PORT}`,
  };
}

function nativeTool(env, directory, executable) {
  const suffix = isWindows ? '.exe' : '';
  return path.join(env.PLATFORM_TOOLS_ROOT, directory, `${executable}${suffix}`);
}

async function startNativeInfrastructure(env) {
  if (!(await tcpReady('127.0.0.1', 5432))) {
    throw new Error('PostgreSQL is unavailable on 127.0.0.1:5432. Start the configured local service or install Docker.');
  }
  const endpoint = valkeyEndpoint(env);
  if (!(await tcpReady(endpoint.host, endpoint.port))) {
    throw new Error(`Valkey is unavailable on ${endpoint.host}:${endpoint.port}. Start the configured local service or install Docker.`);
  }
}

async function startDockerInfrastructure(env) {
  const compose = ['compose', '--env-file', path.join(repositoryRoot, '.env'), '-f', path.join(repositoryRoot, 'infrastructure', 'compose', 'docker-compose.yml')];
  const missing = [];
  if (!(await tcpReady('127.0.0.1', 5432))) missing.push('postgres');
  const endpoint = valkeyEndpoint(env);
  if (isLocalInfrastructureHost(endpoint.host) && !(await tcpReady(endpoint.host, endpoint.port))) missing.push('valkey');
  if (missing.length > 0) run('docker', [...compose, 'up', '-d', ...missing], { env });
  await waitFor('PostgreSQL', () => tcpReady('127.0.0.1', 5432));
  await waitFor('Valkey', () => tcpReady(endpoint.host, endpoint.port));
}

async function startNodeDevelopmentInfrastructure(env, dockerAvailable) {
  if (await tcpReady('127.0.0.1', 5432)) return;
  if (!dockerAvailable) {
    throw new Error('PostgreSQL is unavailable on 127.0.0.1:5432. Start the configured local service or install Docker.');
  }
  const compose = ['compose', '--env-file', path.join(repositoryRoot, '.env'), '-f', path.join(repositoryRoot, 'infrastructure', 'compose', 'docker-compose.yml')];
  run('docker', [...compose, 'up', '-d', 'postgres'], { env });
  await waitFor('PostgreSQL', () => tcpReady('127.0.0.1', 5432));
}

function valkeyEndpoint(env) {
  let parsed;
  try {
    parsed = new URL(env.VALKEY_URL);
  } catch {
    throw new Error('VALKEY_URL must be an absolute valkey:// or valkeys:// URL.');
  }
  if (!['valkey:', 'valkeys:'].includes(parsed.protocol) || !parsed.hostname) {
    throw new Error('VALKEY_URL must be an absolute valkey:// or valkeys:// URL.');
  }
  return { host: parsed.hostname, port: Number(parsed.port || 6379) };
}

function isLocalInfrastructureHost(host) {
  return ['127.0.0.1', 'localhost', '::1'].includes(host);
}

async function ensureProxy(state, env, dockerAvailable) {
  const configPath = path.join(repositoryRoot, 'infrastructure', 'proxy', 'Caddyfile');
  const configHash = createHash('sha256').update(readFileSync(configPath)).digest('hex').slice(0, 16);
  const identity = ['proxy', env.PROXY_ADDRESS, env.API_UPSTREAM, env.WEB_UPSTREAM, configHash].join(':');
  stopOwnedProcessWhenIdentityChanges(state, 'proxy', identity);
  const proxyUrl = `http://127.0.0.1:${env.PROXY_PORT}/health`;
  if (await apiHealthReady(proxyUrl)) return;
  if (dockerAvailable) {
    const compose = ['compose', '--env-file', path.join(repositoryRoot, '.env'), '-f', path.join(repositoryRoot, 'infrastructure', 'compose', 'docker-compose.yml')];
    run('docker', [...compose, 'up', '-d', 'proxy'], { env });
  } else {
    const caddy = nativeTool(env, 'caddy', 'caddy');
    if (!existsSync(caddy)) throw new Error(`Caddy executable not found at ${caddy}`);
    startOwnedProcess(state, 'proxy', caddy, ['run', '--config', configPath], env, repositoryRoot, identity);
  }
  await waitFor('Caddy proxy', () => apiHealthReady(proxyUrl));
}

function installUserCommands(env) {
  ensureStateDirectories();
  if (isWindows) {
    const platformShim = `@echo off\r\nnode "${scriptPath}" %*\r\n`;
    const pnpmShim = '@echo off\r\ncorepack pnpm %*\r\n';
    const registryExecutable = path.join(env.SystemRoot || env.SYSTEMROOT || 'C:\\Windows', 'System32', 'reg.exe');
    writeFileSync(path.join(binDirectory, 'platform.cmd'), platformShim, 'utf8');
    writeFileSync(path.join(binDirectory, 'pnpm.cmd'), pnpmShim, 'utf8');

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

  const platformShim = `#!/bin/sh\nexec node "${scriptPath}" "$@"\n`;
  const pnpmShim = '#!/bin/sh\nexec corepack pnpm "$@"\n';
  for (const [name, content] of [['platform', platformShim], ['pnpm', pnpmShim]]) {
    const destination = path.join(binDirectory, name);
    writeFileSync(destination, content, 'utf8');
    chmodSync(destination, 0o755);
  }
}

async function start(command = 'start') {
  ensureStateDirectories();
  const env = runtimeEnvironment();
  const profile = resolveResourceProfile(env.PLATFORM_RESOURCE_PROFILE);
  const webMode = command === 'dev' ? 'dev' : 'start';
  const fingerprint = webMode === 'start' ? webFingerprint() : '';
  const webIdentity = webProcessIdentity(webMode, env, profile, fingerprint);
  env.PLATFORM_RESOURCE_PROFILE = profile.name;
  installUserCommands(env);
  const state = loadState();
  const dockerAvailable = commandExists('docker', env);

  if (command === 'dev') {
    await startNodeDevelopment(state, nodeDevelopmentEnvironment(env), profile, dockerAvailable);
    return;
  }

  stopOwnedProcessWhenIdentityChanges(state, 'web', webIdentity);
  const webMemoryMB = webMode === 'dev' ? profile.webDevelopmentMemoryMB : profile.webRuntimeMemoryMB;
  console.log(`Resource profile: ${profile.name} (${profile.goBuildParallelism} Go build job, ${profile.apiMemoryMB} MB API target, ${webMemoryMB} MB web limit, ${profile.webBundler})`);
  console.log(`Web mode: ${webMode === 'dev' ? 'development' : 'production'}`);
  const { apiBinary, fingerprint: apiFingerprint } = buildGoBinaries(env, profile);
  if (webMode === 'start') ensureProductionWebBuild(env, fingerprint);
  console.log(`Infrastructure mode: ${dockerAvailable ? 'Docker Compose' : 'installed local services'}`);
  if (dockerAvailable) await startDockerInfrastructure(env);
  else await startNativeInfrastructure(env);

  const apiIdentity = apiProcessIdentity(env, profile, apiFingerprint);
  stopOwnedProcessWhenIdentityChanges(state, 'api', apiIdentity);
  if (!(await tcpReady(env.API_HOST, env.API_PORT))) {
    startOwnedProcess(state, 'api', apiBinary, [], apiLaunchEnvironment(env, profile), repositoryRoot, apiIdentity);
  }
  if (!(await tcpReady(env.WEB_HOST, env.WEB_PORT))) {
    const webRoot = path.join(repositoryRoot, 'web');
    const launch = nextLaunchConfiguration(webMode, env);
    startOwnedProcess(state, 'web', process.execPath, launch.args, launch.env, webRoot, webIdentity);
  }

  await waitFor('API readiness', () => httpReady(`http://${env.API_HOST}:${env.API_PORT}/ready`), 60_000);
  await waitFor('Web server', () => tcpReady(env.WEB_HOST, env.WEB_PORT), 60_000);
  if (webMode === 'dev') await warmDevelopmentRoutes(env);
  await ensureProxy(state, env, dockerAvailable);

  saveState(state);
  console.log('AlumniCommons is ready.');
  console.log(`Web:   http://${env.WEB_HOST}:${env.WEB_PORT}`);
  console.log(`API:   http://${env.API_HOST}:${env.API_PORT}`);
  console.log(`Proxy: http://127.0.0.1:${env.PROXY_PORT}`);
  console.log('Shortcut: platform');
}

async function startNodeDevelopment(state, env, profile, dockerAvailable) {
  const webIdentity = webProcessIdentity('dev', env, profile);
  stopOwnedProcessWhenIdentityChanges(state, 'web', webIdentity);
  for (const name of ['api', 'proxy']) {
    const record = state.processes[name];
    if (record) stopProcess(record);
    delete state.processes[name];
  }
  saveState(state);

  console.log(`Resource profile: ${profile.name} (${profile.webDevelopmentMemoryMB} MB Node development limit, ${profile.webBundler})`);
  console.log('Application runtime: Node.js monolith');
  console.log(`Infrastructure mode: ${dockerAvailable ? 'Docker Compose' : 'installed PostgreSQL'}`);
  await startNodeDevelopmentInfrastructure(env, dockerAvailable);

  if (!(await tcpReady(env.WEB_HOST, env.WEB_PORT))) {
    const webRoot = path.join(repositoryRoot, 'web');
    const launch = nextLaunchConfiguration('dev', env);
    startOwnedProcess(state, 'web', process.execPath, launch.args, launch.env, webRoot, webIdentity);
  }

  const applicationURL = `http://${env.WEB_HOST}:${env.WEB_PORT}`;
  await waitFor('Node readiness', () => httpReady(`${applicationURL}/ready`), 60_000);
  await warmDevelopmentRoutes(env);
  saveState(state);
  console.log('AlumniCommons Node development runtime is ready.');
  console.log(`Application: ${applicationURL}`);
  console.log(`API:         ${applicationURL}/api/v1`);
  console.log('Shortcut: platform');
}

async function status() {
  const env = runtimeEnvironment();
  const state = loadState();
  const nodeDevelopment = state.processes.web?.identity?.startsWith('web:dev:') ?? false;
  const endpoint = valkeyEndpoint(env);
  const checks = nodeDevelopment
    ? [
        ['PostgreSQL', await tcpReady('127.0.0.1', 5432)],
        ['Node monolith', await httpReady(`http://${env.WEB_HOST}:${env.WEB_PORT}/ready`)],
      ]
    : [
        ['PostgreSQL', await tcpReady('127.0.0.1', 5432)],
        ['Valkey', await tcpReady(endpoint.host, endpoint.port)],
        ['API', await httpReady(`http://${env.API_HOST}:${env.API_PORT}/ready`)],
        ['Web', await tcpReady(env.WEB_HOST, env.WEB_PORT)],
        ['Proxy', await apiHealthReady(`http://127.0.0.1:${env.PROXY_PORT}/health`)],
      ];
  for (const [name, ready] of checks) console.log(`${ready ? 'ready' : 'down '}  ${name}`);
  for (const [name, record] of Object.entries(state.processes)) {
    console.log(`${pidIsRunning(record.pid) ? 'owned' : 'stale'}  ${name} (pid ${record.pid})`);
  }
  if (checks.some(([, ready]) => !ready)) process.exitCode = 1;
}

function stop() {
  const state = loadState();
  for (const [name, processRecord] of Object.entries(state.processes)) {
    stopProcess(processRecord);
    delete state.processes[name];
  }
  saveState(state);
  console.log('Stopped processes owned by the AlumniCommons launcher. External PostgreSQL and Valkey services were left running.');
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
  const endpoint = valkeyEndpoint(env);
  const profile = resolveResourceProfile(env.PLATFORM_RESOURCE_PROFILE);
  const availableMemoryMB = Math.round(os.freemem() / 1024 ** 2);
  const checks = [
    ['Node.js', true, process.version],
    ['Corepack', commandExists('corepack', env), 'required for pnpm'],
    ['Go', commandExists('go', env), 'required for API builds'],
    ['Docker', commandExists('docker', env), 'optional when native tools are installed'],
    ['PostgreSQL', await tcpReady('127.0.0.1', 5432), '127.0.0.1:5432'],
    ['Valkey', await tcpReady(endpoint.host, endpoint.port), `${endpoint.host}:${endpoint.port}`],
    ['Caddy binary', existsSync(nativeTool(env, 'caddy', 'caddy')), nativeTool(env, 'caddy', 'caddy')],
    ['Environment file', existsSync(path.join(repositoryRoot, '.env')), path.join(repositoryRoot, '.env')],
    ['Resource profile', true, `${profile.name}; ${profile.goBuildParallelism} Go build job(s); ${profile.apiMemoryMB} MB API target; ${profile.webRuntimeMemoryMB} MB production web limit; ${profile.webDevelopmentMemoryMB} MB development web limit; ${availableMemoryMB} MB currently free`],
  ];
  for (const [name, ready, detail] of checks) {
    const state = ready ? 'ok  ' : name === 'Docker' ? 'skip' : 'fail';
    console.log(`${state} ${name}: ${detail}`);
  }
  if (checks.some(([name, ready]) => !ready && !['Docker'].includes(name))) process.exitCode = 1;
}

export function parseCommand(args) {
  const command = args[0] || 'start';
  const allowed = new Set(['start', 'dev', 'status', 'stop', 'logs', 'doctor']);
  if (!allowed.has(command)) throw new Error(`Unknown command "${command}". Use start, dev, status, stop, logs, or doctor.`);
  return command;
}

async function main() {
  const command = parseCommand(process.argv.slice(2));
  if (command === 'start' || command === 'dev') {
    const release = acquireStartLock();
    try {
      await start(command);
    } finally {
      release();
    }
  }
  else if (command === 'status') await status();
  else if (command === 'stop') stop();
  else if (command === 'logs') logs();
  else if (command === 'doctor') await doctor();
}

if (path.resolve(process.argv[1] || '') === path.resolve(scriptPath)) {
  main().catch((error) => {
    console.error(`platform: ${error.message}`);
    process.exitCode = 1;
  });
}
