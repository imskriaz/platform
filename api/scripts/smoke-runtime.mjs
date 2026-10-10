import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';
import { loadEnvironment } from '../../tools/load-env.mjs';
import { databaseConfiguration } from '../src/database/pool.ts';
import { TenantResolver, UnknownSiteError } from '../src/core/tenancy/resolver.ts';
import { normalizeRequestPath, MAX_SITE_URL_LENGTH } from '../src/core/tenancy/routing.ts';
import { webConfiguration } from '../../web/src/server/configuration.ts';

export const MAX_SMOKE_ROUTES = 64;
export class RuntimeSmokeError extends Error {}

export function smokeConfiguration(environment) {
  const web = webConfiguration(environment);
  const hostname = web.host === '0.0.0.0' ? '127.0.0.1' : web.host === '::' ? '[::1]' : web.host.includes(':') ? '[' + web.host + ']' : web.host;
  const listener = new URL(environment.SMOKE_LISTENER_URL ?? (environment.SMOKE_SCHEME ?? 'http') + '://' + hostname + ':' + web.port);
  if (!['http:', 'https:'].includes(listener.protocol) || listener.username || listener.password
    || listener.pathname !== '/' || listener.search || listener.hash) throw new RuntimeSmokeError('The smoke listener must be an HTTP origin.');
  const latencyBudget = Number(environment.SMOKE_P95_BUDGET_MS ?? 750);
  if (!Number.isFinite(latencyBudget) || latencyBudget < 1 || latencyBudget > 120_000) throw new RuntimeSmokeError('SMOKE_P95_BUDGET_MS must be between 1 and 120000.');
  return { listener, latencyBudget };
}

/** Expectations come from the database resolver, never from an HTTP response. */
export async function createSmokeCases(rows, environment, resolver) {
  if (!rows.length) throw new RuntimeSmokeError('The runtime smoke requires an active database Site.');
  if (rows.length > MAX_SMOKE_ROUTES) throw new RuntimeSmokeError('The runtime smoke route inventory exceeds its bounded limit.');
  const { listener } = smokeConfiguration(environment);
  const candidates = new Map();
  const add = (origin, routePath, kind) => {
    const parsed = new URL(origin);
    if (parsed.origin !== origin || !['http:', 'https:'].includes(parsed.protocol)) throw new RuntimeSmokeError('The smoke route origin is invalid.');
    const sitePath = normalizeRequestPath(routePath);
    const key = origin + '\0' + sitePath;
    if (!candidates.has(key)) candidates.set(key, { origin, sitePath, kind });
  };
  if (environment.PLATFORM_URL) {
    const central = new URL(environment.PLATFORM_URL);
    add(central.origin, '/', 'central');
    add(central.origin, '/login', 'central');
  }
  for (const row of rows) {
    add(row.origin, row.path_prefix, 'database');
    const descendant = (row.path_prefix === '/' ? '' : row.path_prefix) + '/__runtime_smoke__';
    if (descendant.length <= MAX_SITE_URL_LENGTH) add(row.origin, descendant, 'database');
  }
  add(listener.origin, '/', 'listener');
  const cases = [];
  for (const candidate of candidates.values()) {
    let tenant;
    try { tenant = await resolver.resolve(candidate.origin, candidate.sitePath); }
    catch (error) {
      if (candidate.kind !== 'listener' || !(error instanceof UnknownSiteError)) throw error;
      cases.push({ ...candidate, expected: null });
      continue;
    }
    cases.push({ ...candidate, expected: {
      network_id: tenant.network_id, network_name: tenant.network_name,
      site_id: tenant.site_id, site_name: tenant.site_name, url: tenant.url,
      scope: tenant.scope, status: tenant.status, address_type: tenant.address_type ?? 'primary',
      route_url: tenant.origin + (tenant.path_prefix === '/' ? '' : tenant.path_prefix),
    } });
  }
  return cases;
}

export async function loadSmokeCases(environment, createPool = (configuration) => new pg.Pool(configuration)) {
  const pool = createPool({ ...databaseConfiguration(environment.DATABASE_URL), max: 1, min: 0, query_timeout: 15_000 });
  let failed = false;
  let operationError;
  const onError = () => { failed = true; };
  pool.on('error', onError);
  try {
    const { rows } = await pool.query('SELECT DISTINCT origin, path_prefix FROM active_site_resolution ORDER BY origin, path_prefix LIMIT ' + (MAX_SMOKE_ROUTES + 1));
    const cases = await createSmokeCases(rows, environment, new TenantResolver(pool, environment));
    if (failed) throw new RuntimeSmokeError('The smoke database connection failed.');
    return cases;
  } catch (error) {
    operationError = error;
    throw error;
  } finally {
    try { await pool.end(); }
    catch (cleanupError) {
      if (operationError) throw new AggregateError([operationError, cleanupError], 'Smoke discovery and database cleanup failed.', { cause: cleanupError });
      throw cleanupError;
    } finally { pool.removeListener('error', onError); }
  }
}

