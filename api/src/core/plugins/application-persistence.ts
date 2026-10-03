import type { PoolClient } from 'pg';
import { isDeepStrictEqual } from 'node:util';
import { pluginPersistenceTables, validatePluginRecord, PLUGIN_PERSISTENCE_LIMITS, type PluginTable, type PluginRecordSnapshot,
  type PluginHostService, type LanguageManifest, validPluginCommandIdentity, validPluginText } from '@platform/extensions';
import type { AdminRequestContext } from '../admin-control/types.ts';
import type { PluginManifest } from './types.ts';
import { PluginApplicationConflictError, PluginApplicationForbiddenError, PluginApplicationUnavailableError } from './application-settings.ts';
import { primaryLocaleIsActive } from '../languages/primary-locale.ts';
import { derivePluginRecordIdentity } from './application-command-identity.ts';
import type { PluginOperationEvidence } from './operation-command-ledger.ts';

export const PLUGIN_RECORD_DEFAULTS = Object.freeze({ capacity: 10_000, responseBytes: 512 * 1024 });
export function pluginRecordConfiguration(env: NodeJS.ProcessEnv = process.env) {
  const capacity = env.PLUGIN_RECORD_CAPACITY === undefined ? PLUGIN_RECORD_DEFAULTS.capacity : Number(env.PLUGIN_RECORD_CAPACITY);
  if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 1_000_000) throw new TypeError('PLUGIN_RECORD_CAPACITY is invalid.');
  return Object.freeze({ capacity, responseBytes: PLUGIN_RECORD_DEFAULTS.responseBytes });
}
export class PluginRecordCapacityError extends Error { readonly retryable = true; }
export type PluginRecordOperation = Extract<PluginHostService, `plugin.records.${string}`>;
export type PluginRecordInput = Readonly<{ tableKey: string; id?: string; revision?: string; values?: unknown;
  locale?: string; fields?: readonly string[]; afterId?: string; limit?: number; fieldKey?: string; value?: string }>;
const REVISION = /^[1-9][0-9]{0,15}$/u;
const LOCALE = /^[a-z]{2,3}(?:-[A-Z]{2})?$/u;
const INPUT_KEYS: Readonly<Record<PluginRecordOperation, readonly string[]>> = Object.freeze({
  'plugin.records.list': ['tableKey', 'locale', 'fields', 'afterId', 'limit'],
  'plugin.records.get': ['tableKey', 'id', 'locale'],
  'plugin.records.create': ['tableKey', 'values'],
  'plugin.records.replace': ['tableKey', 'id', 'revision', 'values'],
  'plugin.records.delete': ['tableKey', 'id', 'revision'],
  'plugin.records.translate': ['tableKey', 'id', 'revision', 'locale', 'fieldKey', 'value'],
  'plugin.records.reset': ['tableKey', 'id', 'revision', 'locale', 'fieldKey'],
});
export function pluginRecordInput(service: PluginRecordOperation, value: unknown, commandIdentity?: string): PluginRecordInput {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.hasOwn(INPUT_KEYS, service)) throw new TypeError('The record input is invalid.');
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some((key) => !INPUT_KEYS[service].includes(key)) || typeof input.tableKey !== 'string'
    || input.tableKey.trim() !== input.tableKey || input.tableKey.length > PLUGIN_PERSISTENCE_LIMITS.nameLength
    || !/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/u.test(input.tableKey)) throw new TypeError('The record input is invalid.');
  if (service === 'plugin.records.create') {
    if (!validPluginCommandIdentity(commandIdentity)) throw new TypeError('The trusted record identity is invalid.');
  } else if (service !== 'plugin.records.list' && !validPluginCommandIdentity(input.id)) throw new TypeError('The record identity is invalid.');
  if (['plugin.records.replace', 'plugin.records.delete', 'plugin.records.translate', 'plugin.records.reset'].includes(service)
    && (typeof input.revision !== 'string' || input.revision.trim() !== input.revision || !REVISION.test(input.revision) || !Number.isSafeInteger(Number(input.revision)))) throw new TypeError('The record revision is invalid.');
  if (input.locale !== undefined && (typeof input.locale !== 'string' || input.locale.trim() !== input.locale || !LOCALE.test(input.locale))) throw new TypeError('The record locale is invalid.');
  if (service === 'plugin.records.translate' || service === 'plugin.records.reset') {
    if (input.locale === undefined || typeof input.fieldKey !== 'string'
      || (service === 'plugin.records.translate' && typeof input.value !== 'string')) throw new TypeError('The record translation is invalid.');
  }
  if (input.afterId !== undefined && !validPluginCommandIdentity(input.afterId)) throw new TypeError('The page cursor is invalid.');
  if (input.limit !== undefined && (!Number.isSafeInteger(input.limit) || Number(input.limit) < 1 || Number(input.limit) > PLUGIN_PERSISTENCE_LIMITS.pageSize)) throw new TypeError('The page size is invalid.');
  if (input.fields !== undefined && (!Array.isArray(input.fields) || input.fields.length > PLUGIN_PERSISTENCE_LIMITS.columns
    || input.fields.some((field) => typeof field !== 'string') || new Set(input.fields).size !== input.fields.length)) throw new TypeError('The record projection is invalid.');
  return { ...input, ...(service === 'plugin.records.create' ? { id: commandIdentity } : {}) } as PluginRecordInput;
}

