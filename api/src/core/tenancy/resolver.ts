import type { Pool } from 'pg';
import { DEFAULT_THEME_KEY } from '@alumnicommons/theme-alumnicommons/manifest';
import { databasePool } from '../../database/pool.ts';
import {
  hasNonURLASCII,
  MAX_SITE_URL_LENGTH,
  normalizeRequestPath,
  selectTenant,
  UnknownSiteError,
} from './routing.ts';

const CACHE_CAPACITY = 2_048;
const CACHE_TTL_MS = 1_000;

export type TenantContext = {
  network_id: string;
  network_name: string;
  site_id: string;
  site_name: string;
  site_icon_url: string | null;
  url: string;
  scope: 'site';
  surface: 'member' | 'website';
  access_mode: 'public' | 'private';
  theme_key?: string;
  origin: string;
  path_prefix: string;
};

type ResolutionRow = {
  url: string;
  origin: string;
  path_prefix: string;
  network_id: string;
  site_id: string;
  network_name: string;
  site_name: string;
  site_surface: string;
  access_mode: string;
  theme_key: string | null;
  icon_url: string | null;
};

type CacheEntry = {
  expiresAt: number;
  routes: TenantContext[];
};

export { UnknownSiteError } from './routing.ts';
export class TenantRegistryUnavailableError extends Error {}

export class TenantResolver {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly pending = new Map<string, Promise<TenantContext[]>>();
  private readonly pool: Pool;

  constructor(pool: Pool = databasePool()) {
    this.pool = pool;
  }

  async resolve(origin: string, rawPath: string): Promise<TenantContext> {
    const canonicalOrigin = normalizeOrigin(origin);
    const path = normalizeRequestPath(rawPath);
    const routes = await this.routesForRequest(canonicalOrigin, path);
    const tenant = selectTenant(routes, path);
    if (!tenant) throw new UnknownSiteError('No active Site matches this URL.');
    return tenant;
  }

  clear(): void {
    this.cache.clear();
  }

  private async routesForRequest(origin: string, path: string): Promise<TenantContext[]> {
    const cacheKey = `${origin}\0${path}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      this.cache.delete(cacheKey);
      this.cache.set(cacheKey, cached);
      return cached.routes;
    }
    if (cached) this.cache.delete(cacheKey);

    const existing = this.pending.get(cacheKey);
    if (existing) return existing;

    const query = this.loadRoutes(origin, path).finally(() => this.pending.delete(cacheKey));
    this.pending.set(cacheKey, query);
    return query;
  }

  private async loadRoutes(origin: string, path: string): Promise<TenantContext[]> {
    let rows: ResolutionRow[];
    try {
      const result = await this.pool.query<ResolutionRow>(`
        SELECT url,
               origin,
               path_prefix,
               network_id,
               site_id,
               network_name,
               site_name,
               site_surface,
               access_mode,
               theme_key,
               icon_url::TEXT AS icon_url
        FROM active_site_resolution
        WHERE origin = $1::TEXT
          AND (
            path_prefix = '/'
            OR path_prefix = $2::TEXT
            OR $2::TEXT LIKE path_prefix || '/%'
          )
        ORDER BY LENGTH(path_prefix) DESC
        LIMIT 1
      `, [origin, path]);
      rows = result.rows;
    } catch (error) {
      throw new TenantRegistryUnavailableError('Site verification is unavailable.', { cause: error });
    }

    if (rows.length === 0) throw new UnknownSiteError('No active Site matches this URL.');
    const routes = rows.map((row) => tenantFromRow(row, origin));
    this.cache.set(`${origin}\0${path}`, { expiresAt: Date.now() + CACHE_TTL_MS, routes });
    while (this.cache.size > CACHE_CAPACITY) {
      const oldest = this.cache.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
    return routes;
  }
}

function normalizeOrigin(raw: string): string {
  if (raw.length > MAX_SITE_URL_LENGTH || hasNonURLASCII(raw) || raw.includes('\\')) {
    throw new UnknownSiteError('The Site origin is invalid.');
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new UnknownSiteError('The Site origin is invalid.');
  }
  if (
    !['http:', 'https:'].includes(parsed.protocol)
    || parsed.username
    || parsed.password
    || parsed.pathname !== '/'
    || parsed.search
    || parsed.hash
  ) {
    throw new UnknownSiteError('The Site origin is invalid.');
  }
  return parsed.origin;
}

function tenantFromRow(row: ResolutionRow, requestOrigin: string): TenantContext {
  let canonical: URL;
  try {
    canonical = new URL(row.url);
  } catch (error) {
    throw new TenantRegistryUnavailableError('A stored Site URL is invalid.', { cause: error });
  }
  let routePath: string;
  try {
    routePath = normalizeRequestPath(row.path_prefix);
  } catch (error) {
    throw new TenantRegistryUnavailableError('A stored Site route is invalid.', { cause: error });
  }
  if (
    !['http:', 'https:'].includes(canonical.protocol)
    || canonical.username
    || canonical.password
    || canonical.search
    || canonical.hash
    || row.origin !== requestOrigin
    || routePath !== row.path_prefix
    || !['member', 'website'].includes(row.site_surface)
    || !['public', 'private'].includes(row.access_mode)
  ) {
    throw new TenantRegistryUnavailableError('Stored Site routing data is inconsistent.');
  }
  return {
    network_id: row.network_id,
    network_name: row.network_name,
    site_id: row.site_id,
    site_name: row.site_name,
    site_icon_url: row.icon_url || null,
    url: row.url,
    scope: 'site',
    surface: row.site_surface as TenantContext['surface'],
    access_mode: row.access_mode as TenantContext['access_mode'],
    theme_key: row.theme_key || DEFAULT_THEME_KEY,
    origin: row.origin,
    path_prefix: row.path_prefix,
  };
}

type ResolverState = typeof globalThis & {
  alumniCommonsTenantResolver?: TenantResolver;
};

export function tenantResolver(): TenantResolver {
  const state = globalThis as ResolverState;
  state.alumniCommonsTenantResolver ??= new TenantResolver();
  return state.alumniCommonsTenantResolver;
}
