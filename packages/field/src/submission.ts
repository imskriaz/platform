import { resolveConditionImpacts } from './conditions.ts';
import { resolveEffectiveFieldState } from './effective-state.ts';
import { defaultValueForField } from './sources.ts';
import type {
  FieldAudienceContext,
  FieldDefinition,
  FieldSourceRecord,
  FieldSource,
  FieldValue,
  FieldValueKind,
  FieldValueMap,
  FieldSchemaDefinition,
} from './types.ts';
import { flattenFields } from './schema.ts';

const MAXIMUM_ANSWERS = 500;
const MAXIMUM_PAYLOAD_BYTES = 256 * 1024;
const MAXIMUM_TEXT_LENGTH = 4_000;
const MAXIMUM_TEXTAREA_LENGTH = 16_000;
const MAXIMUM_OPTION_LENGTH = 500;
const MAXIMUM_CHECKBOX_VALUES = 100;
const POSTGRESQL_BIGINT_MINIMUM = BigInt('-9223372036854775808');
const POSTGRESQL_BIGINT_MAXIMUM = BigInt('9223372036854775807');
const FIELD_KEY_PATTERN = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const EMPTY_VALUE = Symbol('empty submission value');

export type FieldSubmissionAnswer = {
  field_key: string;
  value: unknown;
};

export type NormalizedFieldSubmissionValue = string | boolean | string[];

export type NormalizedFieldSubmissionAnswer = {
  field_id?: string;
  field_key: string;
  value_kind: FieldValueKind;
  value: NormalizedFieldSubmissionValue;
};

export type FieldSubmissionIssueCode =
  | 'duplicate_field'
  | 'invalid_answer'
  | 'invalid_value'
  | 'missing_required'
  | 'read_only_field'
  | 'unknown_field'
  | 'unsupported_field';

export type FieldSubmissionIssue = {
  code: FieldSubmissionIssueCode;
  field_key?: string;
};

export type FieldSubmissionOptions = {
  audience?: FieldAudienceContext;
  default_records?: Readonly<Record<string, readonly FieldSourceRecord[]>>;
};

export class InvalidFieldSubmissionError extends Error {
  readonly issues: readonly FieldSubmissionIssue[];

  constructor(issues: readonly FieldSubmissionIssue[]) {
    super('The field submission is invalid.');
    this.name = 'InvalidFieldSubmissionError';
    this.issues = Object.freeze(issues.map((issue) => Object.freeze({ ...issue })));
  }
}

export function processFieldSubmission(
  schema: FieldSchemaDefinition,
  answersValue: unknown,
  options: FieldSubmissionOptions = {},
): NormalizedFieldSubmissionAnswer[] {
  const fields = flattenFields(schema.groups);
  assertPayloadBound(answersValue);
  const answers = readAnswers(answersValue);
  const issues: FieldSubmissionIssue[] = [];
  const fieldsByKey = new Map<string, FieldDefinition>();

  for (const field of fields) {
    if (fieldsByKey.has(field.key)) {
      issues.push({ code: 'unsupported_field', field_key: field.key });
      continue;
    }
    fieldsByKey.set(field.key, field);
    if (!supportedDefinition(field)) {
      issues.push({ code: 'unsupported_field', field_key: field.key });
    }
  }

  const suppliedKeys = new Set<string>();
  const invalidKeys = new Set<string>();
  const normalizedByKey = new Map<string, NormalizedFieldSubmissionAnswer>();
  const conditionValues: Record<string, FieldValue | undefined> = {};

  for (const answer of answers) {
    if (!answer) {
      issues.push({ code: 'invalid_answer' });
      continue;
    }
    const fieldKey = answer.field_key;
    if (suppliedKeys.has(fieldKey)) {
      issues.push({ code: 'duplicate_field', field_key: fieldKey });
      invalidKeys.add(fieldKey);
      continue;
    }
    suppliedKeys.add(fieldKey);
    const field = fieldsByKey.get(fieldKey);
    if (!field) {
      issues.push({ code: 'unknown_field', field_key: fieldKey });
      continue;
    }
    if (!supportedDefinition(field)) continue;
    try {
      const value = normalizeValue(field, answer.value);
      if (value === EMPTY_VALUE) continue;
      const normalized = {
        ...(field.id === undefined ? {} : { field_id: field.id }),
        field_key: field.key,
        value_kind: field.value_kind,
        value,
      } satisfies NormalizedFieldSubmissionAnswer;
      normalizedByKey.set(field.key, normalized);
      conditionValues[field.key] = value;
    } catch {
      issues.push({ code: 'invalid_value', field_key: field.key });
      invalidKeys.add(field.key);
    }
  }

  applyDefaults(fields, normalizedByKey, conditionValues, invalidKeys, issues, options.default_records ?? {});
  applyConditionalRules(
    fields,
    suppliedKeys,
    invalidKeys,
    normalizedByKey,
    conditionValues,
    issues,
    options.audience,
  );
  if (issues.length > 0) throw new InvalidFieldSubmissionError(issues);

  return fields.flatMap((field) => {
    const answer = normalizedByKey.get(field.key);
    return answer ? [answer] : [];
  });
}

