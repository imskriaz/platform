import assert from 'node:assert/strict';
import test from 'node:test';

import { parseCommand, parseEnv } from './platform.mjs';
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
  for (const command of ['start', 'status', 'stop', 'logs', 'doctor']) {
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
  assert.equal(profile.webBundler, 'webpack');
  assert.equal(profile.webMemoryMB, 640);
});

test('Next launch uses the shared constrained resource profile', () => {
  const launch = nextLaunchConfiguration('dev', {
    PLATFORM_RESOURCE_PROFILE: 'constrained', WEB_HOST: '127.0.0.1', WEB_PORT: '3000',
  });
  assert.ok(launch.args.includes('--webpack'));
  assert.equal(launch.env.NODE_OPTIONS, '--max-old-space-size=640');
});
