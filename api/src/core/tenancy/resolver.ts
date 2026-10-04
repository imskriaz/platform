import type { Pool } from 'pg';
import { databasePool } from '../../database/pool.ts';
import { builtInThemeRegistry } from '../themes/registry.ts';
import type { SiteDesignSystem } from '@platform/api-client';
import {
  hasNonURLASCII,
  MAX_SITE_URL_LENGTH,
  normalizeRequestPath,
  selectTenant,
  UnknownSiteError,
} from './routing.ts';

const MAX_PENDING_RESOLUTIONS = 1_024;

export type TenantContext = {
  network_id: string;
  network_name: string;
  site_id: string;
  site_name: string;
  site_icon_url: string | null;
  url: string;
  address_type?: 'primary' | 'alias' | 'redirect';
  scope: 'site';
  status: 'public' | 'private';
  theme_key?: string;
  primary_locale?: string;
  browser_locale_fallback?: boolean;
  search_engine_visibility?: boolean;
  design_system?: SiteDesignSystem;
  origin: string;
  path_prefix: string;
};

type ResolutionRow = {
  url: string;
  canonical_url: string;
  address_type: 'primary' | 'alias' | 'redirect';
  origin: string;
  path_prefix: string;
  network_id: string;
  site_id: string;
  network_name: string;
  site_name: string;
  status: string;
  theme_key: string | null;
  icon_url: string | null;
  primary_locale: string;
  browser_locale_fallback: boolean;
  search_engine_visibility: boolean;
  design_system: SiteDesignSystem;
};

export { UnknownSiteError } from './routing.ts';
export class TenantRegistryUnavailableError extends Error {}

export class TenantResolver {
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

  private async routesForRequest(origin: string, path: string): Promise<TenantContext[]> {
    const requestKey = `${origin}\0${path}`;
    const existing = this.pending.get(requestKey);
    if (existing) return existing;

    const query = this.loadRoutes(origin, path);
    // Coalesce normal duplicate lookups, but do not let attacker-controlled
    // unique paths turn the in-flight map into an unbounded memory queue.
    if (this.pending.size >= MAX_PENDING_RESOLUTIONS) return query;
    const tracked = query.finally(() => {
      if (this.pending.get(requestKey) === tracked) this.pending.delete(requestKey);
    });
    this.pending.set(requestKey, tracked);
    return tracked;
  }

  private async loadRoutes(origin: string, path: string): Promise<TenantContext[]> {
    let rows: ResolutionRow[];
    try {
      const result = await this.pool.query<ResolutionRow>(`
        SELECT url,
               canonical_url,
               address_type,
               origin,
               path_prefix,
               network_id,
               site_id,
               network_name,
               site_name,
               status,
               theme_key,
               icon_url::TEXT AS icon_url,
               primary_locale,
               browser_locale_fallback,
               design_system,
               effective_site_search_engine_visibility(network_id::BIGINT, site_id::BIGINT) AS search_engine_visibility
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
    return rows.map((row) => tenantFromRow(row, origin));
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
    canonical = new URL(row.canonical_url);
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
    || !['public', 'private'].includes(row.status)
    || !['primary', 'alias', 'redirect'].includes(row.address_type)
  ) {
    throw new TenantRegistryUnavailableError('Stored Site routing data is inconsistent.');
  }
  return {
    network_id: row.network_id,
    network_name: row.network_name,
    site_id: row.site_id,
    site_name: row.site_name,
    site_icon_url: row.icon_url || null,
    url: row.canonical_url,
    address_type: row.address_type,
    scope: 'site',
    status: row.status as TenantContext['status'],
    theme_key: row.theme_key || builtInThemeRegistry().defaultTheme().key,
    primary_locale: row.primary_locale,
    browser_locale_fallback: row.browser_locale_fallback,
    search_engine_visibility: row.search_engine_visibility,
    design_system: row.design_system,
    origin: row.origin,
    path_prefix: row.path_prefix,
  };
}

type ResolverState = typeof globalThis & {
  platformTenantResolver?: TenantResolver;
};

export function tenantResolver(): TenantResolver {
  const state = globalThis as ResolverState;
  state.platformTenantResolver ??= new TenantResolver();
  return state.platformTenantResolver;
}