export function assertFieldSubmissionSchemaSupported(
  schema: FieldSchemaDefinition,
): void {
  const fields = flattenFields(schema.groups);
  const issues: FieldSubmissionIssue[] = [];
  const seen = new Set<string>();
  for (const field of fields) {
    if (seen.has(field.key) || !supportedDefinition(field)) {
      issues.push({ code: 'unsupported_field', field_key: field.key });
    }
    seen.add(field.key);
  }
  if (fields.length === 0) issues.push({ code: 'unsupported_field' });
  if (issues.length > 0) throw new InvalidFieldSubmissionError(issues);
}

function readAnswers(value: unknown): Array<FieldSubmissionAnswer | undefined> {
  if (!Array.isArray(value) || value.length > MAXIMUM_ANSWERS) {
    throw new InvalidFieldSubmissionError([{ code: 'invalid_answer' }]);
  }
  return value.map((answer) => {
    if (!isRecord(answer) || !exactKeys(answer, ['field_key', 'value'])) return undefined;
    if (
      typeof answer.field_key !== 'string'
      || answer.field_key.length > 100
      || !FIELD_KEY_PATTERN.test(answer.field_key)
      || !Object.hasOwn(answer, 'value')
    ) {
      return undefined;
    }
    return { field_key: answer.field_key, value: answer.value };
  });
}

function supportedDefinition(field: FieldDefinition): boolean {
  if (field.input.password) return false;
  if (field.input.moderation) return false;
  if (dynamicSource(field.options) || dynamicSource(field.default)) return false;

  switch (field.field_type) {
    case 'text':
    case 'textarea':
    case 'email':
    case 'phone':
    case 'url':
      return field.value_kind === 'text' && field.options === undefined;
    case 'number':
      return (field.value_kind === 'integer' || field.value_kind === 'decimal')
        && field.options === undefined;
    case 'date':
    case 'datetime':
      return field.value_kind === 'timestamp' && field.options === undefined;
    case 'select':
    case 'radio':
      return field.value_kind === 'text' && staticOptions(field.options) !== undefined;
    case 'checkbox':
      return field.value_kind === 'json' && staticOptions(field.options) !== undefined;
    case 'toggle':
      return field.value_kind === 'boolean' && field.options === undefined;
    case 'file':
    case 'hidden':
    case 'password':
      return false;
  }
}

function dynamicSource(source: FieldSource | null | undefined): boolean {
  return source !== undefined
    && source !== null
    && !['custom', 'entries'].includes(source.type);
}

function staticOptions(source: FieldSource | undefined): ReadonlySet<string> | undefined {
  if (!source || !['custom', 'entries'].includes(source.type) || !source.entries) return undefined;
  return new Set(source.entries.map((entry) => entry.value));
}

function normalizeValue(
  field: FieldDefinition,
  rawValue: unknown,
): NormalizedFieldSubmissionValue | typeof EMPTY_VALUE {
  if (rawValue === null || rawValue === undefined || rawValue === '') return EMPTY_VALUE;
  switch (field.field_type) {
    case 'text': return normalizedText(rawValue, MAXIMUM_TEXT_LENGTH);
    case 'textarea': return normalizedTextarea(rawValue);
    case 'email': return normalizedEmail(rawValue);
    case 'phone': return normalizedPhone(rawValue);
    case 'url': return normalizedURL(rawValue);
    case 'number': return field.value_kind === 'integer'
      ? normalizedInteger(rawValue)
      : normalizedDecimal(rawValue);
    case 'date': return normalizedDate(rawValue);
    case 'datetime': return normalizedDateTime(rawValue);
    case 'select':
    case 'radio': return normalizedOption(field, rawValue);
    case 'checkbox': {
      const values = normalizedCheckbox(field, rawValue);
      return values.length > 0 ? values : EMPTY_VALUE;
    }
    case 'toggle': return normalizedBoolean(rawValue);
    case 'file':
    case 'hidden':
    case 'password': throw new TypeError('Unsupported field type.');
  }
}

