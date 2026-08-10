import assert from 'node:assert/strict';
import test from 'node:test';

import { apiLaunchEnvironment, discoverStaticPageRoutes, parseCommand, parseEnv } from './platform.mjs';
import { resolveResourceProfile } from './resource-profile.mjs';
import { nextLaunchConfiguration } from '../apps/web/scripts/run-next.mjs';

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
  assert.equal(launch.env.NEXT_DIST_DIR, '.next-dev');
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

test('API launch applies the constrained scheduler and heap targets', () => {
  const profile = resolveResourceProfile('constrained', { totalMemoryBytes: 2 * 1024 ** 3, logicalCPUs: 4 });
  const launch = apiLaunchEnvironment({ API_PORT: '8080' }, profile);
  assert.equal(launch.GOMEMLIMIT, '128MiB');
  assert.equal(launch.GOMAXPROCS, '2');
  assert.equal(launch.API_PORT, '8080');
});

test('development route preparation derives static pages from the App Router', () => {
  const routes = discoverStaticPageRoutes();
  assert.ok(routes.includes('/'));
  assert.ok(routes.includes('/admin/database'));
  assert.ok(!routes.some((route) => route.includes('[')));
});
