import assert from 'node:assert/strict';
import test from 'node:test';
import { TenantResolver } from './resolver.ts';

test('resolves a local alias while preserving the canonical Site URL', async () => {
  let statement = '';
  let parameters: unknown[] = [];
  const resolver = new TenantResolver({
    query: async (sql: string, values: unknown[]) => {
      statement = sql;
      parameters = values;
      return {
      rows: [{
        url: 'https://myn.atebd.com',
        address_type: 'primary', canonical_url: 'https://myn.atebd.com',
        origin: 'http://my.ateb.localhost:3000',
        path_prefix: '/',
        network_id: '2',
        site_id: '21',
        network_name: 'ATEB',
        site_name: 'ATEB Member Area',
        status: 'private',
        icon_url: null,
      }],
      };
    },
  } as never, { MULTISITE: 'true' });

  const tenant = await resolver.resolve('http://my.ateb.localhost:3000', '/admin');

  assert.equal(tenant.url, 'https://myn.atebd.com');
  assert.equal(tenant.origin, 'http://my.ateb.localhost:3000');
  assert.equal(tenant.site_id, '21');
  assert.equal(tenant.status, 'private');
  assert.equal(tenant.theme_key, 'twentytwentyfive');
  assert.deepEqual(parameters, ['http://my.ateb.localhost:3000', '/admin']);
  assert.match(statement, /\$2::TEXT LIKE path_prefix \|\| '\/%'/u);
  assert.match(statement, /LIMIT 1/u);
  assert.doesNotMatch(statement, /LIMIT 16/u);
  assert.doesNotMatch(statement, /site_surface/u);
});

test('asks PostgreSQL for only the longest route matching each requested path', async () => {
  const requestedPaths: string[] = [];
  const resolver = new TenantResolver({
    query: async (_sql: string, values: unknown[]) => {
      requestedPaths.push(String(values[1]));
      const path = String(values[1]);
      const pathPrefix = path.startsWith('/site-17') ? '/site-17' : '/';
      return { rows: [{
        url: `https://example.com${pathPrefix === '/' ? '' : pathPrefix}`,
        address_type: 'primary', canonical_url: `https://example.com${pathPrefix === '/' ? '' : pathPrefix}`,
        origin: 'https://example.com',
        path_prefix: pathPrefix,
        network_id: '2',
        site_id: pathPrefix === '/' ? '20' : '37',
        network_name: 'Network',
        site_name: pathPrefix === '/' ? 'Root' : 'Site 17',
        status: 'public',
        theme_key: null,
        icon_url: null,
      }] };
    },
  } as never, { MULTISITE: 'true' });

  assert.equal((await resolver.resolve('https://example.com', '/site-17/admin')).site_id, '37');
  assert.equal((await resolver.resolve('https://example.com', '/')).site_id, '20');
  assert.deepEqual(requestedPaths, ['/site-17/admin', '/']);
});

test('rechecks mutable Site access state on every sequential request', async () => {
  let queryCount = 0;
  const resolver = new TenantResolver({
    query: async () => {
      queryCount += 1;
      return { rows: [{
        url: 'https://example.com',
        address_type: 'primary', canonical_url: 'https://example.com',
        origin: 'https://example.com',
        path_prefix: '/',
        network_id: '2',
        site_id: '20',
        network_name: 'Network',
        site_name: 'Root',
        status: queryCount === 1 ? 'public' : 'private',
        theme_key: null,
        icon_url: null,
      }] };
    },
  } as never, { MULTISITE: 'true' });

  assert.equal((await resolver.resolve('https://example.com', '/')).status, 'public');
  assert.equal((await resolver.resolve('https://example.com', '/')).status, 'private');
  assert.equal(queryCount, 2);
});

test('a routing mode change does not reuse an in-flight lookup from the previous mode', async () => {
  const environment = { MULTISITE: 'true' };
  const releases: (() => void)[] = [];
  const inputs: unknown[][] = [];
  const resolver = new TenantResolver({ query: async (_sql: string, values: unknown[]) => {
    inputs.push(values);
    await new Promise<void>((resolve) => { releases.push(resolve); });
    return { rows: [{ url: 'https://example.com', canonical_url: 'https://example.com', address_type: 'primary',
      origin: 'https://example.com', path_prefix: '/', network_id: '2', site_id: '20', network_name: 'Network',
      site_name: 'Root', status: 'public', theme_key: null, icon_url: null }] };
  } } as never, environment);
  const before = resolver.resolve('https://example.com', '/');
  environment.MULTISITE = 'false';
  const after = resolver.resolve('https://example.com', '/');
  assert.equal(inputs.length, 2);
  assert.deepEqual(inputs, [['https://example.com', '/'], []]);
  releases.forEach((release) => release());
  await Promise.all([before, after]);
});

test('independent central administration URL resolves a database Site without adding a tenant alias', async () => {
  const queries: unknown[][] = [];
  const resolver = new TenantResolver({ query: async (sql: string, values: unknown[]) => {
    queries.push(values);
    if (values.length) return { rows: [] };
    assert.match(sql, /address_type = 'primary'/u);
    return { rows: [{ url: 'https://tenant.example.com/community', canonical_url: 'https://tenant.example.com/community',
      address_type: 'primary', origin: 'https://tenant.example.com', path_prefix: '/community', network_id: '2', site_id: '20',
      network_name: 'Network', site_name: 'Root', status: 'private', theme_key: null, icon_url: null }] };
  } } as never, { MULTISITE: 'true', PLATFORM_URL: 'https://platform.example.com' });
  const central = await resolver.resolve('https://platform.example.com', '/login');
  assert.equal(central.site_id, '20');
  assert.equal(central.url, 'https://tenant.example.com/community');
  assert.equal(central.origin, 'https://platform.example.com');
  assert.equal(central.path_prefix, '/');
  await assert.rejects(resolver.resolve('https://unknown.example.com', '/login'), /No active Site/u);
  assert.deepEqual(queries, [[], ['https://unknown.example.com', '/login']]);
});
