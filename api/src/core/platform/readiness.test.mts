import assert from 'node:assert/strict';
import test from 'node:test';
import { applicationReady, configuredPlatformURL, InvalidPlatformConfigurationError } from './readiness.ts';

test('requires one canonical root Platform URL', () => {
  assert.equal(configuredPlatformURL('http://alumnicommons.localhost:3000'), 'http://alumnicommons.localhost:3000');
  assert.throws(() => configuredPlatformURL(''), InvalidPlatformConfigurationError);
  assert.throws(() => configuredPlatformURL('alumnicommons.localhost:3000'), InvalidPlatformConfigurationError);
  assert.throws(() => configuredPlatformURL('http://alumnicommons.localhost:3000/platform'), InvalidPlatformConfigurationError);
});

test('readiness requires the configured URL to resolve to an active root Site', async () => {
  const ready = await applicationReady({
    query: async (sql: string, values: readonly unknown[]) => {
      assert.deepEqual(values, ['http://alumnicommons.localhost:3000']);
      assert.match(sql, /path_prefix='\/' AND is_primary/u);
      assert.doesNotMatch(sql, /site_surface/u);
      return { rows: [{ valid: true }] } as never;
    },
  } as never, 'http://alumnicommons.localhost:3000', () => true);
  assert.equal(ready, true);
  assert.equal(await applicationReady(
    { query: async () => ({ rows: [{ valid: false }] }) } as never,
    'http://alumnicommons.localhost:3000',
    () => true,
  ), false);
});

test('readiness fails before querying PostgreSQL when the managed worker heartbeat is stale', async () => {
  let queried = false;
  const ready = await applicationReady({
    query: async () => {
      queried = true;
      return { rows: [{ valid: true }] } as never;
    },
  } as never, 'http://alumnicommons.localhost:3000', () => false);

  assert.equal(ready, false);
  assert.equal(queried, false);
});

test('readiness reports an unresolved Platform Site without an undefined diagnostic argument', async () => {
  const failures: Array<[string, unknown?]> = [];
  const ready = await applicationReady(
    { query: async () => ({ rows: [{ valid: false }] }) } as never,
    'http://missing.localhost:3000',
    () => true,
    (area, error) => { failures.push([area, error]); },
  );
  assert.equal(ready, false);
  assert.deepEqual(failures, [['platform_site', undefined]]);
});
