import type { PlatformNetworkPage, PlatformSitePage } from '@platform/api-client';
import type { PoolClient } from 'pg';
import { withTransaction } from '../../database/pool.ts';
import { parseDatabaseCount } from '../pagination.ts';
import { escapeLike } from '../sql.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { NetworkSiteListInput, NetworkSiteRepository, NetworkSiteActor, TransactionRunner } from './types.ts';

const MAXIMUM_PAGE_SIZE = 200;
const MAXIMUM_SEARCH_LENGTH = 100;

type CountRow = { total: string };
type NetworkRow = {
  id: string; revision: string; parent_network_id: string | null; parent_network_name: string | null;
  name: string; phone: string; status: string; default_locale: string; default_timezone: string;
  primary_site_id: string | null; primary_site_name: string | null; primary_url: string | null;
  site_count: string; active_user_count: string; created_at: Date; updated_at: Date;
};
type SiteRow = {
  id: string; network_id: string; network_name: string; name: string; url: string; icon_url: string | null;
  url_aliases: string[]; url_redirects: string[]; primary: boolean; status: 'public' | 'private' | 'inactive' | 'archived'; locale: string;
  timezone: string; tagline: string; administration_email: string; phone: string; date_format: string; icon_asset_id: string | null;
  created_at: Date; updated_at: Date;
};

export class NetworkSiteRepositoryImpl implements NetworkSiteRepository {
  async networks(client: PoolClient, input: NetworkSiteListInput): Promise<PlatformNetworkPage> {
    const search = escapeLike(input.search ?? '');
    const filter = (eligibleParentParameter: string): string => `($1='' OR LOWER(network.name) LIKE LOWER($1) || '%' ESCAPE E'\\\\')
      AND (${eligibleParentParameter}::BIGINT IS NULL OR (
        EXISTS (SELECT 1 FROM networks AS target WHERE target.id = ${eligibleParentParameter}::BIGINT)
        AND NOT EXISTS (
          SELECT 1 FROM network_descendant_chain(${eligibleParentParameter}::BIGINT) AS descendant
          WHERE descendant.network_id = network.id
        )
      ))`;
    const values = [search, input.limit, input.offset, input.eligible_parent_for ?? null];
    const count = await client.query<CountRow>(
      `SELECT COUNT(*)::TEXT AS total FROM networks AS network WHERE ${filter('$2')}`,
      [search, input.eligible_parent_for ?? null],
    );
    const result = await client.query<NetworkRow>(`WITH page AS MATERIALIZED (
      SELECT network.id, network.revision, network.parent_network_id, network.name, network.phone, network.status,
        network.default_locale, network.default_timezone, network.created_at, network.updated_at
      FROM networks AS network WHERE ${filter('$4')}
      ORDER BY network.name, network.id LIMIT $2 OFFSET $3
    ) SELECT network.id::TEXT AS id, network.revision::TEXT AS revision,
      parent_network.id::TEXT AS parent_network_id, parent_network.name AS parent_network_name,
      network.name, network.phone, network.status,
      network.default_locale, network.default_timezone, primary_site.id::TEXT AS primary_site_id,
      primary_site.name AS primary_site_name, primary_site.url AS primary_url,
      (SELECT COUNT(*)::TEXT FROM sites site WHERE site.network_id=network.id) AS site_count,
      (SELECT COUNT(*)::TEXT FROM user_data membership WHERE membership.network_id=network.id
        AND membership.record_type='membership' AND membership.status='active') AS active_user_count,
      network.created_at, network.updated_at
      FROM page AS network
      LEFT JOIN networks AS parent_network ON parent_network.id=network.parent_network_id
      LEFT JOIN sites AS primary_site
        ON primary_site.network_id=network.id AND primary_site.is_primary AND primary_site.status IN ('public','private')
      ORDER BY network.name, network.id`, values);
    return {
      items: result.rows.map((row) => ({
        id: row.id, revision: row.revision, parent_network_id: row.parent_network_id, parent_network_name: row.parent_network_name,
        name: row.name, phone: row.phone, status: row.status, default_locale: row.default_locale,
        default_timezone: row.default_timezone, ...(row.primary_site_id ? { primary_site_id: row.primary_site_id } : {}),
        ...(row.primary_site_name ? { primary_site_name: row.primary_site_name } : {}),
        ...(row.primary_url ? { primary_url: row.primary_url } : {}), site_count: parseDatabaseCount(row.site_count),
        active_user_count: parseDatabaseCount(row.active_user_count), created_at: asDate(row.created_at), updated_at: asDate(row.updated_at),
      })),
      page: { limit: input.limit, offset: input.offset, total: parseDatabaseCount(count.rows[0]?.total) },
    };
  }

