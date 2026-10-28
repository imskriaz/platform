import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { loadEnvironment } from '../../tools/load-env.mjs';
import { TenantResolver } from '../src/core/tenancy/resolver.ts';
import { MAX_SMOKE_ROUTES, createSmokeCases, loadSmokeCases, assertSiteInformation, smokeConfiguration } from './smoke-runtime.mjs';

const primary = { origin: 'https://tenant.test', path_prefix: '/community', url: 'https://tenant.test/community',
  canonical_url: 'https://tenant.test/community', address_type: 'primary', network_id: '2', site_id: '20',
  network_name: 'Network', site_name: 'First active Site', status: 'private', theme_key: 'test', icon_url: null };
const publicSite = { ...primary, origin: 'https://public.test', path_prefix: '/', url: 'https://public.test',
  canonical_url: 'https://public.test', site_id: '30', site_name: 'Public Site', status: 'public' };
const alias = { ...publicSite, origin: 'https://alias.test:4200', url: 'https://alias.test:4200', address_type: 'alias' };
const redirect = { ...publicSite, origin: 'https://old.test', url: 'https://old.test', address_type: 'redirect' };
const rows = [publicSite, alias, redirect, primary];

function resolver(environment) {
  return new TenantResolver({ query: async (_sql, values) => {
    const multisite = values.length === 2;
    const matching = multisite ? rows.filter((row) => row.origin === values[0]
      && (row.path_prefix === '/' || values[1] === row.path_prefix || values[1].startsWith(row.path_prefix + '/')))
      : rows.filter((row) => row.address_type === 'primary');
    matching.sort((left, right) => multisite && left.path_prefix.length !== right.path_prefix.length
      ? right.path_prefix.length - left.path_prefix.length
      : !multisite && values.length && (left.canonical_url === values[0]) !== (right.canonical_url === values[0])
        ? Number(right.canonical_url === values[0]) - Number(left.canonical_url === values[0])
        : Number(BigInt(left.site_id) - BigInt(right.site_id)));
    return { rows: matching.slice(0, 1) };
  } }, environment);
}

test('multisite smoke derives central, path-prefixed, alias and redirect expectations from database identity', async () => {
  const environment = { MULTISITE: 'true', PLATFORM_URL: 'https://central.test', WEB_PORT: '4200' };
  const cases = await createSmokeCases(rows, environment, resolver(environment));
  const central = cases.filter((site) => site.kind === 'central');
  assert.deepEqual(central.map((site) => site.sitePath), ['/', '/login']);
  assert.ok(central.every((site) => site.expected.site_id === '20' && site.expected.route_url === 'https://central.test'));
  const scoped = cases.find((site) => site.origin === primary.origin && site.sitePath.endsWith('__runtime_smoke__'));
  assert.equal(scoped.expected.url, primary.canonical_url);
  assert.equal(scoped.expected.route_url, primary.url);
  assert.equal(scoped.expected.status, 'private');
  assert.equal(cases.find((site) => site.origin === alias.origin).expected.address_type, 'alias');
  assert.equal(cases.find((site) => site.origin === redirect.origin).expected.address_type, 'redirect');
  assert.equal(cases.find((site) => site.kind === 'listener').expected, null);
  assert.equal(cases.length, new Set(cases.map((site) => site.origin + site.sitePath)).size);
});

test('single-site smoke uses the first primary identity for every configured and stored authority', async () => {
  const environment = { MULTISITE: 'false', PLATFORM_URL: 'http://central.test:4200', WEB_PORT: '4200' };
  const cases = await createSmokeCases(rows, environment, resolver(environment));
  assert.ok(cases.every((site) => site.expected.site_id === '20' && site.expected.address_type === 'primary'));
  assert.ok(cases.every((site) => site.expected.url === primary.canonical_url && site.expected.route_url === site.origin));
  assert.equal(cases.find((site) => site.kind === 'listener').expected.site_name, primary.site_name);
});

test('smoke resolves a registered Platform primary before the first unrelated Site', async () => {
  for (const multisite of ['true', 'false']) {
    const environment = { MULTISITE: multisite, PLATFORM_URL: publicSite.canonical_url, WEB_PORT: '4200' };
    const cases = await createSmokeCases(rows, environment, resolver(environment));
    const central = cases.filter((site) => site.origin === publicSite.origin);
    assert.ok(central.length > 0);
    assert.ok(central.every((site) => site.expected.site_id === publicSite.site_id));
    if (multisite === 'false') assert.ok(cases.every((site) => site.expected.site_id === publicSite.site_id));
  }
});

