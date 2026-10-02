import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { validatePluginSettingValues, validPluginActivationGeneration, validPluginText, type PluginApplication, type PluginScalar, type LanguageManifest } from '@platform/extensions';
import type { PluginApplicationSettings, MutatePluginApplicationSettingInput } from '@platform/api-client';
import { lockPrimaryLocaleAvailability, lockPrimaryLocaleSite, primaryLocaleIsActive } from '../languages/primary-locale.ts';
import { withTransaction } from '../../database/pool.ts';
import type { AdminRequestContext, AdminScope } from '../admin-control/types.ts';
import type { PluginActivationRepository } from './activation.ts';
import type { PluginManifest, PluginTransactionRunner } from './types.ts';
import { lockActiveSite } from '../tenancy/active-site-lock.ts';

export type PluginSettingsSnapshot = Readonly<PluginApplicationSettings>;
export class PluginApplicationConflictError extends Error {}
export class PluginApplicationUnavailableError extends Error {}
export class PluginApplicationForbiddenError extends Error {}
export class PluginSettingCapacityError extends Error {}

export interface PluginApplicationSettingsStore {
  read(manifest: PluginManifest, context: AdminRequestContext, signal?: AbortSignal, locale?: string): Promise<PluginSettingsSnapshot>;
  replace(manifest: PluginManifest, context: AdminRequestContext, revision: string, values: unknown, signal?: AbortSignal): Promise<PluginSettingsSnapshot>;
  mutateField(manifest: PluginManifest, context: AdminRequestContext, fieldKey: string, input: MutatePluginApplicationSettingInput, signal?: AbortSignal): Promise<PluginSettingsSnapshot>;
}