function normalizedText(value: unknown, maximum: number): string {
  if (typeof value !== 'string') throw new TypeError('Expected text.');
  const normalized = value.normalize('NFC').trim();
  if (!normalized || [...normalized].length > maximum) throw new TypeError('Invalid text length.');
  return normalized;
}

function normalizedTextarea(value: unknown): string {
  const normalized = normalizedText(value, MAXIMUM_TEXTAREA_LENGTH).replaceAll('\r\n', '\n').replaceAll('\r', '\n');
  if ([...normalized].length > MAXIMUM_TEXTAREA_LENGTH) throw new TypeError('Invalid textarea length.');
  return normalized;
}

function normalizedEmail(value: unknown): string {
  const normalized = normalizedText(value, 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(normalized)) throw new TypeError('Invalid email.');
  return normalized;
}

function normalizedPhone(value: unknown): string {
  const normalized = normalizedText(value, 16);
  if (!/^\+[1-9][0-9]{1,14}$/u.test(normalized)) throw new TypeError('Invalid phone.');
  return normalized;
}

function normalizedURL(value: unknown): string {
  const normalized = normalizedText(value, 2_048);
  let url: URL;
  try {
    url = new URL(normalized);
  } catch {
    throw new TypeError('Invalid URL.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new TypeError('Invalid URL.');
  }
  return url.toString();
}

function normalizedInteger(value: unknown): string {
  const candidate = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value;
  if (typeof candidate !== 'string' || !/^-?[0-9]+$/u.test(candidate)) {
    throw new TypeError('Invalid integer.');
  }
  const parsed = BigInt(candidate);
  if (parsed < POSTGRESQL_BIGINT_MINIMUM || parsed > POSTGRESQL_BIGINT_MAXIMUM) {
    throw new TypeError('Integer exceeds PostgreSQL bounds.');
  }
  return parsed.toString();
}

function normalizedDecimal(value: unknown): string {
  const candidate = typeof value === 'number' && Number.isFinite(value) ? String(value) : value;
  if (typeof candidate !== 'string' || !/^-?[0-9]+(?:\.[0-9]+)?$/u.test(candidate)) {
    throw new TypeError('Invalid decimal.');
  }
  const unsigned = candidate.startsWith('-') ? candidate.slice(1) : candidate;
  const [integer = '', fraction = ''] = unsigned.split('.');
  if (integer.length + fraction.length > 38 || fraction.length > 12) {
    throw new TypeError('Decimal exceeds submission bounds.');
  }
  const normalizedIntegerPart = integer.replace(/^0+(?=[0-9])/u, '');
  const normalizedFraction = fraction.replace(/0+$/u, '');
  const magnitude = normalizedFraction
    ? `${normalizedIntegerPart}.${normalizedFraction}`
    : normalizedIntegerPart;
  return candidate.startsWith('-') && magnitude !== '0' ? `-${magnitude}` : magnitude;
}

function normalizedDate(value: unknown): string {
  const candidate = normalizedText(value, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(candidate);
  if (!match) throw new TypeError('Invalid date.');
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1_000) throw new TypeError('Invalid date.');
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year
    || parsed.getUTCMonth() !== month - 1
    || parsed.getUTCDate() !== day
  ) {
    throw new TypeError('Invalid date.');
  }
  return parsed.toISOString();
}

function normalizedDateTime(value: unknown): string {
  const candidate = normalizedText(value, 40);
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/u.exec(candidate);
  if (!match) {
    throw new TypeError('Invalid datetime.');
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? '0');
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (
    year < 1_000
    || month < 1
    || month > 12
    || day < 1
    || day > daysInMonth
    || hour > 23
    || minute > 59
    || second > 59
  ) {
    throw new TypeError('Invalid datetime.');
  }
  const parsed = new Date(candidate);
  if (Number.isNaN(parsed.valueOf())) throw new TypeError('Invalid datetime.');
  return parsed.toISOString();
}

function normalizedOption(field: FieldDefinition, value: unknown): string {
  const candidate = normalizedText(value, MAXIMUM_OPTION_LENGTH);
  if (!staticOptions(field.options)?.has(candidate)) throw new TypeError('Unknown option.');
  return candidate;
}

