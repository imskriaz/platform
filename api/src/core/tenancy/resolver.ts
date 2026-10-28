import type { Pool } from 'pg';
import { databasePool } from '../../database/pool.ts';
import { builtInThemeRegistry } from '../themes/registry.ts';
import { tenancyConfiguration, type TenancyConfiguration } from './configuration.ts';
import { refreshRuntimeEnvironment } from '../platform/runtime-environment.ts';
import { readPlatformIdentity } from '../platform/identity.ts';
import type { SiteDesignSystem } from '@platform/api-client';
import { parseAbsoluteSiteURL, type SiteURL } from './site-url.ts';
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
  platform_site?: boolean;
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
  private readonly environment: NodeJS.ProcessEnv;

  constructor(pool: Pool = databasePool(), environment: NodeJS.ProcessEnv = process.env) {
    this.pool = pool;
    this.environment = environment;
  }

  async resolve(origin: string, rawPath: string): Promise<TenantContext> {
    refreshRuntimeEnvironment(this.environment);
    const configuration = tenancyConfiguration(this.environment);
    const canonicalOrigin = normalizeOrigin(origin);
    // Prefer a registered Platform Site; an independent deployment URL uses
    // the first active Site without adding a routing alias.
    const platform = this.environment.DATABASE_URL ? await this.platformIdentity() : null;
    const platformOrigin = platform?.url ?? (this.environment.PLATFORM_URL ? normalizeOrigin(this.environment.PLATFORM_URL) : undefined);
    const routing = { multisite: configuration.multisite && canonicalOrigin !== platformOrigin };
    const path = normalizeRequestPath(rawPath);
    const routes = await this.routesForRequest(canonicalOrigin, path, routing, routing.multisite ? undefined : platformOrigin);
    const tenant = selectTenant(routes, path);
    if (!tenant) throw new UnknownSiteError('No active Site matches this URL.');
    if (platform?.site_id === tenant.site_id) tenant.platform_site = true;
    return tenant;
  }

  private async platformIdentity() {
    if (!this.environment.DATABASE_URL) return null;
    try {
      const identity = await readPlatformIdentity(this.pool);
      return identity ? { ...identity, url: normalizeOrigin(identity.url) } : null;
    } catch (error) {
      // Existing installations before the identity migration use the bootstrap value until migrated.
      if ((error as { code?: string }).code === '42P01') return null;
      throw new TenantRegistryUnavailableError('Platform identity is unavailable.', { cause: error });
    }
  }

  private async routesForRequest(origin: string, path: string, configuration: TenancyConfiguration, preferredSiteURL?: string): Promise<TenantContext[]> {
    const requestKey = `${configuration.multisite}\0${preferredSiteURL ?? ''}\0${origin}\0${path}`;
    const existing = this.pending.get(requestKey);
    if (existing) return existing;

    // Coalesce normal duplicate lookups, but do not let attacker-controlled
    // unique paths turn the in-flight map into an unbounded memory queue.
    if (this.pending.size >= MAX_PENDING_RESOLUTIONS) {
      throw new TenantRegistryUnavailableError('Site verification is at capacity.');
    }
    const query = this.loadRoutes(origin, path, configuration, preferredSiteURL);
    const tracked = query.finally(() => {
      if (this.pending.get(requestKey) === tracked) this.pending.delete(requestKey);
    });
    this.pending.set(requestKey, tracked);
    return tracked;
  }

  private async loadRoutes(origin: string, path: string, configuration: TenancyConfiguration, preferredSiteURL?: string): Promise<TenantContext[]> {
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
        WHERE ${configuration.multisite ? `origin = $1::TEXT
          AND (
            path_prefix = '/'
            OR path_prefix = $2::TEXT
            OR LEFT($2::TEXT, LENGTH(path_prefix) + 1) = path_prefix || '/'
          )` : "address_type = 'primary'"}
        ORDER BY ${configuration.multisite ? 'LENGTH(path_prefix) DESC, ' : preferredSiteURL ? 'CASE WHEN canonical_url = $1::TEXT THEN 0 ELSE 1 END, ' : ''}site_id::BIGINT, CASE WHEN address_type='primary' THEN 0 ELSE 1 END
        LIMIT 1
      `, configuration.multisite ? [origin, path] : preferredSiteURL ? [preferredSiteURL] : []);
      rows = result.rows;
    } catch (error) {
      throw new TenantRegistryUnavailableError('Site verification is unavailable.', { cause: error });
    }

    if (rows.length === 0) throw new UnknownSiteError('No active Site matches this URL.');
    return rows.map((row) => tenantFromRow(row, origin, !configuration.multisite));
  }
}

function normalizeOrigin(raw: string): string {
  if (raw.length > MAX_SITE_URL_LENGTH || hasNonURLASCII(raw) || /[\\%]/u.test(raw)
    || !/^https?:\/\/[^/?#\s]+\/?$/iu.test(raw)) {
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

function tenantFromRow(row: ResolutionRow, requestOrigin: string, singleSiteMode = false): TenantContext {
  let canonical: SiteURL;
  let route: SiteURL;
  try {
    canonical = parseAbsoluteSiteURL(row.canonical_url);
    route = parseAbsoluteSiteURL(row.url);
  } catch (error) {
    throw new TenantRegistryUnavailableError('A stored Site URL is invalid.', { cause: error });
  }
  if (
    canonical.url !== row.canonical_url
    || route.url !== row.url
    || route.origin !== row.origin
    || route.pathPrefix !== row.path_prefix
    || (row.address_type === 'primary' && route.url !== canonical.url)
    || (!singleSiteMode && row.origin !== requestOrigin)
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
    origin: requestOrigin,
    path_prefix: singleSiteMode ? '/' : row.path_prefix,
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
