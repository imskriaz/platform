import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  applyNotificationWorkerHealthEnvironment,
  apiHealthReady,
  changedRuntimeProcessNames,
  databaseEndpoint,
  databaseMigrationCommand,
  developmentRouteWarmConcurrency,
  developmentRouteTimeoutMs,
  discoverStaticPageRoutes,
  monolithReady,
  nodeDevelopmentEnvironment,
  notificationWorkerLaunchConfiguration,
  notificationWorkerStartupTimeoutMs,
  nodeDevelopmentStartupTimeoutMs,
  parseCommand,
  productionBuildIntegrity,
  pruneProductionWebBuilds,
  productionWebBuildDirectory,
  productionWebStagingDirectory,
  requireConstrainedDatabaseEnvelope,
  resetDevelopmentBundlerCache,
  removeProductionBuildForDevelopment,
  rotateLog,
  runtimeNodeEnvironment,
  siteApiReady,
  validateRuntimeEnvironment,
  validateMultisiteMode,
  waitForNotificationWorkerReadiness,
} from './platform.mjs';
import { resolveResourceProfile } from './resource-profile.mjs';
import { webLaunchConfiguration } from '../web/scripts/run-web.mjs';
import { writeBuildIntegrity } from './web-build-integrity.mjs';
import { acquireWebBuildLock } from './web-build-lock.mjs';

test('parseCommand defaults to start and accepts the public commands', () => {
  assert.equal(parseCommand([]), 'start');
  for (const command of ['start', 'dev', 'status', 'stop', 'logs', 'doctor', 'help', 'extension', 'api-feature']) {
    assert.equal(parseCommand([command]), command);
  }
  assert.equal(parseCommand(['--help']), 'help');
  assert.equal(parseCommand(['-h']), 'help');
  assert.equal(parseCommand(['extension', 'help']), 'extension');
  assert.equal(parseCommand(['api-feature', 'create', '--root', 'example']), 'api-feature');
});

test('parseCommand rejects unknown commands', () => {
  assert.throws(() => parseCommand(['launch']), /Unknown command/u);
  assert.throws(() => parseCommand(['start', '--unknown']), /takes no arguments/u);
  assert.throws(() => parseCommand(['help', '--unknown']), /takes no arguments/u);
});

test('resource profile protects small development machines', () => {
  const profile = resolveResourceProfile('auto', { totalMemoryBytes: 8 * 1024 ** 3, logicalCPUs: 4 });
  assert.equal(profile.name, 'constrained');
  assert.equal(profile.webBundler, 'vite');
  assert.equal(profile.webDevelopmentMemoryMB, 768);
  assert.equal(profile.webRuntimeMemoryMB, 1024);
});

test('constrained startup fails closed when PostgreSQL exceeds its resource envelope', () => {
  assert.throws(
    () => requireConstrainedDatabaseEnvelope(
      { name: 'constrained' },
      { ready: false, detail: 'shared_buffers is 1 GiB' },
    ),
    /shared_buffers is 1 GiB/u,
  );
  assert.doesNotThrow(() => requireConstrainedDatabaseEnvelope(
    { name: 'balanced' },
    { ready: false, detail: 'operator-selected larger profile' },
  ));
});

test('Fastify development uses Vite with the constrained development ceiling', () => {
  const launch = webLaunchConfiguration('dev', {
    PLATFORM_RESOURCE_PROFILE: 'constrained', WEB_HOST: '127.0.0.1', WEB_PORT: '3000',
  });
  assert.deepEqual(launch.args.slice(0, 2), ['--import', 'tsx']);
  assert.equal(launch.env.NODE_OPTIONS, '--max-old-space-size=768');
  assert.equal(launch.env.WEB_BUILD_DIR, 'dist');
});

