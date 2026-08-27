import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type {
  NetworkSettings,
  SettingsStore,
  SiteSettings,
  SettingsTenant,
  UpdateNetworkSettingsInput,
  UpdateSiteSettingsInput,
  SitePermalinkSettings,
  UpdateSitePermalinkSettingsInput,
} from './types.ts';
import { normalizePermalinkSettings, permalinkRevision, samePermalinks } from './validation.ts';
import { NetworkSettingsRevisionConflictError } from './errors.ts';

export type TransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export class SettingsRepository implements SettingsStore {
  private readonly runTransaction: TransactionRunner;

  constructor(runTransaction: TransactionRunner = withTransaction) {
    this.runTransaction = runTransaction;
  }

  getNetwork(tenant: SettingsTenant): Promise<NetworkSettings> {
    return this.runTransaction(
      transactionContext(tenant),
      async (client) => {
        const result = await client.query<NetworkSettingsRow>(`
          SELECT name AS network_name, phone, default_locale AS locale,
                 default_timezone AS timezone, revision::TEXT AS revision
          FROM networks
          WHERE id = $1::BIGINT
        `, [tenant.network_id]);
        const row = result.rows[0];
        if (!row) throw new Error('Network settings were not found.');
        return row;
      },
    );
  }

  updateNetwork(tenant: SettingsTenant, input: UpdateNetworkSettingsInput): Promise<NetworkSettings> {
    return this.runTransaction(
      transactionContext(tenant),
      async (client) => {
        const result = await client.query<NetworkSettingsRow>(`
          UPDATE networks
          SET name = $2, phone = $3, default_locale = $4, default_timezone = $5
          WHERE id = $1::BIGINT AND revision = $6::BIGINT
          RETURNING name AS network_name, phone, default_locale AS locale,
                    default_timezone AS timezone, revision::TEXT AS revision
        `, [tenant.network_id, input.network_name, input.phone, input.locale, input.timezone, input.revision]);
        const row = result.rows[0];
        if (!row) throw new NetworkSettingsRevisionConflictError();
        return row;
      },
    );
  }

  getSite(tenant: SettingsTenant): Promise<SiteSettings> {
    return this.runTransaction(
      transactionContext(tenant),
      (client) => readSiteSettings(client, tenant),
    );
  }

  updateSite(tenant: SettingsTenant, input: UpdateSiteSettingsInput): Promise<SiteSettings> {
    return this.runTransaction(
      transactionContext(tenant),
      async (client) => {
        if (input.icon_asset_id !== null) {
          const asset = await client.query<{ valid: boolean }>(`
            SELECT EXISTS (
              SELECT 1 FROM assets
              WHERE id = $1::BIGINT
                AND network_id = $2::BIGINT
                AND site_id = $3::BIGINT
                AND status = 'active'
                AND mime_type LIKE 'image/%'
            ) AS valid
          `, [input.icon_asset_id, tenant.network_id, tenant.site_id]);
          if (!asset.rows[0]?.valid) throw new Error('The icon asset is invalid.');
        }
        const updated = await client.query(`
          UPDATE sites
          SET name = $3, default_locale = $4, icon_asset_id = $5::BIGINT,
              status = $6
          WHERE id = $1::BIGINT AND network_id = $2::BIGINT
        `, [tenant.site_id, tenant.network_id, input.site_title, input.primary_locale, input.icon_asset_id, input.status]);
        if (updated.rowCount !== 1) throw new Error('Site settings were not found.');
        for (const [key, value] of Object.entries({
          tagline: input.tagline,
          administration_email: input.administration_email,
          phone: input.phone,
          timezone: input.timezone,
          date_format: input.date_format,
        })) {
          await client.query(`
            INSERT INTO setting (network_id, site_id, setting_key, value_kind, value_text)
            VALUES ($1::BIGINT, $2::BIGINT, $3, 'text', $4)
            ON CONFLICT (network_id, site_id, setting_key)
            DO UPDATE SET value_kind = 'text', value_text = EXCLUDED.value_text,
              value_integer = NULL, value_decimal = NULL, value_boolean = NULL,
              value_timestamp = NULL, value_json = NULL
          `, [tenant.network_id, tenant.site_id, key, value]);
        }
        await client.query(`
          INSERT INTO setting (network_id, site_id, setting_key, value_kind, value_boolean)
          VALUES ($1::BIGINT, $2::BIGINT, 'browser_locale_fallback', 'boolean', $3::BOOLEAN)
          ON CONFLICT (network_id, site_id, setting_key)
          DO UPDATE SET value_kind = 'boolean', value_boolean = EXCLUDED.value_boolean,
            value_text = NULL, value_integer = NULL, value_decimal = NULL, value_timestamp = NULL, value_json = NULL
        `, [tenant.network_id, tenant.site_id, input.browser_locale_fallback === true]);
        await client.query(`
          DELETE FROM setting
          WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
            AND LEFT(setting_key, 14) = 'language_path.'
        `, [tenant.network_id, tenant.site_id]);
        for (const languagePath of input.language_paths) {
          await client.query(`
            INSERT INTO setting (network_id, site_id, setting_key, value_kind, value_text)
            VALUES ($1::BIGINT, $2::BIGINT, $3, 'text', $4)
          `, [tenant.network_id, tenant.site_id, `language_path.${languagePath.locale}`, languagePath.path_segment]);
        }
        return readSiteSettings(client, tenant);
      },
    );
  }

  getPermalinks(tenant: SettingsTenant): Promise<SitePermalinkSettings> {
    return this.runTransaction(transactionContext(tenant), (client) => readPermalinks(client, tenant));
  }

  updatePermalinks(tenant: SettingsTenant, input: UpdateSitePermalinkSettingsInput): Promise<SitePermalinkSettings> {
    const normalized = normalizePermalinkSettings(input);
    return this.runTransaction(transactionContext(tenant), async (client) => {
      const locked = await client.query(`
        SELECT id FROM sites
        WHERE id = $1::BIGINT AND network_id = $2::BIGINT
        FOR UPDATE
      `, [tenant.site_id, tenant.network_id]);
      if (locked.rowCount !== 1) throw new Error('Site permalink settings were not found.');
      const current = await readPermalinks(client, tenant);
      if (!samePermalinks(current, normalized) && current.revision !== normalized.revision) throw new Error('The settings revision is stale.');
      if (samePermalinks(current, normalized)) return current;
      for (const [key, value] of Object.entries({ permalink_structure: normalized.structure, category_base: normalized.category_base, tag_base: normalized.tag_base })) {
        await client.query(`
          INSERT INTO setting (network_id, site_id, setting_key, value_kind, value_text)
          VALUES ($1::BIGINT, $2::BIGINT, $3, 'text', $4)
          ON CONFLICT (network_id, site_id, setting_key)
          DO UPDATE SET value_kind = 'text', value_text = EXCLUDED.value_text,
            value_integer = NULL, value_decimal = NULL, value_boolean = NULL,
            value_timestamp = NULL, value_json = NULL
        `, [tenant.network_id, tenant.site_id, key, value]);
      }
      return { structure: normalized.structure, category_base: normalized.category_base, tag_base: normalized.tag_base,
        revision: permalinkRevision(normalized) };
    });
  }
}