type RecordRow = { id: string; revision: string; primary_locale: string; deleted_at: Date | null; values: Record<string, string | number | boolean>; translated: Record<string, string> | null };
/** All calls run within the broker's generation/activation/capability-fenced
 * transaction. The executor never accepts physical identifiers or tenant input. */
export class PluginRecordRepository {
  readonly configuration: ReturnType<typeof pluginRecordConfiguration>;
  constructor(environment: NodeJS.ProcessEnv = process.env) { this.configuration = pluginRecordConfiguration(environment); }
  table(manifest: PluginManifest, key: string): PluginTable {
    const table = manifest.persistence && pluginPersistenceTables(manifest.persistence).find((table) => table.key === key);
    if (!table) throw new PluginApplicationUnavailableError();
    return table;
  }
  async witness(client: PoolClient, manifest: PluginManifest, context: AdminRequestContext,
    tableKey: string, id: string): Promise<PluginOperationEvidence['records'][number]> {
    const table = this.table(manifest, tableKey);
    if (!validPluginCommandIdentity(id)) throw new TypeError('The record identity is invalid.');
    const schema = (await client.query<{ schema_name: string }>('SELECT plugin_schema_name($1) AS schema_name', [manifest.key])).rows[0]?.schema_name;
    if (!schema || !/^plugin_[a-f0-9]{56}$/u.test(schema)) throw new PluginApplicationUnavailableError();
    const row = (await client.query<{ revision: string; deleted: boolean }>(
      `SELECT revision::TEXT, deleted_at IS NOT NULL AS deleted FROM ${quoted(schema)}.${quoted(table.key)}
       WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND id=$3::UUID
       ${table.scope === 'user' ? 'AND user_id=$4::BIGINT' : ''} FOR SHARE`,
      [context.tenant.network_id, context.tenant.site_id, id, ...(table.scope === 'user' ? [context.actor.userId] : [])])).rows[0];
    return { tableKey, id, revision: row?.revision ?? null, deleted: row?.deleted ?? true };
  }
  async execute(client: PoolClient, manifest: PluginManifest, context: AdminRequestContext, service: PluginRecordOperation,
    input: PluginRecordInput, languageManifests: readonly LanguageManifest[], signal?: AbortSignal): Promise<unknown> {
    signal?.throwIfAborted();
    const table = this.table(manifest, input.tableKey);
    if (table.scope === 'user' && !context.actor.userId) throw new PluginApplicationForbiddenError();
    if (service === 'plugin.records.create') input = { ...input, id: derivePluginRecordIdentity(manifest.key, table.key,
      context.tenant.network_id, context.tenant.site_id, table.scope === 'user' ? context.actor.userId : null, input.id!) };
    const schema = (await client.query<{ schema_name: string }>('SELECT plugin_schema_name($1) AS schema_name', [manifest.key])).rows[0]?.schema_name;
    if (!schema || !/^plugin_[a-f0-9]{56}$/u.test(schema)) throw new PluginApplicationUnavailableError();
    const relation = `${quoted(schema)}.${quoted(table.key)}`;
    const translationRelation = `${quoted(schema)}.${quoted(`${table.key}_translations`)}`;
    const scope = [context.tenant.network_id, context.tenant.site_id, ...(table.scope === 'user' ? [context.actor.userId] : [])];
    const parameter = (offset: number) => `$${scope.length + offset}`;
    const predicate = 'record.network_id = $1::BIGINT AND record.site_id = $2::BIGINT'
      + (table.scope === 'user' ? ' AND record.user_id = $3::BIGINT' : '');
    if (input.locale && !(await primaryLocaleIsActive(client, context.tenant, input.locale, languageManifests))) throw new PluginApplicationUnavailableError();
    const columns = input.fields === undefined ? table.columns : input.fields.map((key) => {
      const column = table.columns.find((column) => column.key === key); if (!column) throw new TypeError('The record projection is invalid.'); return column;
    });
    const projection = columns.length ? `jsonb_build_object(${columns.map(({ key }) => `${literal(key)}, record.${quoted(key)}`).join(', ')})` : "'{}'::JSONB";
    const select = `SELECT record.id::TEXT, record.revision::TEXT, record.primary_locale, record.deleted_at, ${projection} AS values,
      translated.values AS translated FROM ${relation} record LEFT JOIN LATERAL (
        SELECT jsonb_object_agg(field_key, value) AS values FROM ${translationRelation}
        WHERE record_id = record.id AND network_id = record.network_id AND site_id = record.site_id
          AND locale = COALESCE(${parameter(1)}::TEXT, record.primary_locale)
      ) translated ON TRUE WHERE ${predicate}`;
    const read = async (id: string, locale = input.locale) => {
      const row = (await client.query<RecordRow>(`${select} AND record.deleted_at IS NULL AND record.id = ${parameter(2)}::UUID`, [...scope, locale ?? null, id])).rows[0];
      if (!row) throw new PluginApplicationUnavailableError();
      return snapshot(row, table, locale);
    };
    if (service === 'plugin.records.list') {
      // The bound includes worst-case JSON escapes, names and translation state.
      const maximumRowBytes = 2048 + columns.reduce((size, column) => size + (column.kind === 'text' ? column.maxLength * 6 : 64), 0);
      const limit = Math.min(input.limit ?? 20, Math.max(1, Math.floor(this.configuration.responseBytes / maximumRowBytes)));
      const rows = (await client.query<RecordRow>(`${select} AND record.deleted_at IS NULL AND record.id > ${parameter(2)}::UUID ORDER BY record.id LIMIT ${parameter(3)}`,
        [...scope, input.locale ?? null, input.afterId ?? '00000000-0000-0000-0000-000000000000', limit + 1])).rows;
      return boundedResult({ items: rows.slice(0, limit).map((row) => snapshot(row, table, input.locale)),
        next_after_id: rows.length > limit ? rows[limit - 1]!.id : null }, this.configuration.responseBytes);
    }
    if (service === 'plugin.records.get') return boundedResult(await read(input.id!), this.configuration.responseBytes);
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`plugin-records:${manifest.key}:${context.tenant.site_id}:${table.key}`]);
    signal?.throwIfAborted();
    const existing = (await client.query<RecordRow>(`${select} AND record.id = ${parameter(2)}::UUID FOR UPDATE OF record`, [...scope, input.locale ?? null, input.id])).rows[0];
    if (existing?.deleted_at) {
      if (service === 'plugin.records.delete') return { deleted: true };
      throw new PluginApplicationConflictError();
    }
    if (service === 'plugin.records.create') {
      const values = validatePluginRecord(table, input.values);
      if (existing) {
        if (!isDeepStrictEqual(existing.values, { ...values }) || existing.revision !== '1') throw new PluginApplicationConflictError();
        return boundedResult(snapshot(existing, table), this.configuration.responseBytes);
      }
      const capacity = await client.query<{ full: boolean }>(`SELECT EXISTS (
        SELECT 1 FROM ${relation} record WHERE ${predicate} OFFSET ${parameter(1)} LIMIT 1) AS full`,
        [...scope, this.configuration.capacity - 1]);
      if (capacity.rows[0]?.full) throw new PluginRecordCapacityError();
      const site = (await client.query<{ default_locale: string }>('SELECT default_locale FROM sites WHERE id = $1::BIGINT AND network_id = $2::BIGINT', [scope[1], scope[0]])).rows[0];
      if (!site || !(await primaryLocaleIsActive(client, context.tenant, site.default_locale, languageManifests))) throw new PluginApplicationUnavailableError();
      const keys = table.columns.map(({ key }) => key);
      await client.query(`INSERT INTO ${relation} (id, network_id, site_id, user_id, primary_locale, ${keys.map(quoted).join(', ')})
        VALUES ($1::UUID, $2::BIGINT, $3::BIGINT, $4::BIGINT, $5::TEXT, ${keys.map((_, index) => `$${index + 6}`).join(', ')})`,
        [input.id, context.tenant.network_id, context.tenant.site_id, table.scope === 'user' ? context.actor.userId : null, site.default_locale, ...keys.map((key) => values[key])]);
      signal?.throwIfAborted();
      return boundedResult(await read(input.id!), this.configuration.responseBytes);
    }
    if (!existing) {
      if (service === 'plugin.records.delete') return { deleted: true };
      throw new PluginApplicationUnavailableError();
    }
    if (service === 'plugin.records.replace') {
      const values = validatePluginRecord(table, input.values);
      if (existing.revision !== input.revision) {
        if (Number(existing.revision) !== Number(input.revision) + 1 || !isDeepStrictEqual(existing.values, { ...values })) throw new PluginApplicationConflictError();
        return boundedResult(snapshot(existing, table), this.configuration.responseBytes);
      }
      if (isDeepStrictEqual(existing.values, { ...values })) return boundedResult(snapshot(existing, table), this.configuration.responseBytes);
      const keys = table.columns.map(({ key }) => key);
      await client.query(`UPDATE ${relation} record SET ${keys.map((key, index) => `${quoted(key)} = ${parameter(index + 3)}`).join(', ')}, revision = revision + 1, updated_at = NOW()
        WHERE ${predicate} AND id = ${parameter(1)}::UUID AND revision = ${parameter(2)}::BIGINT`, [...scope, input.id, input.revision, ...keys.map((key) => values[key])]);
    } else if (service === 'plugin.records.delete') {
      if (existing.revision !== input.revision) throw new PluginApplicationConflictError();
      await client.query(`DELETE FROM ${translationRelation} WHERE record_id = $1::UUID`, [input.id]);
      await client.query(`UPDATE ${relation} record SET ${table.columns.map(({ key }) => `${quoted(key)} = DEFAULT`).join(', ')},
        deleted_at = NOW(), updated_at = NOW(), revision = revision + 1
        WHERE ${predicate} AND id = ${parameter(1)}::UUID AND revision = ${parameter(2)}::BIGINT`, [...scope, input.id, input.revision]);
      signal?.throwIfAborted(); return { deleted: true };
    } else {
      const column = table.columns.find(({ key }) => key === input.fieldKey);
      if (!column || column.kind !== 'text' || !column.translatable || input.locale === existing.primary_locale) throw new TypeError('The record translation is invalid.');
      const saved = existing.translated?.[input.fieldKey!];
      if (service === 'plugin.records.translate' && !validPluginText(input.value, column.maxLength)) throw new TypeError('The translated value is invalid.');
      const same = service === 'plugin.records.reset' ? saved === undefined : saved === input.value;
      if (existing.revision !== input.revision) {
        if (!same || Number(existing.revision) !== Number(input.revision) + 1) throw new PluginApplicationConflictError();
      } else if (!same) {
        if (service === 'plugin.records.reset') await client.query(`DELETE FROM ${translationRelation} WHERE record_id = $1::UUID AND field_key = $2 AND locale = $3`, [input.id, input.fieldKey, input.locale]);
        else await client.query(`INSERT INTO ${translationRelation} (record_id, field_key, locale, value, network_id, site_id, user_id)
          VALUES ($1::UUID, $2, $3, $4, $5::BIGINT, $6::BIGINT, $7::BIGINT)
          ON CONFLICT (record_id, locale, field_key) DO UPDATE SET value = EXCLUDED.value`, [input.id, input.fieldKey, input.locale, input.value,
            context.tenant.network_id, context.tenant.site_id, table.scope === 'user' ? context.actor.userId : null]);
        await client.query(`UPDATE ${relation} record SET revision = revision + 1, updated_at = NOW() WHERE ${predicate} AND id = ${parameter(1)}::UUID AND revision = ${parameter(2)}::BIGINT`, [...scope, input.id, input.revision]);
      }
    }
    signal?.throwIfAborted();
    return boundedResult(await read(input.id!), this.configuration.responseBytes);
  }
}

function quoted(value: string) { return `"${value.replaceAll('"', '""')}"`; }
function literal(value: string) { return `'${value.replaceAll("'", "''")}'`; }
function snapshot(row: RecordRow, table: PluginTable, locale = row.primary_locale): PluginRecordSnapshot {
  const values = { ...row.values }; const translation_state: Record<string, 'primary' | 'saved' | 'missing'> = {};
  for (const column of table.columns) if (column.kind === 'text' && column.translatable && Object.hasOwn(values, column.key)) {
    if (locale === row.primary_locale) translation_state[column.key] = 'primary';
    else if (row.translated && Object.hasOwn(row.translated, column.key)) { values[column.key] = row.translated[column.key]!; translation_state[column.key] = 'saved'; }
    else translation_state[column.key] = 'missing';
  }
  return { id: row.id, revision: row.revision, primary_locale: row.primary_locale, locale, values, translation_state };
}
function boundedResult<T>(value: T, maximum: number): T {
  if (Buffer.byteLength(JSON.stringify(value)) > maximum) throw new PluginApplicationUnavailableError();
  return value;
}