export function assertSiteInformation(body, expected) {
  for (const [key, value] of Object.entries(expected)) {
    if (body?.[key] !== value) throw new RuntimeSmokeError('Site information did not match the database authority: ' + key + '.');
  }
}

async function request(listener, route, site) {
  const started = performance.now();
  return new Promise((resolve, reject) => {
    const origin = new URL(site.origin);
    const upstream = (listener.protocol === 'https:' ? httpsRequest : httpRequest)(new URL(route, listener), {
      headers: { Host: origin.host, 'X-Platform-Site-Path': site.sitePath, 'X-Forwarded-Proto': origin.protocol.slice(0, -1) },
      signal: AbortSignal.timeout(5000),
    }, (incoming) => {
      const chunks = [];
      let size = 0;
      incoming.on('data', (chunk) => {
        size += chunk.length;
        if (size > 2 * 1024 * 1024) incoming.destroy(new RuntimeSmokeError('Smoke response exceeded 2 MiB.'));
        else chunks.push(chunk);
      });
      incoming.once('error', reject);
      incoming.once('end', () => {
        if (route.startsWith('/api/') && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(String(incoming.headers['x-request-id'] ?? ''))) {
          reject(new RuntimeSmokeError('An API smoke response did not return a canonical request identifier.'));
          return;
        }
        resolve({ status: incoming.statusCode ?? 503, headers: incoming.headers, text: Buffer.concat(chunks).toString('utf8'), duration: performance.now() - started });
      });
    });
    upstream.once('error', reject);
    upstream.end();
  });
}

function json(response, expectedStatus = 200) {
  if (response.status !== expectedStatus) throw new RuntimeSmokeError('A runtime smoke HTTP response had an unexpected status.');
  try { return JSON.parse(response.text); } catch { throw new RuntimeSmokeError('A runtime smoke response was not valid JSON.'); }
}

export async function runRuntimeSmoke(environment = loadEnvironment({ cwd: fileURLToPath(new URL('../../', import.meta.url)) })) {
  const { listener, latencyBudget } = smokeConfiguration(environment);
  const cases = await loadSmokeCases(environment);
  const deployment = cases.find((site) => site.kind === 'central') ?? cases.find((site) => site.expected);
  const publicSite = cases.find((site) => site.expected?.status === 'public' && site.expected.address_type !== 'redirect');
  if (!publicSite) throw new RuntimeSmokeError('Public runtime acceptance requires an active public non-redirect Site.');
  if (json(await request(listener, '/ready', deployment)).status !== 'ready') throw new RuntimeSmokeError('The Node monolith is not ready.');
  const login = await request(listener, '/login', deployment);
  if (![200, 301, 302, 303, 307, 308].includes(login.status)) throw new RuntimeSmokeError('The configured login route is unavailable.');
  for (const site of cases) {
    const response = await request(listener, '/api/v1/info', site);
    if (!site.expected) {
      if (json(response, 421).error?.code !== 'unknown_site_url') throw new RuntimeSmokeError('An unregistered listener origin did not fail closed.');
      continue;
    }
    assertSiteInformation(json(response), site.expected);
    if (site.expected.address_type === 'redirect') {
      const redirect = await request(listener, '/api/v1/languages', site);
      const destination = new URL('/api/v1/languages', site.expected.url).href;
      if (redirect.status !== 307 || redirect.headers.location !== destination) throw new RuntimeSmokeError('A Site redirect did not preserve its canonical destination.');
    }
  }
  for (const route of ['/api/v1/posts?limit=50&offset=0', '/api/v1/languages', '/api/v1/fields?limit=100&offset=0']) json(await request(listener, route, publicSite));
  const durations = [];
  for (let batch = 0; batch < 10; batch++) {
    const results = await Promise.all(Array.from({ length: 8 }, async () => {
      const response = await request(listener, '/api/v1/posts?limit=50&offset=0', publicSite);
      json(response);
      return response.duration;
    }));
    durations.push(...results);
  }
  durations.sort((left, right) => left - right);
  const percentile = (value) => durations[Math.min(durations.length - 1, Math.floor(durations.length * value))] ?? 0;
  const p95 = percentile(0.95);
  if (p95 > latencyBudget) throw new RuntimeSmokeError('Public post latency p95 ' + p95.toFixed(1) + ' ms exceeds the ' + latencyBudget + ' ms smoke budget.');
  return { routes: cases.length, samples: durations.length, p50: percentile(0.5), p95, max: durations.at(-1) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runRuntimeSmoke().then((result) => {
    console.log('Runtime smoke passed across ' + result.routes + ' routing cases; public posts n=' + result.samples + ', p50=' + result.p50.toFixed(1) + ' ms, p95=' + result.p95.toFixed(1) + ' ms, max=' + result.max.toFixed(1) + ' ms.');
  }).catch((error) => {
    console.error(error instanceof RuntimeSmokeError ? error.message : 'Runtime smoke failed while verifying configured runtime dependencies.');
    process.exitCode = 1;
  });
}