  async sites(client: PoolClient, input: NetworkSiteListInput): Promise<PlatformSitePage> {
    const networkId = input.network_id ?? '';
    const search = escapeLike(input.search ?? '');
    const args = [networkId, search];
    const where = `($1='' OR site.network_id=$1::BIGINT) AND
      ($2='' OR LOWER(site.name) LIKE LOWER($2) || '%' ESCAPE E'\\\\'
       OR LOWER(site_url_host(site.url)) LIKE LOWER($2) || '%' ESCAPE E'\\\\'
       OR LOWER(network.name) LIKE LOWER($2) || '%' ESCAPE E'\\\\')`;
    const count = await client.query<CountRow>(`SELECT COUNT(*)::TEXT AS total FROM sites AS site
      JOIN networks AS network ON network.id=site.network_id WHERE ${where}`, args);
    const result = await client.query<SiteRow>(`WITH page AS MATERIALIZED (
      SELECT site.id, site.network_id, site.name, site.url, site.icon_asset_id, site.is_primary, site.status,
        site.default_locale, site.created_at, site.updated_at,
        network.name AS network_name, network.default_timezone AS network_timezone
      FROM sites AS site JOIN networks AS network ON network.id=site.network_id
      WHERE ${where} ORDER BY network.name, site.name, site.id LIMIT $3 OFFSET $4
    ) SELECT site.id::TEXT AS id, site.network_id::TEXT AS network_id,
      site.network_name, site.name, site.url,
      CASE WHEN site.icon_asset_id IS NULL THEN NULL ELSE '/api/v1/assets/' || site.icon_asset_id::TEXT || '/content' END AS icon_url,
      COALESCE((SELECT ARRAY_AGG(meta.value_text ORDER BY meta.meta_key) FROM site_meta meta
        WHERE meta.network_id=site.network_id AND meta.site_id=site.id AND LEFT(meta.meta_key,10)='url_alias.' AND meta.address_type='alias'), ARRAY[]::TEXT[]) AS url_aliases,
      COALESCE((SELECT ARRAY_AGG(meta.value_text ORDER BY meta.meta_key) FROM site_meta meta
        WHERE meta.network_id=site.network_id AND meta.site_id=site.id AND LEFT(meta.meta_key,10)='url_alias.' AND meta.address_type='redirect'), ARRAY[]::TEXT[]) AS url_redirects,
      site.is_primary AS primary, site.status, site.default_locale AS locale,
      COALESCE(settings.timezone, site.network_timezone) AS timezone,
      COALESCE(settings.tagline, '') AS tagline,
      COALESCE(settings.administration_email, '') AS administration_email,
      COALESCE(settings.phone, '') AS phone,
      COALESCE(settings.date_format, 'F j, Y') AS date_format,
      site.icon_asset_id::TEXT AS icon_asset_id, site.created_at, site.updated_at
      FROM page AS site
      LEFT JOIN LATERAL (
        SELECT MAX(setting.value_text) FILTER (WHERE setting.setting_key='timezone') AS timezone,
          MAX(setting.value_text) FILTER (WHERE setting.setting_key='tagline') AS tagline,
          MAX(setting.value_text) FILTER (WHERE setting.setting_key='administration_email') AS administration_email,
          MAX(setting.value_text) FILTER (WHERE setting.setting_key='phone') AS phone,
          MAX(setting.value_text) FILTER (WHERE setting.setting_key='date_format') AS date_format
        FROM setting WHERE setting.site_id=site.id AND setting.network_id=site.network_id
          AND setting.value_kind='text' AND setting.setting_key IN ('timezone','tagline','administration_email','phone','date_format')
      ) AS settings ON TRUE
      ORDER BY site.network_name, site.name, site.id`, [...args, input.limit, input.offset]);
    return {
      items: result.rows.map((row) => ({
        id: row.id, network_id: row.network_id, network_name: row.network_name, name: row.name, url: row.url,
        url_aliases: row.url_aliases ?? [], url_redirects: row.url_redirects ?? [], primary: row.primary, status: row.status, tagline: row.tagline,
        administration_email: row.administration_email, phone: row.phone, locale: row.locale, timezone: row.timezone,
        date_format: row.date_format, icon_asset_id: row.icon_asset_id, icon_url: row.icon_url,
        created_at: asDate(row.created_at), updated_at: asDate(row.updated_at),
      })),
      page: { limit: input.limit, offset: input.offset, total: parseDatabaseCount(count.rows[0]?.total) },
    };
  }
}