test('development startup discards disposable Vite cache state', () => {
  const webRoot = mkdtempSync(path.join(os.tmpdir(), 'platform-web-'));
  const cacheRoot = path.join(webRoot, 'node_modules');
  const viteCache = path.join(cacheRoot, '.vite');
  try {
    mkdirSync(viteCache, { recursive: true });
    writeFileSync(path.join(viteCache, 'partial.json'), 'partial cache');
    writeFileSync(path.join(cacheRoot, 'preserved.txt'), 'other cache');

    resetDevelopmentBundlerCache(webRoot);

    assert.equal(existsSync(viteCache), false);
    assert.equal(readFileSync(path.join(cacheRoot, 'preserved.txt'), 'utf8'), 'other cache');
  } finally {
    rmSync(webRoot, { recursive: true, force: true });
  }
});

test('development cleanup removes verified production dist and preserves partial output, other bundles and active build ownership', () => {
  const fixture = mkdtempSync(path.join(os.tmpdir(), 'platform-dev-build-'));
  const webRoot = path.join(fixture, 'web');
  const dist = path.join(webRoot, 'dist');
  const environment = { PLATFORM_STATE_ROOT: path.join(fixture, 'state') };
  try {
    mkdirSync(path.join(dist, 'server'), { recursive: true });
    mkdirSync(path.join(dist, 'client', '.vite'), { recursive: true });
    mkdirSync(path.join(dist, 'client', 'assets'), { recursive: true });
    writeFileSync(path.join(dist, 'client', '.vite', 'manifest.json'), JSON.stringify({
      'index.html': { file: 'assets/required.js', isEntry: true },
    }));
    for (const file of ['index.mjs', 'isolated-plugin-worker.mjs', 'plugin-sql-policy.mjs', 'plugin-command-identity.mjs']) {
      writeFileSync(path.join(dist, 'server', file), 'export {};');
    }
    assert.equal(removeProductionBuildForDevelopment(webRoot, environment), false);
    assert.equal(existsSync(dist), true);
    writeFileSync(path.join(dist, 'client', 'assets', 'required.js'), 'export {};');
    writeBuildIntegrity(dist);
    writeFileSync(path.join(webRoot, 'preserved.txt'), 'source');
    const lock = acquireWebBuildLock({ environment });
    try { assert.throws(() => removeProductionBuildForDevelopment(webRoot, environment), /already running/u); }
    finally { lock.release(); }
    assert.equal(productionBuildIntegrity(dist), true);
    assert.equal(removeProductionBuildForDevelopment(webRoot, environment), true);
    assert.equal(existsSync(dist), false);
    assert.equal(readFileSync(path.join(webRoot, 'preserved.txt'), 'utf8'), 'source');
    assert.equal(removeProductionBuildForDevelopment(webRoot, environment), false);
  } finally { rmSync(fixture, { recursive: true, force: true }); }
});

test('development cleanup refuses a dist filesystem alias without removing its target', () => {
  const fixture = mkdtempSync(path.join(os.tmpdir(), 'platform-dev-alias-'));
  const webRoot = path.join(fixture, 'web');
  const outside = path.join(fixture, 'outside');
  try {
    mkdirSync(webRoot);
    mkdirSync(outside);
    writeFileSync(path.join(outside, 'protected.txt'), 'preserve');
    symlinkSync(outside, path.join(webRoot, 'dist'), process.platform === 'win32' ? 'junction' : 'dir');
    assert.equal(removeProductionBuildForDevelopment(webRoot, { PLATFORM_STATE_ROOT: path.join(fixture, 'state') }), false);
    assert.equal(readFileSync(path.join(outside, 'protected.txt'), 'utf8'), 'preserve');
    assert.equal(existsSync(path.join(webRoot, 'dist')), true);
  } finally { rmSync(fixture, { recursive: true, force: true }); }
});

test('one ephemeral development authentication secret is shared by the development runtime', () => {
  const launch = webLaunchConfiguration('dev', {
    AUTH_OTP_DEV_ECHO: 'true', PLATFORM_RESOURCE_PROFILE: 'constrained',
  });
  assert.match(launch.env.AUTH_OTP_PEPPER, /^[A-Za-z0-9_-]{43}$/u);

  const configured = webLaunchConfiguration('start', {
    AUTH_OTP_DEV_ECHO: 'true', AUTH_OTP_PEPPER: 'configured-secret',
    PLATFORM_RESOURCE_PROFILE: 'constrained',
  });
  assert.equal(configured.env.AUTH_OTP_PEPPER, 'configured-secret');
});

