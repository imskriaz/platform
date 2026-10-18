import type { PoolClient } from 'pg';
import type { Post } from '@platform/api-client';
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
  StoredSitePresentation,
  StoredSiteSettings,
  UpdateSitePresentation,
  SiteBehaviorSettings,
  UpdateSiteBehaviorSettings,
} from './types.ts';
import { behaviorRevision, InvalidSettingsError, normalizePermalinkSettings, permalinkRevision, presentationRevision, samePermalinks, siteArchiveBases } from './validation.ts';
import { NetworkSettingsRevisionConflictError, SiteBehaviorRevisionConflictError, SitePresentationRevisionConflictError } from './errors.ts';
import { DESIGN_SYSTEM_KEYS, designValueKind, normalizeDesignSystem, parseDesignValue, sourceMap, type SiteDesignSystem, type SiteDesignSystemInput } from './design-system.ts';
import type { LanguageManifest } from '../languages/service.ts';
import { lockPrimaryLocaleAvailability, lockPrimaryLocaleSite, primaryLocaleIsActive } from '../languages/primary-locale.ts';
import type { BlockCatalog, ScopedBlockCatalog } from '../blocks/types.ts';
import { validateWidgetSources } from '../plugins/application-contributions.ts';
import { builtInThemeRegistry, type ThemeRegistry } from '../themes/registry.ts';
import { readThemeLayout, validateThemeLayout, validateThemePlacementAreas, writeThemeLayout } from './theme-layout.ts';
import { currentSiteRequester } from '../auth/current-requester.ts';
import { AuthenticationRequiredError } from '../auth/principal.ts';
import { AdminPolicyForbiddenError } from '../admin-control/errors.ts';
import type { RoleAuthorizationService } from '../roles/service.ts';

