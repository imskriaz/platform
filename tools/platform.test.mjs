import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  apiHealthReady,
  databaseEndpoint,
  discoverStaticPageRoutes,
  nodeDevelopmentEnvironment,
  parseCommand,
  parseEnv,
  productionBuildIntegrity,
  rotateLog,
  runtimeNodeEnvironment,
  validateRuntimeEnvironment,
} from './platform.mjs';
import { resolveResourceProfile } from './resource-profile.mjs';
import { nextLaunchConfiguration } from '../web/scripts/run-next.mjs';

test('parseEnv reads values without exposing comments or quotes', () => {
  assert.deepEqual(parseEnv('# ignored\nWEB_PORT=3000\nNAME="Alumni Commons"\nEMPTY=\n'), {
    WEB_PORT: '3000',
    NAME: 'Alumni Commons',
    EMPTY: '',
  });
});

test('parseCommand defaults to start and accepts the public commands', () => {
  assert.equal(parseCommand([]), 'start');
  for (const command of ['start', 'dev', 'status', 'stop', 'logs', 'doctor']) {
    assert.equal(parseCommand([command]), command);
  }
});

test('parseCommand rejects unknown commands', () => {
  assert.throws(() => parseCommand(['launch']), /Unknown command/u);
});

test('resource profile protects small development machines', () => {
  const profile = resolveResourceProfile('auto', { totalMemoryBytes: 8 * 1024 ** 3, logicalCPUs: 4 });
  assert.equal(profile.name, 'constrained');
  assert.equal(profile.webBundler, 'turbopack');
  assert.equal(profile.webDevelopmentMemoryMB, 768);
  assert.equal(profile.webRuntimeMemoryMB, 384);
});

test('Next development uses Turbopack with the constrained development ceiling', () => {
  const launch = nextLaunchConfiguration('dev', {
    PLATFORM_RESOURCE_PROFILE: 'constrained', WEB_HOST: '127.0.0.1', WEB_PORT: '3000',
  });
  assert.ok(launch.args.includes('--turbopack'));
  assert.equal(launch.env.NODE_OPTIONS, '--max-old-space-size=768');
  assert.equal(launch.env.NEXT_DIST_DIR, '.next-node-dev');
});

test('one ephemeral development authentication secret is shared by every Next runtime', () => {
  const launch = nextLaunchConfiguration('dev', {
    AUTH_OTP_DEV_ECHO: 'true', PLATFORM_RESOURCE_PROFILE: 'constrained',
  });
  assert.match(launch.env.AUTH_OTP_PEPPER, /^[A-Za-z0-9_-]{43}$/u);

  const configured = nextLaunchConfiguration('start', {
    AUTH_OTP_DEV_ECHO: 'true', AUTH_OTP_PEPPER: 'configured-secret',
    PLATFORM_RESOURCE_PROFILE: 'constrained',
  });
  assert.equal(configured.env.AUTH_OTP_PEPPER, 'configured-secret');
});

test('Next production launch never enables a development bundler', () => {
  const launch = nextLaunchConfiguration('start', {
    PLATFORM_RESOURCE_PROFILE: 'constrained', WEB_HOST: '127.0.0.1', WEB_PORT: '3000',
  });
  assert.ok(launch.args.includes('start'));
  assert.ok(!launch.args.includes('--turbopack'));
  assert.ok(!launch.args.includes('--webpack'));
  assert.equal(launch.env.NODE_OPTIONS, '--max-old-space-size=384');
  assert.equal(launch.env.NEXT_DIST_DIR, '.next');
});

test('production build integrity rejects manifests that reference missing chunks', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'alumnicommons-build-'));
  try {
    mkdirSync(path.join(directory, 'server'), { recursive: true });
    writeFileSync(path.join(directory, 'BUILD_ID'), 'test-build');
    writeFileSync(path.join(directory, 'server', 'manifest.js'), '"static/chunks/required.js"');
    assert.equal(productionBuildIntegrity(directory), false);
    mkdirSync(path.join(directory, 'static', 'chunks'), { recursive: true });
    writeFileSync(path.join(directory, 'static', 'chunks', 'required.js'), 'export {};');
    assert.equal(productionBuildIntegrity(directory), true);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('Node development routes internal API requests to the monolith listener', () => {
  const environment = nodeDevelopmentEnvironment({
    WEB_HOST: '127.0.0.1',
    WEB_PORT: '3000',
    API_INTERNAL_URL: 'http://other-service.invalid',
  });
  assert.equal(environment.API_INTERNAL_URL, 'http://127.0.0.1:3000');
  assert.equal(environment.NODE_ENV, 'development');
});

test('launcher explicitly separates development and production Node environments', () => {
  assert.equal(runtimeNodeEnvironment({ NODE_ENV: 'development' }, 'start').NODE_ENV, 'production');
  assert.equal(runtimeNodeEnvironment({ NODE_ENV: 'production' }, 'dev').NODE_ENV, 'development');
});

test('runtime startup requires one canonical Platform URL and durable authorities', () => {
  const environment = {
    DATABASE_URL: 'postgres://runtime@localhost/platform',
    MIGRATION_DATABASE_URL: 'postgres://migrator@localhost/platform',
    PLATFORM_URL: 'http://alumnicommons.localhost:3000',
    ASSET_STORAGE_ROOT: 'D:/data/assets',
  };
  assert.doesNotThrow(() => validateRuntimeEnvironment(environment));
  assert.throws(() => validateRuntimeEnvironment({ ...environment, DATABASE_URL: '' }), /DATABASE_URL/u);
  assert.throws(() => validateRuntimeEnvironment({ ...environment, PLATFORM_URL: 'alumnicommons.localhost:3000' }), /PLATFORM_URL/u);
  assert.throws(() => validateRuntimeEnvironment({ ...environment, PLATFORM_URL: 'http://alumnicommons.localhost:3000/admin' }), /PLATFORM_URL/u);
  assert.deepEqual(databaseEndpoint(environment.DATABASE_URL), { host: 'localhost', port: 5432 });
  assert.deepEqual(databaseEndpoint('postgres://runtime@[::1]:5433/platform'), { host: '::1', port: 5433 });
  assert.throws(() => validateRuntimeEnvironment({ ...environment, DATABASE_URL: 'mysql://runtime:secret@localhost/platform' }), /PostgreSQL/u);
  assert.throws(() => validateRuntimeEnvironment({ ...environment, ASSET_STORAGE_ROOT: 'C:\\' }), /filesystem root/u);
});

test('Node readiness requires the AlumniCommons API health contract', async () => {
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

test('runtime log rotation retains two bounded generations', () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'alumnicommons-log-'));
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

test('runtime log rotation rejects unbounded configuration', () => {
  assert.throws(() => rotateLog('unused.log', 0, 2), /maxBytes/u);
  assert.throws(() => rotateLog('unused.log', 1024, 0), /retainedGenerations/u);
});

test('development route preparation derives static pages from the App Router', () => {
  const routes = discoverStaticPageRoutes();
  assert.ok(routes.includes('/'));
  assert.ok(routes.includes('/admin/platform/database'));
  assert.ok(!routes.some((route) => route.includes('[')));
});