test('Fastify production launch never enables a development bundler', () => {
  const launch = webLaunchConfiguration('start', {
    PLATFORM_RESOURCE_PROFILE: 'constrained', WEB_HOST: '127.0.0.1', WEB_PORT: '3000',
  });
  assert.match(launch.args[0], /dist[\\/]server[\\/]index\.mjs$/u);
  assert.ok(!launch.args.includes('--turbopack'));
  assert.ok(!launch.args.includes('--webpack'));
  assert.equal(launch.env.NODE_OPTIONS, '--max-old-space-size=1024');
  assert.equal(launch.env.WEB_BUILD_DIR, 'dist');
});

test('Fastify production launch serves the selected immutable build directory', () => {
  const launch = webLaunchConfiguration('start', {
    WEB_BUILD_DIR: '.web-production-current',
    PLATFORM_RESOURCE_PROFILE: 'constrained',
  });
  assert.equal(launch.env.WEB_BUILD_DIR, '.web-production-current');
});

test('production builds use a source-addressed directory outside the mutable default', () => {
  const fingerprint = 'a'.repeat(64);
  assert.equal(
    productionWebBuildDirectory(fingerprint, 'D:/web'),
    path.join('D:/web', '.web-production-aaaaaaaaaaaaaaaa'),
  );
  assert.throws(() => productionWebBuildDirectory('invalid', 'D:/web'), /SHA-256/u);
});