function normalizedCheckbox(field: FieldDefinition, value: unknown): string[] {
  if (!Array.isArray(value)) throw new TypeError('Expected option list.');
  if (value.length === 0) return [];
  if (value.length > MAXIMUM_CHECKBOX_VALUES) throw new TypeError('Too many options.');
  const allowed = staticOptions(field.options);
  const unique = new Set<string>();
  for (const item of value) {
    const normalized = normalizedText(item, MAXIMUM_OPTION_LENGTH);
    if (!allowed?.has(normalized) || unique.has(normalized)) throw new TypeError('Invalid option list.');
    unique.add(normalized);
  }
  return [...unique];
}

function normalizedBoolean(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new TypeError('Expected boolean.');
  return value;
}

function applyConditionalRules(
  fields: readonly FieldDefinition[],
  suppliedKeys: ReadonlySet<string>,
  invalidKeys: Set<string>,
  normalizedByKey: Map<string, NormalizedFieldSubmissionAnswer>,
  values: Record<string, FieldValue | undefined>,
  issues: FieldSubmissionIssue[],
  audience: FieldAudienceContext | undefined,
): void {
  for (const field of fields) {
    if (!supportedDefinition(field)) continue;
    const valueImpact = resolveConditionImpacts(field.conditions, values)
      .some((impact) => impact.setting === 'display.value');
    const state = resolveEffectiveFieldState(field, values, audience);
    const effectiveValue = state.value;
    if (effectiveValue === undefined) delete values[field.key];
    else values[field.key] = structuredClone(effectiveValue);
    const supplied = suppliedKeys.has(field.key);
    if (!state.visible || state.access === 'hidden' || state.access === 'redacted') {
      normalizedByKey.delete(field.key);
      if (supplied) {
        issues.push({ code: 'read_only_field', field_key: field.key });
      }
      continue;
    }
    if (state.access !== 'editable' || state.field.input.read_only) {
      normalizedByKey.delete(field.key);
      if (supplied) issues.push({ code: 'read_only_field', field_key: field.key });
      continue;
    }
    if (effectiveValue !== undefined && (!supplied || valueImpact)) {
      try {
        const normalized = normalizeValue(field, effectiveValue);
        if (normalized !== EMPTY_VALUE) {
          normalizedByKey.set(field.key, normalizedAnswer(field, normalized));
        }
        else normalizedByKey.delete(field.key);
      } catch {
        invalidKeys.add(field.key);
        issues.push({ code: 'invalid_value', field_key: field.key });
      }
    }
    if (state.field.input.required && !normalizedByKey.has(field.key) && !invalidKeys.has(field.key)) {
      issues.push({ code: 'missing_required', field_key: field.key });
    }
  }
}

function applyDefaults(
  fields: readonly FieldDefinition[],
  normalizedByKey: Map<string, NormalizedFieldSubmissionAnswer>,
  values: Record<string, FieldValue | undefined>,
  invalidKeys: Set<string>,
  issues: FieldSubmissionIssue[],
  records: Readonly<Record<string, readonly FieldSourceRecord[]>>,
): void {
  for (const field of fields) {
    if (!supportedDefinition(field) || normalizedByKey.has(field.key)) continue;
    const raw = defaultValueForField(field, values, records[field.key] ?? []);
    if (raw === undefined) continue;
    try {
      const normalized = normalizeValue(field, raw);
      if (normalized === EMPTY_VALUE) continue;
      normalizedByKey.set(field.key, normalizedAnswer(field, normalized));
      values[field.key] = normalized;
    } catch {
      invalidKeys.add(field.key);
      issues.push({ code: 'invalid_value', field_key: field.key });
    }
  }
}

function normalizedAnswer(
  field: FieldDefinition,
  value: NormalizedFieldSubmissionValue,
): NormalizedFieldSubmissionAnswer {
  return {
    ...(field.id === undefined ? {} : { field_id: field.id }),
    field_key: field.key,
    value_kind: field.value_kind,
    value,
  };
}

function assertPayloadBound(value: unknown): void {
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    throw new InvalidFieldSubmissionError([{ code: 'invalid_answer' }]);
  }
  if (new TextEncoder().encode(serialized).byteLength > MAXIMUM_PAYLOAD_BYTES) {
    throw new InvalidFieldSubmissionError([{ code: 'invalid_answer' }]);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value);
  return actual.length === keys.length && actual.every((key) => keys.includes(key));
}
