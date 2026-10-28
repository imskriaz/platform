import assert from 'node:assert/strict';
import test from 'node:test';
import { TenantRegistryUnavailableError, TenantResolver, UnknownSiteError } from './resolver.ts';

test('resolves a local alias while preserving the canonical Site URL', async () => {
  let statement = '';
  let parameters: unknown[] = [];
  const resolver = new TenantResolver({
    query: async (sql: string, values: unknown[]) => {
      statement = sql;
      parameters = values;
      return {
      rows: [{
        url: 'http://my.ateb.localhost:3000',
        address_type: 'alias', canonical_url: 'https://myn.atebd.com',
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
  assert.match(statement, /LEFT\(\$2::TEXT, LENGTH\(path_prefix\) \+ 1\) = path_prefix \|\| '\/'/u);
  assert.doesNotMatch(statement, /LIKE path_prefix/u);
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
    if (values.length === 2) return { rows: [] };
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
  assert.deepEqual(queries, [['https://platform.example.com'], ['https://unknown.example.com', '/login']]);
});

function routeRow(overrides: Record<string, unknown> = {}) {
  return { url: 'https://example.com', canonical_url: 'https://example.com', address_type: 'primary',
    origin: 'https://example.com', path_prefix: '/', network_id: '2', site_id: '20', network_name: 'Network',
    site_name: 'Root', status: 'public', theme_key: null, icon_url: null, ...overrides };
}

test('central resolution prefers the registered Platform primary before the stable Site order', async () => {
  const resolver = new TenantResolver({ query: async (sql: string, values: unknown[]) => {
    assert.match(sql, /address_type = 'primary'/u);
    assert.match(sql, /ORDER BY CASE WHEN canonical_url = \$1::TEXT THEN 0 ELSE 1 END, site_id::BIGINT/u);
    assert.deepEqual(values, ['https://platform.example.com']);
    return { rows: [routeRow({ url: values[0], canonical_url: values[0], origin: values[0], site_id: '31' })] };
  } } as never, { MULTISITE: 'true', PLATFORM_URL: 'https://platform.example.com' });
  assert.equal((await resolver.resolve('https://platform.example.com', '/admin/platform')).site_id, '31');
});

test('uses the saved Platform Site identity when the identity view is available', async () => {
  const calls: string[] = [];
  const resolver = new TenantResolver({ query: async (sql: string, values: unknown[]) => {
    calls.push(sql);
    if (sql.includes('platform_site_configuration')) return { rows: [{ site_id: '31', network_id: '3', url: 'https://saved.example', revision: 'r1' }] };
    assert.deepEqual(values, ['https://saved.example']);
    return { rows: [{ ...routeRow({ site_id: '31', network_id: '3', url: 'https://saved.example', canonical_url: 'https://saved.example', origin: 'https://saved.example' }) }] };
  } } as never, { DATABASE_URL: 'postgres://runtime', MULTISITE: 'true', PLATFORM_URL: 'https://bootstrap.example' });
  const tenant = await resolver.resolve('https://saved.example', '/');
  assert.equal(tenant.site_id, '31');
  assert.equal(tenant.platform_site, true);
  assert.equal(calls.filter((sql) => sql.includes('platform_site_configuration')).length, 1);
});

test('a configured Platform URL change does not coalesce with an older single-Site lookup', async () => {
  const environment = { MULTISITE: 'false', PLATFORM_URL: 'https://before.example.com' };
  const releases: (() => void)[] = [];
  const inputs: unknown[][] = [];
  const resolver = new TenantResolver({ query: async (_sql: string, values: unknown[]) => {
    inputs.push(values);
    await new Promise<void>((resolve) => { releases.push(resolve); });
    return { rows: [routeRow({ url: values[0], canonical_url: values[0], origin: values[0] })] };
  } } as never, environment);
  const before = resolver.resolve('https://request.example.com', '/');
  environment.PLATFORM_URL = 'https://after.example.com';
  const after = resolver.resolve('https://request.example.com', '/');
  assert.deepEqual(inputs, [['https://before.example.com'], ['https://after.example.com']]);
  releases.forEach((release) => release());
  const tenants = await Promise.all([before, after]);
  assert.deepEqual(tenants.map((tenant) => tenant.url), ['https://before.example.com', 'https://after.example.com']);
});

test('rejects malformed origins and paths before querying the registry', async () => {
  let queries = 0;
  const resolver = new TenantResolver({ query: async () => { queries += 1; return { rows: [routeRow()] }; } } as never,
    { MULTISITE: 'true' });
  for (const origin of ['https://example.com/../', 'https://example.com/%2e/', ' https://example.com',
    'https://example.com ', 'https://user@example.com', 'https://example.com?x=1',
    'https://%65xample.com', 'ftp://example.com']) {
    await assert.rejects(resolver.resolve(origin, '/'), UnknownSiteError);
  }
  for (const path of ['/../', '/%2e/', '/admin\n', ' /admin']) {
    await assert.rejects(resolver.resolve('https://example.com', path), UnknownSiteError);
  }
  assert.equal(queries, 0);
});

test('stored routing inconsistencies fail closed and redirect routes retain their independent prefix', async () => {
  let row = routeRow();
  const resolver = new TenantResolver({ query: async () => ({ rows: [row] }) } as never, { MULTISITE: 'true' });
  for (const change of [
    { canonical_url: 'https://example.com/../hidden' }, { canonical_url: 'https://example.com/%20' },
    { canonical_url: 'https://user@example.com' }, { canonical_url: 'https://example.com/other' },
    { url: 'https://other.example.com' }, { path_prefix: '/other' }, { status: 'inactive' },
    { address_type: 'unexpected' }, { origin: 'https://other.example.com' },
  ]) {
    row = routeRow(change);
    await assert.rejects(resolver.resolve('https://example.com', '/'), TenantRegistryUnavailableError);
  }
  row = routeRow({ url: 'https://example.com/old', path_prefix: '/old', address_type: 'redirect',
    canonical_url: 'https://canonical.example.com/community' });
  const tenant = await resolver.resolve('https://example.com', '/old/posts');
  assert.equal(tenant.url, 'https://canonical.example.com/community');
  assert.equal(tenant.path_prefix, '/old');
  assert.equal(tenant.address_type, 'redirect');
});

test('coalesces duplicate lookups, releases failures, and rechecks missing or restored Sites', async () => {
  let queries = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let failing = true;
  let present = true;
  const resolver = new TenantResolver({ query: async () => {
    queries += 1; await gate;
    if (failing) throw new Error('database offline');
    return { rows: present ? [routeRow()] : [] };
  } } as never, { MULTISITE: 'true' });
  const first = resolver.resolve('https://example.com', '/');
  const duplicate = resolver.resolve('https://example.com', '/');
  assert.equal(queries, 1);
  const failures = Promise.all([assert.rejects(first, TenantRegistryUnavailableError),
    assert.rejects(duplicate, TenantRegistryUnavailableError)]);
  release(); await failures;
  failing = false;
  assert.equal((await resolver.resolve('https://example.com', '/')).site_id, '20');
  present = false;
  await assert.rejects(resolver.resolve('https://example.com', '/'), UnknownSiteError);
  present = true;
  assert.equal((await resolver.resolve('https://example.com', '/')).site_id, '20');
  assert.equal(queries, 4);
});

test('bounds pending database work while serving duplicates and recovers capacity after settlement', async () => {
  let queries = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const resolver = new TenantResolver({ query: async () => {
    queries += 1; await gate; return { rows: [routeRow()] };
  } } as never, { MULTISITE: 'true' });
  const pending = Array.from({ length: 1_024 }, (_, index) => resolver.resolve('https://example.com', `/pending-${index}`));
  try {
    await assert.rejects(resolver.resolve('https://example.com', '/overflow'), TenantRegistryUnavailableError);
    pending.push(resolver.resolve('https://example.com', '/pending-0'));
    assert.equal(queries, 1_024);
  } finally {
    release(); await Promise.all(pending);
  }
  assert.equal((await resolver.resolve('https://example.com', '/recovered')).site_id, '20');
  assert.equal(queries, 1_025);
});