test('production build integrity rejects missing, tampered, and unexpected output', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'platform-build-'));
  try {
    mkdirSync(path.join(directory, 'server'), { recursive: true });
    mkdirSync(path.join(directory, 'client', '.vite'), { recursive: true });
    mkdirSync(path.join(directory, 'client', 'assets'), { recursive: true });
    writeFileSync(path.join(directory, 'server', 'index.mjs'), 'export {};');
    writeFileSync(path.join(directory, 'client', '.vite', 'manifest.json'), JSON.stringify({
      'index.html': { file: 'assets/required.js', isEntry: true },
    }));
    assert.equal(productionBuildIntegrity(directory), false);
    writeFileSync(path.join(directory, 'client', 'assets', 'required.js'), 'export {};');
    assert.throws(() => writeBuildIntegrity(directory), /incomplete server or client output/u);
    for (const file of ['isolated-plugin-worker.mjs', 'plugin-sql-policy.mjs', 'plugin-command-identity.mjs']) {
      writeFileSync(path.join(directory, 'server', file), 'export {};');
    }
    writeBuildIntegrity(directory);
    assert.equal(productionBuildIntegrity(directory), true);
    writeFileSync(path.join(directory, 'server', 'plugin-command-identity.mjs'), 'tampered');
    assert.equal(productionBuildIntegrity(directory), false);
    writeBuildIntegrity(directory);
    writeFileSync(path.join(directory, 'client', 'assets', 'required.js'), 'tampered');
    assert.equal(productionBuildIntegrity(directory), false);
    writeBuildIntegrity(directory);
    writeFileSync(path.join(directory, 'client', 'unexpected.js'), 'extra');
    assert.equal(productionBuildIntegrity(directory), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('production build integrity rejects an empty or malformed build', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'platform-build-'));
  try {
    mkdirSync(path.join(directory, 'server'), { recursive: true });
    writeFileSync(path.join(directory, 'BUILD_ID'), 'partial');
    assert.equal(productionBuildIntegrity(directory), false);
    writeFileSync(path.join(directory, 'build-manifest.json'), '{');
    assert.equal(productionBuildIntegrity(directory), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('production build cleanup retains the active and newest fallback builds', () => {
  const webRoot = mkdtempSync(path.join(os.tmpdir(), 'platform-builds-'));
  const names = [
    '.web-production-aaaaaaaaaaaaaaaa',
    '.web-production-bbbbbbbbbbbbbbbb',
    '.web-production-cccccccccccccccc',
  ];
  try {
    for (const [index, name] of names.entries()) {
      const directory = path.join(webRoot, name);
      mkdirSync(directory);
      utimesSync(directory, new Date(index * 1_000), new Date(index * 1_000));
    }
    const removed = pruneProductionWebBuilds(path.join(webRoot, names[0]), webRoot, 2);
    assert.deepEqual(removed.sort(), [names[1]]);
    assert.equal(existsSync(path.join(webRoot, names[0])), true);
    assert.equal(existsSync(path.join(webRoot, names[2])), true);
  } finally {
    rmSync(webRoot, { recursive: true, force: true });
  }
});

test('production compilation uses one short fixed staging directory before immutable promotion', () => {
  const webRoot = path.join('D:', 'platform', 'web');
  const stagingRoot = productionWebStagingDirectory(webRoot);

  assert.equal(stagingRoot, path.join(webRoot, '.web-production-build'));
  assert.equal(path.basename(stagingRoot).length, 21);
});

test('production startup keeps the listener available while migrations run', () => {
  const source = readFileSync(new URL('./platform.mjs', import.meta.url), 'utf8');
  const buildPosition = source.indexOf("if (webMode === 'start') await ensureProductionWebBuild(env, fingerprint);");
  const migrationPosition = source.indexOf('applyDatabaseMigrations(env);');
  const workerPosition = source.indexOf('await waitForNotificationWorker(state, notificationWorker);', migrationPosition);
  const cutoverPosition = source.indexOf('await ensureWebRuntime(state, env, webMode', workerPosition);

  assert.ok(buildPosition >= 0);
  const listenerPosition = source.indexOf('await ensureWebRuntime(state, env, webMode, webIdentity, false);');
  assert.ok(listenerPosition > buildPosition);
  assert.ok(migrationPosition > listenerPosition);
  assert.ok(workerPosition > migrationPosition);
  assert.ok(cutoverPosition > workerPosition);
  assert.match(source.slice(cutoverPosition, cutoverPosition + 100), /webIdentity\);/u);
  assert.doesNotMatch(source, /Database migration deferred/u);
});

test('a timed-out production build terminates its complete process tree', () => {
  const source = readFileSync(new URL('./platform.mjs', import.meta.url), 'utf8');

  assert.match(source, /stopSpawnedProcessTree\(child\.pid\)/u);
  assert.match(source, /taskkill\.exe['"], \['\/PID', String\(pid\), '\/T', '\/F'\]/u);
  assert.match(source, /process\.kill\(-pid, 'SIGKILL'\)/u);
});

test('Node development routes internal API requests to the monolith listener', () => {
  const environment = nodeDevelopmentEnvironment({
    WEB_HOST: '127.0.0.1',
    WEB_PORT: '3000',
    API_INTERNAL_URL: 'http://other-service.invalid',
  });
  assert.equal(Object.hasOwn(environment, 'API_INTERNAL_URL'), false);
  assert.equal(environment.NODE_ENV, 'development');
});

test('launcher explicitly separates development and production Node environments', () => {
  const production = runtimeNodeEnvironment({
    WEB_HOST: '127.0.0.1',
    WEB_PORT: '3000',
    API_INTERNAL_URL: 'http://obsolete-service.invalid',
    NODE_ENV: 'development',
  }, 'start');
  assert.equal(production.NODE_ENV, 'production');
  assert.equal(Object.hasOwn(production, 'API_INTERNAL_URL'), false);
  assert.equal(runtimeNodeEnvironment({ WEB_HOST: '127.0.0.1', WEB_PORT: '3000', NODE_ENV: 'production' }, 'dev').NODE_ENV, 'development');
  assert.equal(databaseMigrationCommand('start'), 'up');
  assert.equal(databaseMigrationCommand('dev'), 'dev-up');
});

test('notification worker launch is one constrained process with a bounded database pool', () => {
  const source = {
    DATABASE_URL: 'postgres://runtime:secret@localhost:5433/platform?pool_max_conns=8',
    NOTIFICATION_WORKER_BATCH_SIZE: '12',
    NOTIFICATION_WORKER_POLL_MS: '750',
  };
  const first = notificationWorkerLaunchConfiguration('dev', source, 'source-fingerprint');
  const second = notificationWorkerLaunchConfiguration('dev', source, 'source-fingerprint');

  assert.equal(first.identity, second.identity);
  assert.ok(!first.identity.includes('secret'));
  assert.match(first.identity, /^notification-worker:dev:/u);
  assert.deepEqual(first.args.map((value) => path.basename(value)), ['notification-delivery-worker.ts']);
  assert.equal(first.env.NODE_ENV, 'development');
  assert.equal(first.env.NODE_OPTIONS, '--max-old-space-size=128');
  assert.equal(first.env.NOTIFICATION_WORKER_IDENTITY, first.identity);
  assert.match(first.env.NOTIFICATION_WORKER_READY_PATH, /notification-worker\.ready\.json$/u);
  assert.match(first.env.NOTIFICATION_WORKER_SHUTDOWN_PATH, /notification-worker\.shutdown$/u);
  assert.equal(first.env.NOTIFICATION_WORKER_HEARTBEAT_MS, '2000');
  assert.equal(first.env.NOTIFICATION_WORKER_HEARTBEAT_STALE_MS, '10000');
  const applicationEnvironment = {};
  applyNotificationWorkerHealthEnvironment(applicationEnvironment, first.env);
  assert.deepEqual(applicationEnvironment, {
    NOTIFICATION_WORKER_READY_PATH: first.env.NOTIFICATION_WORKER_READY_PATH,
    NOTIFICATION_WORKER_IDENTITY: first.identity,
    NOTIFICATION_WORKER_HEARTBEAT_STALE_MS: '10000',
  });
  const databaseURL = new URL(first.env.DATABASE_URL);
  assert.equal(databaseURL.searchParams.get('pool_max_conns'), '2');
  assert.equal(databaseURL.searchParams.get('pool_min_conns'), '0');
  assert.equal(source.DATABASE_URL, 'postgres://runtime:secret@localhost:5433/platform?pool_max_conns=8');

  assert.notEqual(
    first.identity,
    notificationWorkerLaunchConfiguration('start', source, 'source-fingerprint').identity,
  );
  assert.notEqual(
    first.identity,
    notificationWorkerLaunchConfiguration('dev', source, 'changed-source').identity,
  );
  assert.throws(
    () => notificationWorkerLaunchConfiguration('status', source),
    /mode must be start or dev/u,
  );
  assert.throws(
    () => notificationWorkerLaunchConfiguration('dev', {
      ...source,
      NOTIFICATION_WORKER_BATCH_SIZE: '65',
    }),
    /NOTIFICATION_WORKER_BATCH_SIZE/u,
  );
});

test('notification worker cold start may become ready after the former 20 second boundary', async () => {
  let virtualElapsedMs = 0;
  let checks = 0;
  await waitForNotificationWorkerReadiness(
    () => {
      checks += 1;
      return virtualElapsedMs >= 45_000;
    },
    async (name, check, timeoutMs) => {
      assert.equal(name, 'Notification delivery worker');
      assert.equal(timeoutMs, notificationWorkerStartupTimeoutMs);
      assert.equal(timeoutMs, 60_000);
      assert.equal(await check(), false);
      virtualElapsedMs = 45_000;
      assert.equal(await check(), true);
    },
  );
  assert.equal(checks, 2);
});

test('Node development allows constrained cold compilation without weakening production startup', () => {
  assert.equal(nodeDevelopmentStartupTimeoutMs, 180_000);
});

test('development route warming stays bounded for fast startup without flooding the monolith', () => {
  assert.equal(developmentRouteWarmConcurrency, 4);
  assert.ok(developmentRouteWarmConcurrency > 0);
  assert.ok(developmentRouteWarmConcurrency <= 8);
  assert.equal(developmentRouteTimeoutMs, 120_000);
});

test('failed startup cleanup targets only processes created or replaced by that attempt', () => {
  const retained = { pid: 10, identity: 'worker:stable', startedAt: '2026-01-01T00:00:00.000Z' };
  const previous = {
    'notification-worker': retained,
    web: { pid: 20, identity: 'web:old', startedAt: '2026-01-01T00:00:00.000Z' },
  };
  const state = {
    processes: {
      'notification-worker': { ...retained },
      web: { pid: 30, identity: 'web:new', startedAt: '2026-01-02T00:00:00.000Z' },
    },
  };
  assert.deepEqual(changedRuntimeProcessNames(state, previous), ['web']);
  assert.deepEqual(changedRuntimeProcessNames({ processes: previous }, previous), []);
});

test('runtime startup requires one canonical Platform URL and durable authorities', () => {
  const environment = {
    DATABASE_URL: 'postgres://runtime@localhost/platform',
    PLATFORM_URL: 'http://platform.localhost:3000',
    MARKETPLACE_URL: 'https://market.platform.com',
    MARKETPLACE_PORT: '3010',
    ASSET_STORAGE_ROOT: path.resolve('output/test-storage/assets'),
    EXTENSION_STORAGE_ROOT: path.resolve('output/test-storage/extensions'),
    MARKETPLACE_STORAGE_ROOT: path.resolve('output/test-storage/marketplace'),
  };
  assert.doesNotThrow(() => validateRuntimeEnvironment(environment));
  assert.throws(() => validateRuntimeEnvironment({ ...environment, DATABASE_URL: '' }), /DATABASE_URL/u);
  assert.throws(() => validateRuntimeEnvironment({ ...environment, PLATFORM_URL: 'platform.localhost:3000' }), /PLATFORM_URL/u);
  assert.throws(() => validateRuntimeEnvironment({ ...environment, PLATFORM_URL: 'http://platform.localhost:3000/admin' }), /PLATFORM_URL/u);
  assert.throws(() => validateRuntimeEnvironment({ ...environment, MARKETPLACE_URL: 'https://market.platform.com:3010' }), /without a public port/u);
  assert.deepEqual(databaseEndpoint(environment.DATABASE_URL), { host: 'localhost', port: 5432 });
  assert.deepEqual(databaseEndpoint('postgres://runtime@[::1]:5433/platform'), { host: '::1', port: 5433 });
  assert.throws(() => validateRuntimeEnvironment({ ...environment, DATABASE_URL: 'mysql://runtime:secret@localhost/platform' }), /PostgreSQL/u);
  assert.throws(() => validateRuntimeEnvironment({ ...environment, ASSET_STORAGE_ROOT: path.parse(environment.ASSET_STORAGE_ROOT).root }), /filesystem root/u);
  assert.throws(() => validateRuntimeEnvironment({ ...environment, EXTENSION_STORAGE_ROOT: '' }), /EXTENSION_STORAGE_ROOT/u);
  assert.throws(() => validateRuntimeEnvironment({ ...environment, EXTENSION_STORAGE_ROOT: 'relative/extensions' }), /absolute directory/u);
  assert.throws(() => validateRuntimeEnvironment({ ...environment, MARKETPLACE_STORAGE_ROOT: path.parse(environment.MARKETPLACE_STORAGE_ROOT).root }), /filesystem root/u);
  assert.throws(() => validateRuntimeEnvironment({ ...environment, MARKETPLACE_STORAGE_ROOT: environment.ASSET_STORAGE_ROOT }), /separate directories/u);
  assert.throws(() => validateRuntimeEnvironment({ ...environment, EXTENSION_STORAGE_ROOT: path.join(environment.MARKETPLACE_STORAGE_ROOT, 'installed') }), /without nesting/u);
});

test('runtime tenancy mode defaults to single-site and rejects invalid values', () => {
  assert.equal(validateMultisiteMode(), false);
  assert.equal(validateMultisiteMode('false'), false);
  assert.throws(() => validateMultisiteMode('sometimes'), /MULTISITE/u);
});

test('Node readiness requires the Platform API health contract', async () => {
  let response = { status: 200, body: { status: 'ok', service: 'platform-api' } };
  const server = createServer((_request, result) => {
    result.writeHead(response.status, { 'Content-Type': 'application/json' });
    result.end(JSON.stringify(response.body));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const url = `http://127.0.0.1:${address.port}/health`;
    assert.equal(await apiHealthReady(url), true);

    response = { status: 404, body: { status: 'ok', service: 'platform-api' } };
    assert.equal(await apiHealthReady(url), false);

    response = { status: 200, body: { status: 'ok', service: 'another-service' } };
    assert.equal(await apiHealthReady(url), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('monolith readiness requires both dependency readiness and a routable Site API', async () => {
  let readyStatus = 200;
  let infoStatus = 200;
  let routeStatus = 200;
  let infoBody = { network_id: '3', site_id: '31', url: 'https://platform.example' };
  const server = createServer((request, result) => {
    if (request.url === '/ready') {
      result.writeHead(readyStatus, { 'Content-Type': 'application/json' });
      result.end(JSON.stringify({ status: readyStatus === 200 ? 'ready' : 'not_ready' }));
      return;
    }
    if (request.url === '/login') {
      result.writeHead(routeStatus);
      result.end('login');
      return;
    }
    result.writeHead(infoStatus, { 'Content-Type': 'application/json' });
    result.end(JSON.stringify(infoBody));
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const applicationURL = `http://127.0.0.1:${address.port}`;
    assert.equal(await siteApiReady(`${applicationURL}/api/v1/info`), true);
    assert.equal(await monolithReady(applicationURL), true);

    routeStatus = 503;
    assert.equal(await monolithReady(applicationURL), false);

    routeStatus = 200;
    infoStatus = 404;
    assert.equal(await monolithReady(applicationURL), false);

    infoStatus = 200;
    infoBody = { status: 'ready' };
    assert.equal(await siteApiReady(`${applicationURL}/api/v1/info`), false);

    readyStatus = 503;
    infoBody = { network_id: '3', site_id: '31', url: 'https://platform.example' };
    assert.equal(await monolithReady(applicationURL), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('runtime log rotation retains two bounded generations', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'platform-log-'));
  const logPath = path.join(directory, 'api.log');
  try {
    writeFileSync(logPath, 'current-data');
    writeFileSync(`${logPath}.1`, 'previous-data');
    writeFileSync(`${logPath}.2`, 'expired-data');

    assert.equal(rotateLog(logPath, 8, 2), true);
    assert.equal(readFileSync(`${logPath}.1`, 'utf8'), 'ent-data');
    assert.equal(readFileSync(`${logPath}.2`, 'utf8'), 'ous-data');
    assert.equal(rotateLog(logPath, 1024, 2), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('canonical readiness preserves Host and scheme on loopback transport and bounds malformed responses', async () => {
  const seen = [];
  let oversized = false;
  const server = createServer((request, response) => {
    seen.push([request.url, request.headers.host, request.headers['x-forwarded-proto']]);
    response.writeHead(200);
    response.end(oversized ? 'x'.repeat(65537) : request.url === '/api/v1/info'
      ? JSON.stringify({ network_id: '1', site_id: '2', url: 'https://central.example.com' }) : 'ready');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    assert.equal(await monolithReady(base, 1000, 'https://central.example.com'), true);
    assert.deepEqual(seen, ['/ready', '/api/v1/info', '/login'].map((path) => [path, 'central.example.com', 'https']));
    oversized = true;
    assert.equal(await siteApiReady(`${base}/api/v1/info`, 1000, 'https://central.example.com'), false);
  } finally { await new Promise((resolve) => server.close(resolve)); }
});

test('runtime log rotation rejects unbounded configuration', () => {
  assert.throws(() => rotateLog('unused.log', 0, 2), /maxBytes/u);
  assert.throws(() => rotateLog('unused.log', 1024, 0), /retainedGenerations/u);
});

test('development route preparation derives static pages from canonical page modules', () => {
  const routes = discoverStaticPageRoutes();
  assert.ok(routes.includes('/'));
  assert.ok(routes.includes('/admin/platform/database'));
  assert.ok(!routes.some((route) => route.includes('[')));
});