test('smoke rejects missing or excessive inventories and changed canonical identity instead of accepting only status', async () => {
  const neverResolve = { resolve() { throw new Error('Unexpected lookup.'); } };
  await assert.rejects(createSmokeCases([], {}, neverResolve), /active database Site/u);
  await assert.rejects(createSmokeCases(Array(MAX_SMOKE_ROUTES + 1).fill(primary), {}, neverResolve), /bounded limit/u);
  const expected = { network_id: '2', site_id: '20', site_name: primary.site_name, url: primary.canonical_url,
    scope: 'site', status: 'private', address_type: 'primary', route_url: primary.url };
  assertSiteInformation({ ...expected }, expected);
  for (const key of ['network_id', 'site_id', 'site_name', 'url', 'scope', 'status', 'address_type', 'route_url']) {
    assert.throws(() => assertSiteInformation({ ...expected, [key]: 'wrong' }, expected), new RegExp(key));
  }
});

test('native environment loading keeps exported routing values and configured listener bounds', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'runtime-smoke-env-'));
  try {
    await writeFile(path.join(directory, '.env'), 'export MULTISITE="true"\nPLATFORM_URL="https://file.test"\nWEB_PORT=4200\n');
    const environment = loadEnvironment({ cwd: directory, environment: { PLATFORM_URL: 'https://exported.test' } });
    assert.equal(environment.PLATFORM_URL, 'https://exported.test');
    assert.equal(environment.MULTISITE, 'true');
    assert.equal(smokeConfiguration(environment).listener.origin, 'http://127.0.0.1:4200');
    assert.equal(smokeConfiguration({ WEB_HOST: '::', WEB_PORT: '4201' }).listener.origin, 'http://[::1]:4201');
    for (const invalid of [{ WEB_PORT: '0' }, { SMOKE_LISTENER_URL: 'http://name:password@example.test' },
      { SMOKE_LISTENER_URL: 'file:///tmp' }, { SMOKE_LISTENER_URL: 'http://example.test/path' }, { SMOKE_P95_BUDGET_MS: 'Infinity' }]) {
      assert.throws(() => smokeConfiguration(invalid));
    }
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('smoke database discovery closes its bounded private pool on successful, missing, stale and failed lookup paths', async () => {
  for (const outcome of ['success', 'missing', 'discovery-error', 'resolver-error', 'idle-error']) {
    let closed = 0; let queries = 0; let configuration;
    const pool = new EventEmitter();
    pool.end = async () => { closed++; };
    pool.query = async () => {
      queries++;
      if (outcome === 'discovery-error' || outcome === 'resolver-error' && queries > 1) throw new Error('Database unavailable.');
      if (outcome === 'idle-error') pool.emit('error', new Error('Idle connection failed.'));
      return { rows: outcome === 'missing' ? [] : [publicSite] };
    };
    const pending = loadSmokeCases({ DATABASE_URL: 'postgres://runtime:secret@localhost/test', MULTISITE: 'false' }, (options) => {
      configuration = options;
      return pool;
    });
    if (outcome === 'success') assert.ok((await pending).every((site) => site.expected.site_id === publicSite.site_id));
    else await assert.rejects(pending);
    assert.equal(closed, 1);
    assert.equal(pool.listenerCount('error'), 0);
    assert.equal(configuration.max, 1);
    assert.equal(configuration.min, 0);
    assert.equal(configuration.query_timeout, 15_000);
    assert.equal(configuration.connectionTimeoutMillis, 5000);
  }
});

test('smoke cleanup retains the original discovery failure when ending the pool also fails', async () => {
  const pool = new EventEmitter();
  const failure = new Error('Lookup failed.');
  const cleanupFailure = new Error('Cleanup failed.');
  pool.query = async () => { throw failure; };
  pool.end = async () => { throw cleanupFailure; };
  await assert.rejects(loadSmokeCases({ DATABASE_URL: 'postgres://runtime:secret@localhost/test' }, () => pool),
    (error) => error instanceof AggregateError && error.errors[0] === failure && error.errors[1] === cleanupFailure && error.cause === cleanupFailure);
  assert.equal(pool.listenerCount('error'), 0);
});
