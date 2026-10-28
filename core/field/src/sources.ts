import type {
  FieldDefinition,
  FieldScalarValue,
  FieldSource,
  FieldSourceProvider,
  FieldSourceRecord,
  FieldSourceRequest,
  FieldValue,
  FieldValueMap,
} from './types.ts';
import type { FieldSubmissionAnswer } from './submission.ts';

export type FieldSourcePurpose = 'options' | 'default' | 'suggestions';
export type FieldSourceQueryInput = { revision: string; field_key: string; purpose: FieldSourcePurpose; search?: string; selected?: string; occurrence_path?: readonly string[]; answers?: readonly FieldSubmissionAnswer[] };
export type FieldSourceQueryResult = { revision: string; records: readonly FieldSourceRecord[]; choices: readonly { value: string; label: string }[]; values: Readonly<Record<string, FieldScalarValue>> };

const MAXIMUM_SOURCE_RESULTS = 200;
const MAXIMUM_SOURCE_FIELDS = 100;
const MAXIMUM_SOURCE_TEXT_LENGTH = 4_000;
export const fieldSourceLimits = Object.freeze({ results: MAXIMUM_SOURCE_RESULTS, staticResults: 500, bytes: 256 * 1024, search: 160, timeout: 5_000,
  concurrency: 4, pending: 64, lookups: 64, materializationBytes: 1_000_000 });
const providerKeyPattern = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;

export class InvalidFieldSourceError extends Error {}

export class FieldSourceProviderRegistry {
  private readonly providers: ReadonlyMap<string, FieldSourceProvider>;

  constructor(providers: readonly FieldSourceProvider[]) {
    const entries = new Map<string, FieldSourceProvider>();
    for (const provider of providers) {
      if (!providerKeyPattern.test(provider.key) || entries.has(provider.key)) {
        throw new InvalidFieldSourceError('The field source provider registry is invalid.');
      }
      entries.set(provider.key, provider);
    }
    this.providers = entries;
  }

  require(key: string): FieldSourceProvider {
    const provider = this.providers.get(key);
    if (!provider) throw new InvalidFieldSourceError('The field source provider is unavailable.');
    return provider;
  }
}

export async function resolveFieldSourceRecords(
  source: FieldSource,
  registry: FieldSourceProviderRegistry,
  options: { search?: string; signal?: AbortSignal } = {},
): Promise<readonly FieldSourceRecord[]> {
  if (source.enabled === false) return [];
  options.signal?.throwIfAborted();
  if (options.search !== undefined && (typeof options.search !== 'string' || options.search.length > fieldSourceLimits.search)) invalid();
  if (source.type === 'custom' || source.type === 'entries') {
    const records = validateFieldSourceRecords(source.entries ?? [], fieldSourceLimits.staticResults);
    const search = options.search?.toLocaleLowerCase();
    return search ? records.filter((record) => typeof record.label === 'string' && record.label.toLocaleLowerCase().includes(search)) : records;
  }
  if (source.type === 'delegate') return [];
  if (!source.provider_key || !source.query) throw new InvalidFieldSourceError('The field source is incomplete.');
  const limit = source.query.limit ?? 50;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAXIMUM_SOURCE_RESULTS || !providerKeyPattern.test(source.query.resource)
    || !providerKeyPattern.test(source.query.value_field) || !providerKeyPattern.test(source.query.label_field)
    || (source.query.filters?.length ?? 0) > 20) invalid();
  if (source.query.order && (!providerKeyPattern.test(source.query.order.field) || !['asc', 'desc'].includes(source.query.order.direction))) invalid();
  for (const filter of source.query.filters ?? []) {
    if (!providerKeyPattern.test(filter.field) || !['equals', 'not_equals', 'contains', 'not_contains', 'starts_with', 'ends_with', 'greater_than', 'greater_than_or_equal', 'less_than', 'less_than_or_equal', 'is_empty', 'is_not_empty', 'in', 'not_in'].includes(filter.operator)
      || !(Array.isArray(filter.value) ? filter.value.length <= 100 && filter.value.every(isScalar) : isScalar(filter.value))) invalid();
  }
  const request: FieldSourceRequest = {
    resource: source.query.resource,
    ...(options.search === undefined ? {} : { search: options.search }),
    filters: source.query.filters ? structuredClone(source.query.filters) : [],
    ...(source.query.order === undefined ? {} : { order: { ...source.query.order } }),
    limit,
  };
  const signal = options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(fieldSourceLimits.timeout)]) : AbortSignal.timeout(fieldSourceLimits.timeout);
  signal.throwIfAborted();
  let onAbort: (() => void) | undefined;
  try {
    const records = await Promise.race([
      registry.require(source.provider_key).resolve(request, signal),
      new Promise<never>((_resolve, reject) => { onAbort = () => reject(signal.reason); signal.addEventListener('abort', onAbort, { once: true }); }),
    ]);
    signal.throwIfAborted();
    return validateFieldSourceRecords(records, request.limit);
  } finally { if (onAbort) signal.removeEventListener('abort', onAbort); }
}

