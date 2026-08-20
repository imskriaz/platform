import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  apiHealthReady,
  apiLaunchEnvironment,
  apiProcessIdentity,
  discoverStaticPageRoutes,
  nodeDevelopmentEnvironment,
  parseCommand,
  parseEnv,
  rotateLog,
} from './platform.mjs';
import { resolveResourceProfile } from './resource-profile.mjs';
import { nextLaunchConfiguration } from '../web/scripts/run-next.mjs';

test('parseEnv reads values without exposing comments or quotes', () => {
  assert.deepEqual(parseEnv('# ignored\nAPI_PORT=8080\nNAME="Alumni Commons"\nEMPTY=\n'), {
    API_PORT: '8080',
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
  assert.equal(profile.goBuildParallelism, 1);
  assert.equal(profile.webBundler, 'turbopack');
  assert.equal(profile.apiMemoryMB, 128);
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

test('Node development routes internal API requests to the monolith listener', () => {
  const environment = nodeDevelopmentEnvironment({
    WEB_HOST: '127.0.0.1',
    WEB_PORT: '3000',
    API_INTERNAL_URL: 'http://localhost:8080',
  });
  assert.equal(environment.API_INTERNAL_URL, 'http://127.0.0.1:3000');
});

test('API launch applies the constrained scheduler and heap targets', () => {
  const profile = resolveResourceProfile('constrained', { totalMemoryBytes: 2 * 1024 ** 3, logicalCPUs: 4 });
  const launch = apiLaunchEnvironment({ API_PORT: '8080' }, profile);
  assert.equal(launch.GOMEMLIMIT, '128MiB');
  assert.equal(launch.GOMAXPROCS, '2');
  assert.equal(launch.API_PORT, '8080');
});

test('API process identity changes with the Platform URL authority', () => {
  const profile = resolveResourceProfile('constrained', { totalMemoryBytes: 2 * 1024 ** 3, logicalCPUs: 4 });
  const environment = {
    API_HOST: '127.0.0.1',
    API_PORT: '8080',
    DATABASE_URL: 'postgres://example',
    VALKEY_URL: 'valkey://127.0.0.1:6379/0',
    PLATFORM_URL: 'https://one.example.test',
  };
  const first = apiProcessIdentity(environment, profile, 'build');
  const second = apiProcessIdentity({ ...environment, PLATFORM_URL: 'https://two.example.test' }, profile, 'build');
  assert.notEqual(first, second);
});

test('proxy readiness requires the AlumniCommons API health contract', async () => {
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