export type TransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export class SettingsRepository implements SettingsStore {
  private readonly runTransaction: TransactionRunner;
  private readonly languageManifests: readonly LanguageManifest[];
  private readonly blockCatalog?: ScopedBlockCatalog;
  private readonly themeRegistry: ThemeRegistry;
  private readonly authorization?: Pick<RoleAuthorizationService, 'allowed'>;

  constructor(runTransaction: TransactionRunner = withTransaction, languageManifests: readonly LanguageManifest[] = [], blockCatalog?: ScopedBlockCatalog, themeRegistry = builtInThemeRegistry(), authorization?: Pick<RoleAuthorizationService, 'allowed'>) {
    this.runTransaction = runTransaction;
    this.languageManifests = languageManifests;
    this.blockCatalog = blockCatalog;
    this.themeRegistry = themeRegistry;
    this.authorization = authorization;
  }

  private mutation<T>(tenant: SettingsTenant, scope: 'site' | 'network', operation: (client: PoolClient) => Promise<T>): Promise<T> {
    const base = transactionContext(tenant);
    let expiry = Infinity;
    const assertActive = () => {
      base.assertActive?.(); base.signal?.throwIfAborted();
      if (Date.now() >= expiry) throw new AuthenticationRequiredError();
    };
    return this.runTransaction({ ...base, assertActive }, async (client) => {
      assertActive();
      if (!base.userId || !base.sessionTokenHash) throw new AuthenticationRequiredError();
      // Login fences the user before cleaning sessions; mutations use that order too.
      const { current, context } = await currentSiteRequester(client, tenant, { userId: base.userId }, () => new AdminPolicyForbiddenError());
      const session = await client.query<{ expires_at: Date }>(`SELECT expires_at FROM user_session
        WHERE token_hash = $1 AND user_id = $2::BIGINT AND revoked_at IS NULL AND expires_at > clock_timestamp()
        FOR SHARE`, [base.sessionTokenHash, base.userId]);
      expiry = session.rows[0]?.expires_at?.getTime() ?? 0;
      assertActive();
      const allowed = await this.authorization?.allowed(current,
        { scopeType: scope, networkId: tenant.network_id, ...(scope === 'site' ? { siteId: tenant.site_id } : {}) },
        'core.settings', 'manage', { ...base, ...context }, client);
      if (!allowed) throw new AdminPolicyForbiddenError();
      assertActive();
      const result = await operation(client);
      assertActive();
      return result;
    });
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
    return this.mutation(
      tenant, 'network',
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

  getSite(tenant: SettingsTenant): Promise<StoredSiteSettings> {
    return this.runTransaction(
      transactionContext(tenant),
      async (client) => { await lockSiteRead(client, tenant); return readSiteSettings(client, tenant); },
    );
  }

  getPresentation(tenant: SettingsTenant): Promise<StoredSitePresentation> {
    return this.runTransaction(transactionContext(tenant), async (client) => { await lockSiteRead(client, tenant); return readPresentation(client, tenant); });
  }

  updateSite(tenant: SettingsTenant, input: UpdateSiteSettingsInput): Promise<StoredSiteSettings> {
    return this.mutation(
      tenant, 'site',
      async (client) => {
        // Language hierarchy -> installation/activation -> Site row. Avoid a
        // shared Site row lock followed by an exclusive lock upgrade.
        if (this.languageManifests.length) await lockPrimaryLocaleAvailability(client, tenant.network_id);
        const update = async (catalog?: BlockCatalog) => {
          if (this.languageManifests.length) {
            await lockPrimaryLocaleSite(client, tenant);
            const site = await client.query(`
              SELECT id FROM sites
              WHERE id = $1::BIGINT AND network_id = $2::BIGINT
              FOR UPDATE
            `, [tenant.site_id, tenant.network_id]);
            if (site.rowCount !== 1) throw new Error('Site settings were not found.');
            if (!await primaryLocaleIsActive(client, tenant, input.primary_locale, this.languageManifests)) {
              throw new InvalidSettingsError('The primary Site language must be installed and active.');
            }
          }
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
          if (input.design_system?.logo_asset_id !== null && input.design_system?.logo_asset_id !== undefined) {
            const logo = await client.query<{ valid: boolean }>(`
              SELECT EXISTS (SELECT 1 FROM assets WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND site_id = $3::BIGINT AND status = 'active' AND mime_type LIKE 'image/%') AS valid
            `, [input.design_system.logo_asset_id, tenant.network_id, tenant.site_id]);
            if (!logo.rows[0]?.valid) throw new Error('The logo asset is invalid.');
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
          if (input.design_system) {
            const primary = await client.query<{ is_primary: boolean }>('SELECT is_primary FROM sites WHERE id = $1::BIGINT AND network_id = $2::BIGINT', [tenant.site_id, tenant.network_id]);
            await writeDesignSystem(client, tenant, input.design_system, primary.rows[0]?.is_primary === true);
          }
          if (input.behavior) await writeBehavior(client, tenant, input.behavior);
          if (input.presentation) await writePresentation(client, tenant, input.presentation, catalog, this.themeRegistry);
          return readSiteSettings(client, tenant);
        };
        return input.presentation && this.blockCatalog
          ? this.blockCatalog.withCatalog(tenant, update, { client, siteLock: 'none' })
          : update();
      },
    );
  }

  getPermalinks(tenant: SettingsTenant): Promise<SitePermalinkSettings> {
    return this.runTransaction(transactionContext(tenant), async (client) => { await lockSiteRead(client, tenant); return readPermalinks(client, tenant); });
  }

  updatePermalinks(tenant: SettingsTenant, input: UpdateSitePermalinkSettingsInput): Promise<SitePermalinkSettings> {
    const normalized = normalizePermalinkSettings(input);
    return this.mutation(tenant, 'site', async (client) => {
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

async function readSiteSettings(client: PoolClient, tenant: SettingsTenant): Promise<StoredSiteSettings> {
  const result = await client.query<SiteSettingsRow>(`
    SELECT site.name AS site_title,
           COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key = 'tagline'), '') AS tagline,
           COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key = 'administration_email'), '') AS administration_email,
           COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key = 'phone'), '') AS phone,
           site.status,
           site.default_locale AS primary_locale,
           COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key = 'timezone'), network.default_timezone) AS timezone,
           COALESCE(MAX(setting.value_text) FILTER (WHERE setting.setting_key = 'date_format'), 'F j, Y') AS date_format,
           COALESCE(BOOL_OR(setting.value_boolean) FILTER (WHERE setting.setting_key = 'browser_locale_fallback'), FALSE) AS browser_locale_fallback,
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
  const designSystem = await readDesignSystem(client, tenant);
  const presentation = await readPresentation(client, tenant);
  const behavior = await readBehavior(client, tenant);
  return { ...row, language_paths: languagePaths.rows, ...designSystem, presentation, behavior };
}

type SiteSettingsRow = Omit<SiteSettings, 'language_paths' | 'design_system' | 'design_system_defaults' | 'design_system_overrides' | 'design_system_sources' | 'design_system_is_network_default' | 'presentation' | 'behavior'>;

async function readDesignSystem(client: PoolClient, tenant: SettingsTenant): Promise<{ design_system: SiteDesignSystem; design_system_defaults: SiteDesignSystem; design_system_overrides: SiteDesignSystemInput; design_system_sources: Record<string, 'default' | 'custom'>; design_system_is_network_default: boolean }> {
  const sites = await client.query<{ primary_id: string; primary_icon_asset_id: string | null }>('SELECT id::TEXT AS primary_id, icon_asset_id::TEXT AS primary_icon_asset_id FROM sites WHERE network_id = $1::BIGINT AND is_primary = TRUE', [tenant.network_id]);
  const primaryId = sites.rows[0]?.primary_id;
  if (!primaryId) throw new Error('The Network primary Site was not found.');
  const rows = await client.query<{ site_id: string; setting_key: string; value_kind: string; value_text: string | null; value_integer: string | null; value_decimal: string | null }>(`
    SELECT site_id::TEXT, setting_key, value_kind, value_text, value_integer::TEXT, value_decimal::TEXT
    FROM setting
    WHERE network_id = $1::BIGINT AND site_id IN ($2::BIGINT, $3::BIGINT)
      AND setting_key LIKE 'design.%'
    ORDER BY site_id = $3::BIGINT DESC
  `, [tenant.network_id, primaryId, tenant.site_id]);
  const effectiveResult = await client.query<{ design_system: SiteDesignSystem }>('SELECT effective_site_design_system($1::BIGINT, $2::BIGINT) AS design_system', [tenant.network_id, tenant.site_id]);
  const effective = effectiveResult.rows[0]?.design_system;
  if (!effective) throw new Error('The Site style was not found.');
  const primary = tenant.site_id === primaryId;
  // A NULL scope reads the canonical factory tokens without merging configured Sites.
  const defaultsResult = await client.query<{ design_system: SiteDesignSystem }>(
    'SELECT effective_site_design_system($1::BIGINT, $2::BIGINT) AS design_system', primary ? [null, null] : [tenant.network_id, primaryId]);
  const inherited = defaultsResult.rows[0]?.design_system;
  if (!inherited) throw new Error('The Network default Site style was not found.');
  const defaults = primary ? { ...inherited, logo_asset_id: sites.rows[0]!.primary_icon_asset_id } : inherited;
  const local = Object.fromEntries(DESIGN_SYSTEM_KEYS.map((key) => [key, null])) as SiteDesignSystemInput;
  const overrides = new Set<keyof SiteDesignSystem>();
  for (const row of rows.rows) {
    const key = row.setting_key.slice('design.'.length) as keyof SiteDesignSystem;
    if (!DESIGN_SYSTEM_KEYS.includes(key as typeof DESIGN_SYSTEM_KEYS[number])) continue;
    const raw = row.value_kind === 'integer' ? row.value_integer : row.value_kind === 'decimal' ? row.value_decimal : row.value_text;
    if (raw === null) continue;
    if (tenant.site_id === primaryId || row.site_id === tenant.site_id) {
      overrides.add(key);
      local[key] = parseDesignValue(key, raw) as never;
    }
  }
  if (tenant.site_id === primaryId) {
    for (const key of DESIGN_SYSTEM_KEYS) {
      if (key === 'logo_asset_id' && !overrides.has(key)) continue;
      overrides.add(key);
      local[key] = effective[key] as never;
    }
  }
  return { design_system: effective, design_system_defaults: defaults, design_system_overrides: local, design_system_sources: sourceMap(overrides), design_system_is_network_default: primary };
}

async function writeDesignSystem(client: PoolClient, tenant: SettingsTenant, input: SiteDesignSystemInput, primary: boolean): Promise<void> {
  const normalized = normalizeDesignSystem(input, primary);
  for (const key of DESIGN_SYSTEM_KEYS) {
    const value = normalized[key];
    if (value === null) {
      await client.query('DELETE FROM setting WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND setting_key = $3', [tenant.network_id, tenant.site_id, `design.${key}`]);
      continue;
    }
    const kind = designValueKind(key);
    await client.query(`
      INSERT INTO setting (network_id, site_id, setting_key, value_kind, value_text, value_integer, value_decimal)
      VALUES ($1::BIGINT, $2::BIGINT, $3, $4::meta_value_kind, $5, $6::BIGINT, $7::NUMERIC)
      ON CONFLICT (network_id, site_id, setting_key) DO UPDATE SET value_kind = EXCLUDED.value_kind,
        value_text = EXCLUDED.value_text, value_integer = EXCLUDED.value_integer, value_decimal = EXCLUDED.value_decimal,
        value_boolean = NULL, value_timestamp = NULL, value_json = NULL
    `, [tenant.network_id, tenant.site_id, `design.${key}`, kind, kind === 'text' ? String(value) : null, kind === 'integer' ? value : null, kind === 'decimal' ? value : null]);
  }
}

async function readBehavior(client: PoolClient, tenant: SettingsTenant): Promise<SiteBehaviorSettings> {
  const result = await client.query<Omit<SiteBehaviorSettings, 'revision'>>(`
    SELECT COALESCE(behavior.time_format, 'g:i a') AS time_format,
           COALESCE(behavior.week_starts_on, 1)::INTEGER AS week_starts_on,
           behavior.default_post_category_term_id::TEXT,
           COALESCE(behavior.default_post_format, 'standard') AS default_post_format,
           COALESCE(behavior.posts_per_page, 10)::INTEGER AS posts_per_page,
           COALESCE(behavior.search_engine_visibility, TRUE) AS search_engine_visibility,
           COALESCE(behavior.comments_enabled, TRUE) AS comments_enabled,
           COALESCE(behavior.comment_thread_depth, 5)::INTEGER AS comment_thread_depth
    FROM sites AS site
    LEFT JOIN site_behavior_settings AS behavior
      ON behavior.network_id = site.network_id AND behavior.site_id = site.id
    WHERE site.network_id = $1::BIGINT AND site.id = $2::BIGINT
  `, [tenant.network_id, tenant.site_id]);
  const value = result.rows[0];
  if (!value) throw new Error('Site behavior settings were not found.');
  return { ...value, revision: behaviorRevision(value) };
}

async function writeBehavior(client: PoolClient, tenant: SettingsTenant, input: UpdateSiteBehaviorSettings): Promise<void> {
  const current = await readBehavior(client, tenant);
  if (current.revision !== input.revision) throw new SiteBehaviorRevisionConflictError();
  await client.query(`
    INSERT INTO site_behavior_settings (
      network_id, site_id, time_format, week_starts_on,
      default_post_category_term_id, default_post_format, posts_per_page,
      search_engine_visibility, comments_enabled, comment_thread_depth
    ) VALUES ($1::BIGINT, $2::BIGINT, $3, $4::SMALLINT, $5::BIGINT, $6, $7::SMALLINT, $8::BOOLEAN, $9::BOOLEAN, $10::SMALLINT)
    ON CONFLICT (network_id, site_id) DO UPDATE SET
      time_format = EXCLUDED.time_format,
      week_starts_on = EXCLUDED.week_starts_on,
      default_post_category_term_id = EXCLUDED.default_post_category_term_id,
      default_post_format = EXCLUDED.default_post_format,
      posts_per_page = EXCLUDED.posts_per_page,
      search_engine_visibility = EXCLUDED.search_engine_visibility,
      comments_enabled = EXCLUDED.comments_enabled,
      comment_thread_depth = EXCLUDED.comment_thread_depth
  `, [tenant.network_id, tenant.site_id, input.time_format, input.week_starts_on,
    input.default_post_category_term_id, input.default_post_format, input.posts_per_page,
    input.search_engine_visibility, input.comments_enabled, input.comment_thread_depth]);
}

async function readPresentation(client: PoolClient, tenant: SettingsTenant): Promise<StoredSitePresentation> {
  const result = await client.query<{
    tagline: string;
    homepage_mode: 'latest_posts' | 'page'; homepage_post_id: string | null;
    cover_asset_id: string | null; cover_url: string | null; posts_post_id: string | null;
    privacy_policy_post_id: string | null; posts_per_page: number; category_base: string; tag_base: string;
    homepage_id: string | null; homepage_title: string | null; homepage_slug: string | null; homepage_body_markdown: string | null; homepage_template_key: NonNullable<Post['template_key']> | null;
    posts_id: string | null; posts_title: string | null; posts_slug: string | null; posts_body_markdown: string | null; posts_template_key: NonNullable<Post['template_key']> | null;
    privacy_id: string | null; privacy_title: string | null; privacy_slug: string | null; privacy_body_markdown: string | null; privacy_template_key: NonNullable<Post['template_key']> | null;
  }>(`
    SELECT COALESCE(tagline.value_text, '') AS tagline,
           COALESCE(presentation.homepage_mode, 'latest_posts') AS homepage_mode,
           presentation.homepage_post_id::TEXT,
           presentation.cover_asset_id::TEXT,
           CASE WHEN cover.id IS NULL THEN NULL ELSE '/api/v1/assets/' || cover.id::TEXT || '/content' END AS cover_url,
           presentation.posts_post_id::TEXT,
           presentation.privacy_policy_post_id::TEXT,
           COALESCE(behavior.posts_per_page, 10)::INTEGER AS posts_per_page,
           COALESCE(category_base.value_text, '') AS category_base,
           COALESCE(tag_base.value_text, '') AS tag_base,
           homepage.id::TEXT AS homepage_id, homepage.title AS homepage_title,
           homepage.slug AS homepage_slug, homepage.body_markdown AS homepage_body_markdown,
           homepage.template_key AS homepage_template_key,
           posts_page.id::TEXT AS posts_id, posts_page.title AS posts_title,
           posts_page.slug AS posts_slug, posts_page.body_markdown AS posts_body_markdown,
           posts_page.template_key AS posts_template_key,
           privacy.id::TEXT AS privacy_id, privacy.title AS privacy_title,
           privacy.slug AS privacy_slug, privacy.body_markdown AS privacy_body_markdown,
           privacy.template_key AS privacy_template_key
    FROM sites AS site
    LEFT JOIN setting AS tagline
      ON tagline.network_id = site.network_id AND tagline.site_id = site.id
     AND tagline.setting_key = 'tagline' AND tagline.value_kind = 'text'
    LEFT JOIN site_presentation AS presentation
      ON presentation.network_id = site.network_id AND presentation.site_id = site.id
    LEFT JOIN site_behavior_settings AS behavior
      ON behavior.network_id = site.network_id AND behavior.site_id = site.id
    LEFT JOIN setting AS category_base
      ON category_base.network_id = site.network_id AND category_base.site_id = site.id
     AND category_base.setting_key = 'category_base' AND category_base.value_kind = 'text'
    LEFT JOIN setting AS tag_base
      ON tag_base.network_id = site.network_id AND tag_base.site_id = site.id
     AND tag_base.setting_key = 'tag_base' AND tag_base.value_kind = 'text'
    LEFT JOIN assets AS cover
      ON cover.id = presentation.cover_asset_id AND cover.network_id = presentation.network_id
     AND cover.site_id = presentation.site_id AND cover.status = 'active' AND cover.mime_type LIKE 'image/%'
    LEFT JOIN post AS homepage
      ON homepage.id = presentation.homepage_post_id AND homepage.network_id = presentation.network_id
     AND homepage.site_id = presentation.site_id AND homepage.post_type = 'page' AND homepage.status = 'published'
     AND homepage.visibility = 'public' AND homepage.published_at <= NOW()
    LEFT JOIN post AS posts_page
      ON posts_page.id = presentation.posts_post_id AND posts_page.network_id = presentation.network_id
     AND posts_page.site_id = presentation.site_id AND posts_page.post_type = 'page' AND posts_page.status = 'published'
     AND posts_page.visibility = 'public' AND posts_page.published_at <= NOW()
    LEFT JOIN post AS privacy
      ON privacy.id = presentation.privacy_policy_post_id AND privacy.network_id = presentation.network_id
     AND privacy.site_id = presentation.site_id AND privacy.post_type = 'page' AND privacy.status = 'published'
     AND privacy.visibility = 'public' AND privacy.published_at <= NOW()
    WHERE site.network_id = $1::BIGINT AND site.id = $2::BIGINT
  `, [tenant.network_id, tenant.site_id]);
  const row = result.rows[0];
  if (!row) throw new Error('Site presentation settings were not found.');
  const navigation = await client.query<StoredSitePresentation['navigation_items'][number]>(`
    SELECT item_key, location_id, position, visible
    FROM site_navigation_placement
    WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
    ORDER BY position, item_key
    LIMIT 201
  `, [tenant.network_id, tenant.site_id]);
  const widgets = await client.query<StoredSitePresentation['widgets'][number]>(`
    SELECT placement_id::TEXT, widget_key, sidebar_id, position, visible,
           source_post_id::TEXT, source_client_id
    FROM site_widget_placement
    WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
    ORDER BY sidebar_id, position, placement_id
    LIMIT 101
  `, [tenant.network_id, tenant.site_id]);
  if (navigation.rows.length > 200 || widgets.rows.length > 100) throw new Error('Site presentation settings exceed the supported limit.');
  const value = {
    tagline: row.tagline,
    homepage_mode: row.homepage_mode,
    homepage_post_id: row.homepage_post_id,
    homepage_post: sitePage(row.homepage_id, row.homepage_title, row.homepage_slug, row.homepage_body_markdown, row.homepage_template_key),
    cover_asset_id: row.cover_asset_id,
    cover_url: row.cover_url,
    posts_post_id: row.posts_post_id,
    posts_post: sitePage(row.posts_id, row.posts_title, row.posts_slug, row.posts_body_markdown, row.posts_template_key),
    privacy_policy_post_id: row.privacy_policy_post_id,
    privacy_policy_post: sitePage(row.privacy_id, row.privacy_title, row.privacy_slug, row.privacy_body_markdown, row.privacy_template_key),
    posts_per_page: row.posts_per_page,
    archive_bases: siteArchiveBases(row),
    navigation_items: navigation.rows,
    widgets: widgets.rows,
    theme_layout: await readThemeLayout(client, tenant),
  };
  return { ...value, revision: presentationRevision(value) };
}

function sitePage(id: string | null, title: string | null, slug: string | null, bodyMarkdown: string | null, templateKey: NonNullable<Post['template_key']> | null): StoredSitePresentation['homepage_post'] {
  if (!id) return null;
  if (templateKey == null) throw new Error('The Site Page template was not returned.');
  return { id, title: title ?? '', slug: slug ?? '', body_markdown: bodyMarkdown ?? '', template_key: templateKey };
}

async function writePresentation(client: PoolClient, tenant: SettingsTenant, input: UpdateSitePresentation, catalog: BlockCatalog | undefined, themes: ThemeRegistry): Promise<void> {
  const locked = await client.query('SELECT id FROM sites WHERE network_id = $1::BIGINT AND id = $2::BIGINT FOR UPDATE', [tenant.network_id, tenant.site_id]);
  if (locked.rowCount !== 1) throw new Error('Site presentation settings were not found.');
  const current = await readPresentation(client, tenant);
  if (current.revision !== input.revision) throw new SitePresentationRevisionConflictError();
  validateThemePlacementAreas(current, input);
  if (input.theme_layout) await validateThemeLayout(client, tenant, input.theme_layout, current.theme_layout!, themes);
  await validateWidgetSources(client, tenant, current.widgets, input.widgets, catalog);
  if (input.theme_layout) await writeThemeLayout(client, tenant, input.theme_layout);
  for (const [pageID, previousID, label] of [
    [input.homepage_post_id, current.homepage_post_id, 'homepage'],
    [input.posts_post_id, current.posts_post_id, 'Posts Page'],
    [input.privacy_policy_post_id, current.privacy_policy_post_id, 'Privacy Policy Page'],
  ] as const) {
    if (!pageID) continue;
    // Retain an existing private/scheduled choice for recovery without projecting its content.
    const page = await client.query(`
      SELECT id FROM post
      WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND site_id = $3::BIGINT
        AND post_type = 'page' AND status = 'published'
        AND ($4::BOOLEAN OR (visibility = 'public' AND published_at <= NOW()))
    `, [pageID, tenant.network_id, tenant.site_id, pageID === previousID]);
    if (page.rowCount !== 1) throw new InvalidSettingsError(`Choose a published Page for the ${label}.`);
  }
  if (input.cover_asset_id) {
    const cover = await client.query(`SELECT id FROM assets WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND site_id = $3::BIGINT AND status = 'active' AND mime_type LIKE 'image/%'`, [input.cover_asset_id, tenant.network_id, tenant.site_id]);
    if (cover.rowCount !== 1) throw new InvalidSettingsError('Choose an active image from this Site for the cover.');
  }
  await client.query(`
    INSERT INTO site_presentation (
      network_id, site_id, homepage_mode, homepage_post_id,
      cover_asset_id, posts_post_id, privacy_policy_post_id
    )
    VALUES ($1::BIGINT, $2::BIGINT, $3, $4::BIGINT, $5::BIGINT, $6::BIGINT, $7::BIGINT)
    ON CONFLICT (network_id, site_id) DO UPDATE
    SET homepage_mode = EXCLUDED.homepage_mode,
        homepage_post_id = EXCLUDED.homepage_post_id,
        cover_asset_id = EXCLUDED.cover_asset_id,
        posts_post_id = EXCLUDED.posts_post_id,
        privacy_policy_post_id = EXCLUDED.privacy_policy_post_id
  `, [tenant.network_id, tenant.site_id, input.homepage_mode, input.homepage_post_id,
    input.cover_asset_id, input.posts_post_id, input.privacy_policy_post_id]);
  await client.query('DELETE FROM site_navigation_placement WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT', [tenant.network_id, tenant.site_id]);
  if (input.navigation_items.length > 0) {
    await client.query(`
      INSERT INTO site_navigation_placement (network_id, site_id, item_key, location_id, position, visible)
      SELECT $1::BIGINT, $2::BIGINT, placement.item_key, placement.location_id, placement.position, placement.visible
      FROM UNNEST($3::TEXT[], $4::TEXT[], $5::SMALLINT[], $6::BOOLEAN[])
        AS placement(item_key, location_id, position, visible)
    `, [
      tenant.network_id,
      tenant.site_id,
      input.navigation_items.map((item) => item.item_key),
      input.navigation_items.map((item) => item.location_id),
      input.navigation_items.map((item) => item.position),
      input.navigation_items.map((item) => item.visible),
    ]);
  }
  await client.query('DELETE FROM site_widget_placement WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT', [tenant.network_id, tenant.site_id]);
  if (input.widgets.length > 0) {
    await client.query(`
      INSERT INTO site_widget_placement (network_id, site_id, placement_id, widget_key, sidebar_id, position, visible, source_post_id, source_client_id)
      SELECT $1::BIGINT, $2::BIGINT, placement.placement_id, placement.widget_key, placement.sidebar_id, placement.position, placement.visible, placement.source_post_id, placement.source_client_id
      FROM UNNEST($3::UUID[], $4::TEXT[], $5::TEXT[], $6::SMALLINT[], $7::BOOLEAN[], $8::BIGINT[], $9::TEXT[])
        AS placement(placement_id, widget_key, sidebar_id, position, visible, source_post_id, source_client_id)
    `, [
      tenant.network_id,
      tenant.site_id,
      input.widgets.map((widget) => widget.placement_id),
      input.widgets.map((widget) => widget.widget_key),
      input.widgets.map((widget) => widget.sidebar_id),
      input.widgets.map((widget) => widget.position),
      input.widgets.map((widget) => widget.visible),
      input.widgets.map((widget) => widget.source_post_id),
      input.widgets.map((widget) => widget.source_client_id),
    ]);
  }
}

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
    ...tenant.request_context,
    networkId: tenant.network_id,
    siteId: tenant.site_id,
    platformAdmin: tenant.platform_admin,
    networkAdmin: tenant.network_admin,
    siteAdmin: tenant.site_admin,
  };
}

async function lockSiteRead(client: PoolClient, tenant: SettingsTenant): Promise<void> {
  const site = await client.query('SELECT id FROM sites WHERE network_id = $1::BIGINT AND id = $2::BIGINT FOR SHARE', [tenant.network_id, tenant.site_id]);
  if (site.rowCount !== 1) throw new Error('Site settings were not found.');
}