export class PostgreSQLPluginApplicationSettings implements PluginApplicationSettingsStore {
  readonly #activation: PluginActivationRepository;
  readonly #runTransaction: PluginTransactionRunner;
  readonly #languages: () => readonly LanguageManifest[];
  constructor(activation: PluginActivationRepository, runTransaction: PluginTransactionRunner = withTransaction,
    languages: () => readonly LanguageManifest[] = () => []) {
    this.#activation = activation;
    this.#runTransaction = runTransaction;
    this.#languages = languages;
  }
  read(manifest: PluginManifest, context: AdminRequestContext, signal?: AbortSignal, locale?: string): Promise<PluginSettingsSnapshot> {
    signal?.throwIfAborted();
    if (locale !== undefined && !/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(locale)) throw new TypeError('The settings locale is invalid.');
    return this.#runTransaction({ ...transaction(context), ...(signal ? { signal } : {}) }, async (client) => {
      if (locale !== undefined) {
        await lockPrimaryLocaleAvailability(client, context.tenant.network_id);
        await lockPrimaryLocaleSite(client, context.tenant);
        if (!(await primaryLocaleIsActive(client, context.tenant, locale, this.#languages()))) throw new PluginApplicationUnavailableError();
      }
      await installationLock(client, manifest.key);
      await this.#enabled(manifest, context, client);
      return readPluginApplicationSettings(client, manifest, context, locale);
    });
  }
  replace(manifest: PluginManifest, context: AdminRequestContext, expected: string, values: unknown, signal?: AbortSignal): Promise<PluginSettingsSnapshot> {
    signal?.throwIfAborted();
    if (!manifest.application) throw new PluginApplicationUnavailableError();
    const candidate = validatePluginSettingValues(manifest.application.settings, values);
    if (typeof expected !== 'string' || !/^[a-f0-9]{64}$/u.test(expected)) throw new TypeError('The settings revision is invalid.');
    return this.#runTransaction({ ...transaction(context), ...(signal ? { signal } : {}) }, async (client) => {
      const hasText = manifest.application!.settings.some(({ kind }) => kind === 'text');
      if (hasText) {
        if (!context.tenant.network_id || !context.tenant.site_id) throw new PluginApplicationUnavailableError();
        await lockPrimaryLocaleAvailability(client, context.tenant.network_id);
        await lockPrimaryLocaleSite(client, context.tenant);
      }
      await installationLock(client, manifest.key);
      await this.#enabled(manifest, context, client);
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `plugin-settings:${context.tenant.network_id}:${context.tenant.site_id}:${manifest.key}`,
      ]);
      const current = await readPluginApplicationSettings(client, manifest, context);
      if (current.revision !== expected) {
        if (JSON.stringify(current.values) === JSON.stringify(candidate)) return current;
        throw new PluginApplicationConflictError();
      }
      const changed = manifest.application!.settings.filter(({ key }) => candidate[key] !== current.values[key]);
      const primaryLocale = changed.some(({ kind }) => kind === 'text')
        ? await activeSettingPrimaryLocale(client, context, this.#languages()) : null;
      for (const setting of changed) {
        signal?.throwIfAborted();
        const written = await client.query(`
          INSERT INTO setting (network_id, site_id, setting_key, value_kind, value_integer, value_boolean, value_text, primary_locale)
          VALUES ($1::BIGINT, $2::BIGINT, $3, $4::meta_value_kind, $5::BIGINT, $6::BOOLEAN, $7, $8)
          ON CONFLICT (network_id, site_id, setting_key) DO UPDATE
          SET value_kind = EXCLUDED.value_kind, value_integer = EXCLUDED.value_integer,
              value_boolean = EXCLUDED.value_boolean, value_text = EXCLUDED.value_text, value_decimal = NULL,
              value_timestamp = NULL, value_json = NULL,
              primary_locale = CASE WHEN setting.value_kind = 'text' THEN setting.primary_locale ELSE EXCLUDED.primary_locale END
          WHERE EXCLUDED.value_kind <> 'text' OR setting.primary_locale = EXCLUDED.primary_locale`, [
          context.tenant.network_id, context.tenant.site_id, settingKey(manifest.key, setting.key),
          setting.kind,
          setting.kind === 'integer' ? candidate[setting.key] : null,
          setting.kind === 'boolean' ? candidate[setting.key] : null,
          setting.kind === 'text' ? candidate[setting.key] : null,
          setting.kind === 'text' ? primaryLocale : null,
        ]);
        if (written.rowCount !== 1) throw new PluginApplicationConflictError();
      }
      signal?.throwIfAborted();
      return readPluginApplicationSettings(client, manifest, context);
    });
  }
  mutateField(manifest: PluginManifest, context: AdminRequestContext, fieldKey: string, input: MutatePluginApplicationSettingInput, signal?: AbortSignal): Promise<PluginSettingsSnapshot> {
    signal?.throwIfAborted();
    if (!manifest.application || !context.tenant.network_id || !context.tenant.site_id) throw new PluginApplicationUnavailableError();
    const field = manifest.application.settings.find(({ key }) => key === fieldKey);
    if (!field) throw new PluginApplicationUnavailableError();
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== 4
      || Object.keys(input).some((key) => !['revision', 'locale', 'action', 'value'].includes(key))
      || typeof input.revision !== 'string' || !/^[a-f0-9]{64}$/u.test(input.revision)
      || input.locale !== null && (typeof input.locale !== 'string' || !/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(input.locale))
      || input.action !== 'override' && input.action !== 'reset'
      || input.action === 'reset' && input.value !== null
      || input.locale !== null && field.kind !== 'text') throw new TypeError('The Setting command is invalid.');
    if (input.action === 'override') validatePluginSettingValues([field], { [fieldKey]: input.value });
    const locale = input.locale ?? undefined;
    return this.#runTransaction({ ...transaction(context), ...(signal ? { signal } : {}) }, async (client) => {
      if (field.kind === 'text') {
        await lockPrimaryLocaleAvailability(client, context.tenant.network_id);
        await lockPrimaryLocaleSite(client, context.tenant);
        if (locale !== undefined && !(await primaryLocaleIsActive(client, context.tenant, locale, this.#languages()))) throw new PluginApplicationUnavailableError();
      }
      await installationLock(client, manifest.key);
      await this.#enabled(manifest, context, client);
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `plugin-settings:${context.tenant.network_id}:${context.tenant.site_id}:${manifest.key}`,
      ]);
      const current = await readPluginApplicationSettings(client, manifest, context, locale);
      if (current.revision !== input.revision) throw new PluginApplicationConflictError();
      if (input.action === 'override') validatePluginSettingValues(manifest.application!.settings, { ...current.values, [fieldKey]: input.value });
      const local = (await client.query<{ id: string; primary_locale: string | null; value_kind: string }>(`
        SELECT id::TEXT, primary_locale, value_kind FROM setting
        WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND setting_key=$3 FOR UPDATE`,
      [context.tenant.network_id, context.tenant.site_id, settingKey(manifest.key, fieldKey)])).rows;
      if (local.length > 1 || local[0] && (!validPluginActivationGeneration(local[0].id) || local[0].value_kind !== field.kind)) throw new PluginApplicationUnavailableError();
      const row = local[0];
      if (Boolean(row) !== (current.fields[fieldKey]?.source === 'site')) throw new PluginApplicationUnavailableError();
      if (locale !== undefined) {
        // A translation is a child of this exact local resource. Never clone an
        // inherited primary or write to its Platform/Network parent.
        if (!row || current.fields[fieldKey]?.source !== 'site') throw new PluginApplicationConflictError();
        if (row.primary_locale === locale) throw new TypeError('Use the primary Setting view to edit this language.');
        signal?.throwIfAborted();
        if (input.action === 'reset') {
          await client.query('DELETE FROM setting_text_translation WHERE setting_id=$1::BIGINT AND locale=$2', [row.id, locale]);
        } else {
          try {
            await client.query(`INSERT INTO setting_text_translation (setting_id, locale, value_text) VALUES ($1::BIGINT, $2, $3)
              ON CONFLICT (setting_id, locale) DO UPDATE SET value_text=EXCLUDED.value_text
              WHERE setting_text_translation.value_text IS DISTINCT FROM EXCLUDED.value_text`, [row.id, locale, input.value]);
          } catch (error) {
            if (error && typeof error === 'object' && 'code' in error && error.code === '54000') throw new PluginSettingCapacityError('The Setting language capacity is full.', { cause: error });
            throw error;
          }
        }
      } else if (input.action === 'reset') {
        signal?.throwIfAborted();
        if (row) await client.query('DELETE FROM setting WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT',
          [row.id, context.tenant.network_id, context.tenant.site_id]);
      } else {
        const primary = field.kind === 'text' ? row ? row.primary_locale : await activeSettingPrimaryLocale(client, context, this.#languages()) : null;
        if (field.kind === 'text' && (typeof primary !== 'string'
          || row && !(await primaryLocaleIsActive(client, context.tenant, primary, this.#languages())))) throw new PluginApplicationUnavailableError();
        // Equal inherited values still create an explicit override. Equal local
        // values avoid unnecessary revisions and preserve existing children.
        if (!row || current.values[fieldKey] !== input.value) {
          signal?.throwIfAborted();
          const written = await client.query(`INSERT INTO setting
            (network_id, site_id, setting_key, value_kind, value_integer, value_boolean, value_text, primary_locale)
            VALUES ($1::BIGINT, $2::BIGINT, $3, $4::meta_value_kind, $5::BIGINT, $6::BOOLEAN, $7, $8)
            ON CONFLICT (network_id, site_id, setting_key) DO UPDATE SET
              value_integer=EXCLUDED.value_integer, value_boolean=EXCLUDED.value_boolean, value_text=EXCLUDED.value_text
            WHERE setting.value_kind=EXCLUDED.value_kind AND setting.primary_locale IS NOT DISTINCT FROM EXCLUDED.primary_locale`,
          [context.tenant.network_id, context.tenant.site_id, settingKey(manifest.key, fieldKey), field.kind,
            field.kind === 'integer' ? input.value : null, field.kind === 'boolean' ? input.value : null,
            field.kind === 'text' ? input.value : null, primary]);
          if (written.rowCount !== 1) throw new PluginApplicationConflictError();
        }
      }
      signal?.throwIfAborted();
      return readPluginApplicationSettings(client, manifest, context, locale);
    });
  }
  async #enabled(manifest: PluginManifest, context: AdminRequestContext, client: PoolClient) {
    const available = await client.query<{ available: boolean }>('SELECT plugin_application_generation($1, $2) IS NOT NULL AS available', [manifest.key, manifest.version]);
    if (!manifest.application || !context.tenant.network_id || !context.tenant.site_id
      || available.rows[0]?.available !== true
      || !(await this.#activation.enabled(siteScope(context), manifest, client))) throw new PluginApplicationUnavailableError();
  }
}

async function activeSettingPrimaryLocale(client: PoolClient, context: AdminRequestContext, languages: readonly LanguageManifest[]): Promise<string> {
  if (!(await lockActiveSite(client, context.tenant, context.transactionContext?.signal))) throw new PluginApplicationUnavailableError();
  const site = (await client.query<{ locale: string }>(`SELECT site.default_locale AS locale
    FROM sites site WHERE site.id = $1::BIGINT AND site.network_id = $2::BIGINT`, [context.tenant.site_id, context.tenant.network_id])).rows;
  if (site.length !== 1 || !/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(site[0]!.locale)
    || !(await primaryLocaleIsActive(client, context.tenant, site[0]!.locale, languages))) throw new PluginApplicationUnavailableError();
  return site[0]!.locale;
}

function installationLock(client: PoolClient, key: string) {
  return client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`plugin-installation:${key}`]);
}

function settingKey(owner: string, key: string): string { return `plugin.${owner}.setting.${key}`; }
export type PluginSettingRevisionSource = Readonly<{ fieldKey: string; id: string; revision: string;
  networkId: string | null; siteId: string | null; primaryLocale: string | null; translationLocale: string | null }>;
export function pluginSettingsRevision(manifest: PluginManifest, application: PluginApplication, values: Readonly<Record<string, PluginScalar>>,
  sources: Readonly<{ networkId: string; siteId: string; generation: string; locale: string | null; sitePrimaryLocale: string | null; fields: readonly PluginSettingRevisionSource[] }>): string {
  return createHash('sha256').update(JSON.stringify({ version: manifest.version, application, values, sources })).digest('hex');
}
type PluginSettingSourceRow = { setting_key: string; setting_id: string; setting_revision: string;
  source_network_id: string | null; source_site_id: string | null; primary_locale: string | null;
  value_kind: string; value_text: string | null; value_integer: string | null; value_boolean: boolean | null;
  translation_locale: string | null; translation_value_text: string | null };
/** The host caller holds the owning installation transaction lock across the
 * generation and signed-source reads. No child or HTTP caller supplies it. */
export async function readPluginApplicationSettings(client: PoolClient, manifest: PluginManifest, context: AdminRequestContext, locale?: string): Promise<PluginSettingsSnapshot> {
  if (locale !== undefined && !/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(locale)) throw new TypeError('The settings locale is invalid.');
  const application = manifest.application;
  if (!application || !context.tenant.network_id || !context.tenant.site_id) throw new PluginApplicationUnavailableError();
  const fields = application.settings;
  const generations = await client.query<{ generation: string | null }>(
    'SELECT plugin_application_generation($1, $2) AS generation', [manifest.key, manifest.version]);
  const generation = generations.rows[0]?.generation;
  if (generations.rows.length !== 1 || !validPluginActivationGeneration(generation)) throw new PluginApplicationUnavailableError();
  let sitePrimaryLocale: string | null = null;
  if (fields.some(({ kind }) => kind === 'text')) {
    const sites = (await client.query<{ locale: string }>(`SELECT site.default_locale AS locale FROM sites site
      JOIN networks network ON network.id = site.network_id WHERE site.id = $1::BIGINT AND site.network_id = $2::BIGINT
        AND site.status IN ('public', 'private') AND network.status = 'active'`, [context.tenant.site_id, context.tenant.network_id])).rows;
    if (sites.length !== 1 || typeof sites[0]!.locale !== 'string' || !/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(sites[0]!.locale)) throw new PluginApplicationUnavailableError();
    sitePrimaryLocale = sites[0]!.locale;
  }
  const identity = { networkId: context.tenant.network_id, siteId: context.tenant.site_id, generation,
    locale: locale ?? null, sitePrimaryLocale, fields: [] as PluginSettingRevisionSource[] };
  const states: PluginApplicationSettings['fields'] = {};
  if (!fields.length) return Object.freeze({ revision: pluginSettingsRevision(manifest, application, {}, identity),
    values: Object.freeze({}), locale: locale ?? null, primary_locale: sitePrimaryLocale, fields: Object.freeze(states) });
  const keys = fields.map(({ key }) => settingKey(manifest.key, key));
  const rows = await client.query<PluginSettingSourceRow>(`
    SELECT setting_key, setting_id, setting_revision, source_network_id, source_site_id, primary_locale,
      value_kind, value_text, value_integer, value_boolean, translation_locale, translation_value_text
    FROM effective_plugin_setting_sources($1::BIGINT, $2::BIGINT, $3, $4, $5::TEXT[], $6) LIMIT $7`,
  [context.tenant.network_id, context.tenant.site_id, manifest.key, manifest.version, fields.map(({ key }) => key), locale ?? null, fields.length + 1]);
  if (rows.rows.length > fields.length || new Set(rows.rows.map(({ setting_key }) => setting_key)).size !== rows.rows.length
    || rows.rows.some((row) => !keys.includes(row.setting_key) || !/^[1-9]\d{0,18}$/u.test(row.setting_id)
      || !/^[1-9]\d{0,18}$/u.test(row.setting_revision)
      || row.source_network_id !== null && (typeof row.source_network_id !== 'string' || !/^[1-9]\d{0,18}$/u.test(row.source_network_id))
      || row.source_site_id !== null && (row.source_network_id !== context.tenant.network_id || row.source_site_id !== context.tenant.site_id)
      || !((row.translation_locale === null && row.translation_value_text === null)
        || locale !== undefined && row.translation_locale === locale && row.translation_locale !== row.primary_locale
          && typeof row.translation_value_text === 'string'))) throw new PluginApplicationUnavailableError();
  const stored = new Map(rows.rows.map((row) => [row.setting_key, row]));
  const values: Record<string, PluginScalar> = {};
  for (const field of fields) {
    const row = stored.get(settingKey(manifest.key, field.key));
    if (!row) {
      values[field.key] = field.default;
      states[field.key] = Object.freeze({ source: 'default', primary_locale: null,
        translation_state: field.kind !== 'text' ? 'none' : locale === undefined || locale === sitePrimaryLocale ? 'primary' : 'missing' });
    }
    else {
      if (row.value_kind !== field.kind || (field.kind === 'text'
        ? typeof row.primary_locale !== 'string' || !/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(row.primary_locale)
        : row.primary_locale !== null || row.translation_locale !== null || row.translation_value_text !== null)) throw new PluginApplicationUnavailableError();
      if (field.kind === 'integer' && (typeof row.value_integer !== 'string' || !/^-?(?:0|[1-9]\d*)$/u.test(row.value_integer))
        || field.kind === 'boolean' && typeof row.value_boolean !== 'boolean') throw new PluginApplicationUnavailableError();
      if (field.kind === 'text' && (!validPluginText(row.value_text, field.maxLength)
        || row.translation_value_text !== null && !validPluginText(row.translation_value_text, field.maxLength))) throw new PluginApplicationUnavailableError();
      const translated = field.kind === 'text' && row.translation_locale !== null;
      values[field.key] = field.kind === 'text' ? translated ? row.translation_value_text! : row.value_text!
        : field.kind === 'integer' ? Number(row.value_integer) : row.value_boolean!;
      states[field.key] = Object.freeze({ source: row.source_site_id !== null ? 'site' : row.source_network_id !== null ? 'network' : 'platform',
        primary_locale: row.primary_locale, translation_state: field.kind !== 'text' ? 'none'
          : locale === undefined || locale === row.primary_locale ? 'primary' : translated ? 'saved' : 'missing' });
      identity.fields.push({ fieldKey: field.key, id: row.setting_id, revision: row.setting_revision,
        networkId: row.source_network_id, siteId: row.source_site_id, primaryLocale: row.primary_locale, translationLocale: row.translation_locale });
    }
  }
  let valid: Readonly<Record<string, PluginScalar>>;
  try { valid = validatePluginSettingValues(fields, values); }
  catch (error) { throw new PluginApplicationUnavailableError('The stored Plugin settings are invalid.', { cause: error }); }
  return Object.freeze({ revision: pluginSettingsRevision(manifest, application, valid, identity), values: valid,
    locale: locale ?? null, primary_locale: sitePrimaryLocale, fields: Object.freeze(states) });
}
export function siteScope(context: AdminRequestContext): AdminScope {
  return { scopeType: 'site', networkId: context.tenant.network_id, siteId: context.tenant.site_id };
}
function transaction(context: AdminRequestContext) {
  // This host-owned repository runs only after the application service ACL or
  // an invocation-generation fence. The capability is restricted by these
  // typed statements to one trusted Site and the signed owner's setting keys.
  return { ...context.transactionContext, networkId: context.tenant.network_id, siteId: context.tenant.site_id,
    userId: context.actor.userId, platformAdmin: context.actor.platformAdmin ?? false,
    networkAdmin: context.actor.networkAdmin ?? false, siteAdmin: true };
}
