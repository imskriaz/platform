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

const MAXIMUM_SOURCE_RESULTS = 200;
const MAXIMUM_SOURCE_FIELDS = 100;
const MAXIMUM_SOURCE_TEXT_LENGTH = 4_000;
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
  if (source.type === 'custom' || source.type === 'entries') {
    return (source.entries ?? []).map((entry) => Object.freeze({ ...entry }));
  }
  if (source.type === 'delegate') return [];
  if (!source.provider_key || !source.query) throw new InvalidFieldSourceError('The field source is incomplete.');
  const request: FieldSourceRequest = {
    resource: source.query.resource,
    ...(options.search === undefined ? {} : { search: options.search }),
    filters: source.query.filters ? structuredClone(source.query.filters) : [],
    ...(source.query.order === undefined ? {} : { order: { ...source.query.order } }),
    limit: Math.min(source.query.limit ?? 50, MAXIMUM_SOURCE_RESULTS),
  };
  const records = await registry.require(source.provider_key).resolve(request, options.signal);
  if (records.length > request.limit) throw new InvalidFieldSourceError('The field source returned too many results.');
  return records.map(validateRecord);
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