type NetworkSettingsRow = NetworkSettings;

async function readSiteSettings(client: PoolClient, tenant: SettingsTenant): Promise<SiteSettings> {
  const result = await client.query<SiteSettingsRow>(`
    SELECT site.name AS site_title,
           COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key = 'tagline'), '') AS tagline,
           COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key = 'administration_email'), '') AS administration_email,
           COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key = 'phone'), '') AS phone,
           site.status,
           site.default_locale AS primary_locale,
           COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key = 'timezone'), network.default_timezone) AS timezone,
           COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key = 'date_format'), 'F j, Y') AS date_format,
           COALESCE(MAX(setting.value_boolean) FILTER (WHERE setting.setting_key = 'browser_locale_fallback'), FALSE) AS browser_locale_fallback,
           site.icon_asset_id::TEXT AS icon_asset_id,
           CASE WHEN site.icon_asset_id IS NULL THEN NULL
                ELSE '/api/v1/assets/' || site.icon_asset_id::TEXT || '/content' END AS icon_url
    FROM sites AS site
    JOIN networks AS network ON network.id = site.network_id
    LEFT JOIN setting
      ON setting.network_id = site.network_id AND setting.site_id = site.id
     AND ((setting.value_kind = 'text' AND setting.setting_key IN ('tagline', 'administration_email', 'phone', 'timezone', 'date_format'))
       OR (setting.value_kind = 'boolean' AND setting.setting_key = 'browser_locale_fallback'))
    WHERE site.id = $1::BIGINT AND site.network_id = $2::BIGINT
    GROUP BY site.id, network.default_timezone
  `, [tenant.site_id, tenant.network_id]);
  const row = result.rows[0];
  if (!row) throw new Error('Site settings were not found.');
  const languagePaths = await client.query<SiteSettings['language_paths'][number]>(`
    SELECT SUBSTRING(setting_key FROM 15) AS locale, value_text AS path_segment
    FROM setting
    WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
      AND LEFT(setting_key, 14) = 'language_path.'
      AND value_kind = 'text'
    ORDER BY setting_key
    LIMIT 101
  `, [tenant.network_id, tenant.site_id]);
  if (languagePaths.rows.length > 100) throw new Error('Site language paths exceed the supported limit.');
  return { ...row, language_paths: languagePaths.rows };
}

type SiteSettingsRow = Omit<SiteSettings, 'language_paths'>;

async function readPermalinks(client: PoolClient, tenant: SettingsTenant): Promise<SitePermalinkSettings> {
  const result = await client.query<{ structure: string; category_base: string; tag_base: string }>(`
    SELECT COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key = 'permalink_structure' AND setting.value_kind = 'text'), '') AS structure,
           COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key = 'category_base' AND setting.value_kind = 'text'), '') AS category_base,
           COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key = 'tag_base' AND setting.value_kind = 'text'), '') AS tag_base
    FROM sites AS site
    LEFT JOIN setting ON setting.network_id = site.network_id AND setting.site_id = site.id
      AND setting.setting_key IN ('permalink_structure', 'category_base', 'tag_base')
    WHERE site.id = $1::BIGINT AND site.network_id = $2::BIGINT
    GROUP BY site.id
  `, [tenant.site_id, tenant.network_id]);
  const row = result.rows[0];
  if (!row) throw new Error('Site permalink settings were not found.');
  return { ...row, revision: permalinkRevision(row) };
}

function transactionContext(tenant: SettingsTenant): TransactionContext {
  return {
    networkId: tenant.network_id,
    siteId: tenant.site_id,
    platformAdmin: tenant.platform_admin,
    networkAdmin: tenant.network_admin,
    siteAdmin: tenant.site_admin,
  };
}