export class AdminNetworkSiteReadService {
  private readonly repository: NetworkSiteRepository;
  private readonly runTransaction: TransactionRunner;
  constructor(repository: NetworkSiteRepository = new NetworkSiteRepositoryImpl(), runTransaction: TransactionRunner = withTransaction) {
    this.repository = repository; this.runTransaction = runTransaction;
  }

  listPlatformNetworks(tenant: TenantContext, actor: NetworkSiteActor, input: NetworkSiteListInput): Promise<PlatformNetworkPage> {
    requirePlatform(actor);
    const normalized = normalizeInput(input, false);
    return this.runTransaction(context(tenant, actor), (client) => this.repository.networks(client, normalized));
  }

  listPlatformSites(tenant: TenantContext, actor: NetworkSiteActor, input: NetworkSiteListInput): Promise<PlatformSitePage> {
    requirePlatform(actor);
    const normalized = normalizeInput(input, true);
    return this.runTransaction(context(tenant, actor), (client) => this.repository.sites(client, normalized));
  }

  listNetworkSites(tenant: TenantContext, actor: NetworkSiteActor, input: NetworkSiteListInput): Promise<PlatformSitePage> {
    if (!actor.platformAdmin && !actor.networkAdmin) throw new Error('Network administrator authority is required.');
    const normalized = normalizeInput({ ...input, network_id: tenant.network_id }, true);
    return this.runTransaction(context(tenant, actor), (client) => this.repository.sites(client, normalized));
  }
}

function normalizeInput(input: NetworkSiteListInput, allowNetwork: boolean): NetworkSiteListInput {
  if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > MAXIMUM_PAGE_SIZE) throw new Error('Page limit is invalid.');
  if (!Number.isSafeInteger(input.offset) || input.offset < 0) throw new Error('Page offset is invalid.');
  const search = input.search?.trim() ?? '';
  if ([...search].length > MAXIMUM_SEARCH_LENGTH) throw new Error('Search is invalid.');
  if (!allowNetwork && input.network_id !== undefined) throw new Error('Network filter is not allowed.');
  if (input.network_id !== undefined && !/^[1-9][0-9]*$/u.test(input.network_id)) throw new Error('Network identifier is invalid.');
  return { ...input, search };
}

function requirePlatform(actor: NetworkSiteActor): void {
  if (!actor.platformAdmin || !/^[1-9][0-9]*$/u.test(actor.userId)) throw new Error('Platform administrator authority is required.');
}

function context(tenant: TenantContext, actor: NetworkSiteActor) {
  return { networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId,
    platformAdmin: actor.platformAdmin, networkAdmin: actor.networkAdmin };
}

function asDate(value: Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.valueOf())) throw new Error('Timestamp is invalid.');
  return date.toISOString();
}
