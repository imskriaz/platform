import assert from 'node:assert/strict';
import test from 'node:test';
import { applicationReady, configuredPlatformURL, InvalidPlatformConfigurationError } from './readiness.ts';

test('requires one canonical root Platform URL', () => {
  assert.equal(configuredPlatformURL('http://platform.localhost:3000'), 'http://platform.localhost:3000');
  assert.throws(() => configuredPlatformURL(''), InvalidPlatformConfigurationError);
  assert.throws(() => configuredPlatformURL('platform.localhost:3000'), InvalidPlatformConfigurationError);
  assert.throws(() => configuredPlatformURL('http://platform.localhost:3000/platform'), InvalidPlatformConfigurationError);
});

test('readiness follows the configured URL without requiring a database Site row', async () => {
  const ready = await applicationReady({
    query: async (sql: string, values: string[][]) => {
      assert.match(sql, /FROM platform_applied_migration/u);
      assert.ok(values[0].includes('1'));
      return { rows: [{ ready: true }] } as never;
    },
  } as never, 'http://platform.localhost:3000', () => true);
  assert.equal(ready, true);
  assert.equal(await applicationReady(
    { query: async () => ({ rows: [{ ready: true }] }) } as never,
    'http://platform.localhost:3000',
    () => true,
  ), true);
});

test('readiness fails before querying PostgreSQL when the managed worker heartbeat is stale', async () => {
  let queried = false;
  const ready = await applicationReady({
    query: async () => {
      queried = true;
      return { rows: [{ ready: 1 }] } as never;
    },
  } as never, 'http://platform.localhost:3000', () => false);

  assert.equal(ready, false);
  assert.equal(queried, false);
});

test('readiness fails closed when a migration is missing or the inventory differs', async () => {
  const failures: Array<[string, unknown?]> = [];
  const ready = await applicationReady(
    { query: async () => ({ rows: [{ ready: false }] }) } as never,
    'http://missing.localhost:3000',
    () => true,
    (area, error) => { failures.push([area, error]); },
  );
  assert.equal(ready, false);
  assert.deepEqual(failures, [['schema', undefined]]);
});

test('readiness fails closed when migration history cannot be read', async () => {
  const failures: string[] = [];
  assert.equal(await applicationReady({ query: async () => { throw new Error('database offline'); } } as never,
    'http://platform.localhost:3000', () => true, (area) => { failures.push(area); }), false);
  assert.deepEqual(failures, ['database']);
});