export function validateFieldSourceRecords(value: unknown, limit = MAXIMUM_SOURCE_RESULTS): readonly FieldSourceRecord[] {
  if (!Array.isArray(value) || value.length > limit) invalid();
  let bytes: number;
  try { bytes = new TextEncoder().encode(JSON.stringify(value)).byteLength; } catch { invalid(); }
  if (bytes > fieldSourceLimits.bytes) invalid();
  return value.map(validateRecord);
}

export function validateFieldAutoFillValues(value: unknown, allowedTargetKeys: ReadonlySet<string>): Readonly<Record<string, FieldScalarValue>> {
  const record = validateRecord(value as FieldSourceRecord);
  if (Object.keys(record).some((key) => !allowedTargetKeys.has(key))) invalid();
  if (new TextEncoder().encode(JSON.stringify(record)).byteLength > fieldSourceLimits.bytes) invalid();
  return record;
}

export function defaultValueForField(
  field: FieldDefinition,
  values: FieldValueMap = {},
  records: readonly FieldSourceRecord[] = [],
): FieldValue | undefined {
  const source = field.default;
  if (!source || source.enabled === false) return undefined;
  if (source.type === 'custom' && source.value !== undefined) return structuredClone(source.value);
  if (source.type === 'delegate') {
    const value = source.delegate_field_key === undefined ? undefined : values[source.delegate_field_key];
    return value === undefined ? undefined : structuredClone(value);
  }
  if (source.type === 'custom' || source.type === 'entries') return source.entries?.[0]?.value;
  const valueField = source.query?.value_field;
  return valueField === undefined ? undefined : records[0]?.[valueField];
}

export function autoFillValuesForField(
  field: FieldDefinition,
  record: FieldSourceRecord,
  allowedTargetKeys: ReadonlySet<string>,
): Readonly<Record<string, FieldScalarValue>> {
  const suggestion = field.suggestions;
  if (!suggestion?.enabled || suggestion.source.enabled === false || suggestion.mode !== 'auto_fill') return {};
  const values: Record<string, FieldScalarValue> = {};
  for (const mapping of suggestion.mappings) {
    if (mapping.enabled === false) continue;
    if (!allowedTargetKeys.has(mapping.target_field_key)) {
      throw new InvalidFieldSourceError('The auto-fill target is unavailable.');
    }
    const value = record[mapping.source_field];
    if (value !== undefined) values[mapping.target_field_key] = value;
  }
  return values;
}

function validateRecord(value: FieldSourceRecord): FieldSourceRecord {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid();
  const entries = Object.entries(value);
  if (entries.length > MAXIMUM_SOURCE_FIELDS) invalid();
  const record: Record<string, FieldScalarValue> = {};
  for (const [key, item] of entries) {
    if (!providerKeyPattern.test(key) || !isScalar(item)) invalid();
    record[key] = item;
  }
  return Object.freeze(record);
}

function isScalar(value: unknown): value is FieldScalarValue {
  return value === null
    || (typeof value === 'string' && [...value].length <= MAXIMUM_SOURCE_TEXT_LENGTH)
    || typeof value === 'boolean'
    || (typeof value === 'number' && Number.isFinite(value));
}

function invalid(): never {
  throw new InvalidFieldSourceError('The field source returned an invalid result.');
}
