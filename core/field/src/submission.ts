import { fieldConditionValueKinds, resolveConditionImpacts } from './conditions.ts';
import { resolveEffectiveFieldState } from './effective-state.ts';
import { defaultValueForField } from './sources.ts';
import { monthValueBounds, normalizedMonth, validMonthDefault } from './month.ts';
import { normalizedDecimal, normalizedInteger } from './numeric.ts';
import { fieldMaskSupported, normalizeFieldMaskValue } from './mask.ts';
import { isFieldContractCompatible } from './schema.ts';
import type {
  FieldAudienceContext,
  FieldDefinition,
  FieldGroupDefinition,
  FieldSourceRecord,
  FieldSource,
  FieldValue,
  FieldValueKind,
  FieldSchemaDefinition,
} from './types.ts';

const MAXIMUM_ANSWERS = 500;
const MAXIMUM_PAYLOAD_BYTES = 256 * 1024;
const MAXIMUM_TEXT_LENGTH = 4_000;
const MAXIMUM_TEXTAREA_LENGTH = 16_000;
const MAXIMUM_OPTION_LENGTH = 500;
const MAXIMUM_CHECKBOX_VALUES = 100;
export const fieldSubmissionLimits = Object.freeze({
  checkboxValues: MAXIMUM_CHECKBOX_VALUES,
  ...monthValueBounds,
});
const FIELD_KEY_PATTERN = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const FILE_COMMAND_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const MAXIMUM_OCCURRENCE_DEPTH = 4;
const EMPTY_VALUE = Symbol('empty submission value');

export type FieldSubmissionAnswer = {
  field_key: string;
  occurrence_path: string[];
  value: unknown;
};

export type NormalizedFieldSubmissionValue = string | boolean | string[];

export type NormalizedFieldSubmissionAnswer = {
  field_id?: string;
  field_key: string;
  occurrence_path: string[];
  value_kind: FieldValueKind;
  value: NormalizedFieldSubmissionValue;
};

export type FieldSubmissionIssueCode =
  | 'duplicate_field'
  | 'invalid_answer'
  | 'invalid_repeat'
  | 'invalid_value'
  | 'missing_required'
  | 'read_only_field'
  | 'unknown_field'
  | 'unsupported_field';

export type FieldSubmissionIssue = {
  code: FieldSubmissionIssueCode;
  field_key?: string;
  occurrence_path?: readonly string[];
};

type RepeatedGroup = {
  group: FieldGroupDefinition;
  ancestors: readonly RepeatedGroup[];
};

type SubmissionField = {
  field: FieldDefinition;
  repeatedGroups: readonly RepeatedGroup[];
};

export type FieldSubmissionOptions = {
  /** The owning consumer must verify private attachment scope and lifecycle. */
  capabilities?: { files?: true; edit_locks?: true; dynamic_sources?: true; suggestions?: true };
  persisted?: FieldSubmissionPersistedState;
  /** Owning adapters prove these choice sets were resolved, including no results. */
  resolved_options?: ReadonlySet<string>;
  audience?: FieldAudienceContext;
  default_records?: Readonly<Record<string, readonly FieldSourceRecord[]>>;
  /** Preserve type/visibility checks while allowing an incomplete draft. */
  partial?: boolean;
};

export type FieldSubmissionPersistedState = {
  now: number;
  first_saved: Readonly<Record<string, number>>;
  answers: readonly NormalizedFieldSubmissionAnswer[];
};

export function fieldValueLockIdentity(fieldId: string, occurrencePath: readonly string[]): string {
  return JSON.stringify([fieldId, occurrencePath]);
}

export function isFieldValueLocked(field: FieldDefinition, path: readonly string[], persisted?: FieldSubmissionPersistedState): boolean {
  if (!persisted || !field.id || field.input.edit_lock === 'none') return false;
  const first = persisted.first_saved[fieldValueLockIdentity(field.id, path)];
  if (first === undefined) return false;
  if (!Number.isFinite(first) || !Number.isFinite(persisted.now)) throw new TypeError('Invalid field lock clock.');
  return field.input.edit_lock === 'after_first_save'
    || persisted.now >= first + (field.input.edit_lock_seconds ?? 0) * 1_000;
}

export class InvalidFieldSubmissionError extends Error {
  readonly issues: readonly FieldSubmissionIssue[];

  constructor(issues: readonly FieldSubmissionIssue[]) {
    super('The field submission is invalid.');
    this.name = 'InvalidFieldSubmissionError';
    this.issues = Object.freeze(issues.map((issue) => Object.freeze({ ...issue })));
  }
}

export function assertFieldSubmissionAnswers(value: unknown): asserts value is FieldSubmissionAnswer[] {
  assertPayloadBound(value);
  if (readAnswers(value).some((answer) => !answer)) throw new InvalidFieldSubmissionError([{ code: 'invalid_answer' }]);
}

export function processFieldSubmission(
  schema: FieldSchemaDefinition,
  answersValue: unknown,
  options: FieldSubmissionOptions = {},
): NormalizedFieldSubmissionAnswer[] {
  const submissionFields = collectSubmissionFields(schema.groups);
  const fields = submissionFields.map(({ field }) => field);
  if (options.persisted) options = { ...options, persisted: { ...options.persisted, answers: options.persisted.answers.filter((answer) => {
    const current = submissionFields.find(({ field }) => field.key === answer.field_key && field.id === answer.field_id && field.value_kind === answer.value_kind);
    return current && answer.occurrence_path.length === occurrenceDepth(current);
  }) } };
  assertPayloadBound(answersValue);
  const answers = readAnswers(answersValue);
  const issues: FieldSubmissionIssue[] = [];
  const fieldsByKey = new Map<string, SubmissionField>();

  for (const submissionField of submissionFields) {
    const { field } = submissionField;
    if (fieldsByKey.has(field.key)) {
      issues.push({ code: 'unsupported_field', field_key: field.key });
      continue;
    }
    fieldsByKey.set(field.key, submissionField);
    if (!supportedDefinition(field, options) || occurrenceDepth(submissionField) > MAXIMUM_OCCURRENCE_DEPTH) {
      issues.push({ code: 'unsupported_field', field_key: field.key });
    }
  }
  for (const submissionField of submissionFields) {
    if (!conditionReferencesSupported(submissionField, fieldsByKey)) {
      issues.push({ code: 'unsupported_field', field_key: submissionField.field.key });
    }
  }
  validateRepeatDefinitions(schema.groups, issues);

  const suppliedIdentities = new Set<string>();
  const suppliedPaths = new Map<string, string[][]>();
  const invalidIdentities = new Set<string>();
  const normalizedByIdentity = new Map<string, NormalizedFieldSubmissionAnswer>();

  for (const answer of answers) {
    if (!answer) {
      issues.push({ code: 'invalid_answer' });
      continue;
    }
    const fieldKey = answer.field_key;
    const submissionField = fieldsByKey.get(fieldKey);
    if (!submissionField) {
      issues.push({ code: 'unknown_field', field_key: fieldKey });
      continue;
    }
    const { field } = submissionField;
    if (!supportedDefinition(field, options)) continue;
    if (answer.occurrence_path.length !== occurrenceDepth(submissionField)) {
      issues.push({ code: 'invalid_answer', field_key: fieldKey, occurrence_path: answer.occurrence_path });
      continue;
    }
    const identity = answerIdentity(fieldKey, answer.occurrence_path);
    if (suppliedIdentities.has(identity)) {
      issues.push({ code: 'duplicate_field', field_key: fieldKey, occurrence_path: answer.occurrence_path });
      invalidIdentities.add(identity);
      continue;
    }
    suppliedIdentities.add(identity);
    const fieldPaths = suppliedPaths.get(fieldKey) ?? [];
    fieldPaths.push([...answer.occurrence_path]);
    suppliedPaths.set(fieldKey, fieldPaths);
    try {
      const value = normalizeValue(field, answer.value);
      if (value === EMPTY_VALUE) continue;
      const normalized = {
        ...(field.id === undefined ? {} : { field_id: field.id }),
        field_key: field.key,
        occurrence_path: [...answer.occurrence_path],
        value_kind: field.value_kind,
        value,
      } satisfies NormalizedFieldSubmissionAnswer;
      normalizedByIdentity.set(identity, normalized);
    } catch {
      issues.push({ code: 'invalid_value', field_key: field.key, occurrence_path: answer.occurrence_path });
      invalidIdentities.add(identity);
    }
  }

  const persistedByIdentity = new Map((options.persisted?.answers ?? []).map((answer) => [answerIdentity(answer.field_key, answer.occurrence_path), answer]));
  const lockValues = new Map([...persistedByIdentity, ...normalizedByIdentity]);
  for (const submissionField of submissionFields) {
    const { field } = submissionField;
    const paths = uniquePaths([
      ...(suppliedPaths.get(field.key) ?? []),
      ...(options.persisted?.answers ?? []).filter((answer) => answer.field_key === field.key).map((answer) => answer.occurrence_path),
    ]);
    for (const path of paths) {
      const effective = resolveEffectiveFieldState(field, valuesForOccurrence(submissionFields, submissionField, path, lockValues), options.audience).field;
      if (effective.input.edit_lock !== 'none' && !options.persisted) {
        issues.push({ code: 'unsupported_field', field_key: field.key, occurrence_path: path }); continue;
      }
      if (!isFieldValueLocked(effective, path, options.persisted)) continue;
      const identity = answerIdentity(field.key, path); const retained = persistedByIdentity.get(identity);
      const incoming = normalizedByIdentity.get(identity);
      if (incoming && effective.input.mask) {
        try { normalizedByIdentity.set(identity, { ...incoming, value: normalizeFieldMaskValue(effective.input.mask, incoming.value) }); }
        catch { invalidIdentities.add(identity); }
      }
      if (suppliedIdentities.has(identity) && (!retained || invalidIdentities.has(identity)
        || JSON.stringify(normalizedByIdentity.get(identity)?.value) !== JSON.stringify(retained.value))) {
        issues.push({ code: 'read_only_field', field_key: field.key, occurrence_path: path });
      }
      if (retained) {
        normalizedByIdentity.set(identity, retained);
        const known = suppliedPaths.get(field.key) ?? [];
        suppliedPaths.set(field.key, uniquePaths([...known, [...path]]));
      }
    }
  }
  const groupOccurrences = validateRepeatCardinality(
    submissionFields,
    suppliedPaths,
    issues,
    options.partial === true,
  );
  applyDefaults(
    submissionFields,
    groupOccurrences,
    suppliedPaths,
    normalizedByIdentity,
    invalidIdentities,
    issues,
    options.default_records ?? {},
    options,
  );
  applyConditionalRules(
    submissionFields,
    groupOccurrences,
    suppliedPaths,
    suppliedIdentities,
    invalidIdentities,
    normalizedByIdentity,
    issues,
    options.audience,
    options.partial === true,
    options,
  );
  if (issues.length > 0) throw new InvalidFieldSubmissionError(issues);
  if (normalizedByIdentity.size > MAXIMUM_ANSWERS) throw new InvalidFieldSubmissionError([{ code: 'invalid_answer' }]);

  return submissionFields.flatMap((submissionField) => [...normalizedByIdentity.values()]
    .filter((answer) => answer.field_key === submissionField.field.key)
    .sort((left, right) => compareOccurrencePaths(left.occurrence_path, right.occurrence_path)));
}

export function assertFieldSubmissionSchemaSupported(
  schema: FieldSchemaDefinition,
  options: FieldSubmissionOptions = {},
): void {
  const issues = fieldSubmissionSchemaIssues(schema, options);
  if (issues.length > 0) throw new InvalidFieldSubmissionError(issues);
}

/** Identity and type evidence for resuming saved answers after schema edits. */
export function fieldSubmissionProvenance(schema: FieldSchemaDefinition): Record<string, string> {
  return Object.fromEntries(collectSubmissionFields(schema.groups).map(({ field, repeatedGroups }) => [
    field.key,
    JSON.stringify([field.id ?? null, field.field_type, field.value_kind,
      repeatedGroups.map(({ group }) => [group.id ?? group.key, group.repeat]),
      field.repeat ? [field.id ?? field.key, field.repeat] : null]),
  ]));
}

/** Recover only answers that pass the current partial-submission contract. */
export function recoverFieldSubmission(
  schema: FieldSchemaDefinition,
  answersValue: unknown,
  options: FieldSubmissionOptions = {},
): NormalizedFieldSubmissionAnswer[] {
  assertFieldSubmissionSchemaSupported(schema, options);
  assertPayloadBound(answersValue);
  const read = readAnswers(answersValue);
  if (read.some((answer) => !answer)) throw new InvalidFieldSubmissionError([{ code: 'invalid_answer' }]);
  let answers = read as FieldSubmissionAnswer[];
  // Each retry removes at least one answer; condition dependencies are evaluated
  // again after removals rather than returning answers hidden by a lost value.
  for (let remaining = answers.length; remaining >= 0; remaining--) {
    try { return processFieldSubmission(schema, answers, { ...options, partial: true }); }
    catch (error) {
      if (!(error instanceof InvalidFieldSubmissionError)
        || error.issues.some((issue) => !issue.field_key || issue.code === 'unsupported_field')) throw error;
      const next = answers.filter((answer) => !error.issues.some((issue) => issue.field_key === answer.field_key
        && (!issue.occurrence_path || compareOccurrencePaths(issue.occurrence_path, answer.occurrence_path) === 0)));
      if (next.length === answers.length) throw error;
      answers = next;
    }
  }
  throw new InvalidFieldSubmissionError([{ code: 'invalid_answer' }]);
}

/** Returns the same publish/runtime issues without throwing, for editor review. */
export function fieldSubmissionSchemaIssues(
  schema: FieldSchemaDefinition,
  options: FieldSubmissionOptions = {},
): readonly FieldSubmissionIssue[] {
  const submissionFields = collectSubmissionFields(schema.groups);
  const fields = submissionFields.map(({ field }) => field);
  const issues: FieldSubmissionIssue[] = [];
  const seen = new Set<string>();
  const fieldsByKey = new Map(submissionFields.map((field) => [field.field.key, field]));
  for (const submissionField of submissionFields) {
    const { field } = submissionField;
    if (
      seen.has(field.key)
      || !supportedDefinition(field, options, true)
      || occurrenceDepth(submissionField) > MAXIMUM_OCCURRENCE_DEPTH
      || !conditionReferencesSupported(submissionField, fieldsByKey)
    ) {
      issues.push({ code: 'unsupported_field', field_key: field.key });
    }
    seen.add(field.key);
  }
  validateRepeatDefinitions(schema.groups, issues);
  if (fields.length === 0) issues.push({ code: 'unsupported_field' });
  return Object.freeze(issues.map((issue) => Object.freeze({ ...issue })));
}

function readAnswers(value: unknown): Array<FieldSubmissionAnswer | undefined> {
  if (!Array.isArray(value) || value.length > MAXIMUM_ANSWERS) {
    throw new InvalidFieldSubmissionError([{ code: 'invalid_answer' }]);
  }
  return value.map((answer) => {
    if (!isRecord(answer) || !exactKeys(answer, ['field_key', 'occurrence_path', 'value'])) return undefined;
    if (
      typeof answer.field_key !== 'string'
      || answer.field_key.length > 100
      || !FIELD_KEY_PATTERN.test(answer.field_key)
      || !Array.isArray(answer.occurrence_path)
      || answer.occurrence_path.length > MAXIMUM_OCCURRENCE_DEPTH
      || !answer.occurrence_path.every((part) => typeof part === 'string' && UUID_PATTERN.test(part))
      || !Object.hasOwn(answer, 'value')
    ) {
      return undefined;
    }
    return { field_key: answer.field_key, occurrence_path: [...answer.occurrence_path] as string[], value: answer.value };
  });
}

function supportedDefinition(field: FieldDefinition, options: FieldSubmissionOptions, schemaOnly = false): boolean {
  if (field.input.password) return false;
  if (field.input.moderation) return false;
  if (!fieldMaskSupported(field)) return false;
  if (field.input.edit_lock !== 'none' && options.capabilities?.edit_locks !== true) return false;
  if (field.conditions_enabled !== false && field.conditions.some((condition) => condition.enabled !== false && condition.impacts.some((impact) => {
    if (impact.setting === 'general.render_type') return !isFieldContractCompatible(field.field_type, field.value_kind, impact.value);
    if (impact.setting === 'input.password' || impact.setting === 'input.moderation') return impact.value;
    if (impact.setting === 'input.edit_lock') return impact.value !== 'none' && options.capabilities?.edit_locks !== true;
    if (impact.setting === 'input.mask') return !fieldMaskSupported({ ...field, input: { ...field.input, mask: impact.value } });
    return false;
  }))) return false;
  if (field.suggestions?.enabled && field.suggestions.source.enabled !== false && !(schemaOnly && options.capabilities?.suggestions)) return false;
  if ((dynamicSource(field.options) || (field.default?.type !== 'delegate' && dynamicSource(field.default))) && !(schemaOnly && options.capabilities?.dynamic_sources)) return false;
  if (field.default?.enabled !== false && !validMonthDefault(field)) return false;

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
    case 'month':
      return field.value_kind === 'text' && field.options === undefined;
    case 'datetime':
      return field.value_kind === 'timestamp' && field.options === undefined;
    case 'select':
    case 'radio':
      return field.value_kind === 'text' && ((staticOptions(field.options)?.size ?? 0) > 0 || (options.resolved_options?.has(field.key) === true && staticOptions(field.options) !== undefined) || (schemaOnly && options.capabilities?.dynamic_sources === true && dynamicSource(field.options)));
    case 'checkbox':
      return field.value_kind === 'json' && ((staticOptions(field.options)?.size ?? 0) > 0 || (options.resolved_options?.has(field.key) === true && staticOptions(field.options) !== undefined) || (schemaOnly && options.capabilities?.dynamic_sources === true && dynamicSource(field.options)));
    case 'toggle':
      return field.value_kind === 'boolean' && field.options === undefined;
    case 'file':
      return options.capabilities?.files === true
        && field.value_kind === 'json'
        && field.options === undefined
        && (field.default === undefined || field.default.enabled === false)
        && (field.conditions_enabled === false || !field.conditions.some((condition) => condition.enabled !== false && condition.impacts.some((impact) => impact.setting === 'display.value')));
    case 'hidden':
    case 'password':
      return false;
  }
}

function dynamicSource(source: FieldSource | null | undefined): boolean {
  return source !== undefined
    && source !== null
    && source.enabled !== false
    && !['custom', 'entries'].includes(source.type);
}

function staticOptions(source: FieldSource | undefined): ReadonlySet<string> | undefined {
  if (!source || source.enabled === false || !['custom', 'entries'].includes(source.type) || !source.entries) return undefined;
  return new Set(source.entries.map((entry) => entry.value));
}

function normalizeValue(
  field: FieldDefinition,
  rawValue: unknown,
  effective = false,
): NormalizedFieldSubmissionValue | typeof EMPTY_VALUE {
  if (rawValue === null || rawValue === undefined || rawValue === '') return EMPTY_VALUE;
  switch (field.field_type) {
    case 'text': return normalizedText(rawValue, MAXIMUM_TEXT_LENGTH);
    case 'textarea': return normalizedTextarea(rawValue);
    case 'email': return normalizedEmail(rawValue);
    case 'phone': {
      if (!effective && (field.input.mask || (field.conditions_enabled !== false && field.conditions.some((condition) => condition.enabled !== false && condition.impacts.some((impact) => impact.setting === 'input.mask' && impact.value))))) return normalizedText(rawValue, 160);
      if (!field.input.mask) return normalizedPhone(rawValue);
      const formatted = normalizeFieldMaskValue(field.input.mask, rawValue);
      normalizedPhone(formatted.replace(/[ ().-]/gu, ''));
      return formatted;
    }
    case 'url': return normalizedURL(rawValue);
    case 'number': return field.value_kind === 'integer'
      ? normalizedInteger(rawValue)
      : normalizedDecimal(rawValue);
    case 'date': return normalizedDate(rawValue);
    case 'month': return normalizedMonth(rawValue);
    case 'datetime': return normalizedDateTime(rawValue);
    case 'select':
    case 'radio': return normalizedOption(field, rawValue);
    case 'checkbox': {
      const values = normalizedCheckbox(field, rawValue);
      return values.length > 0 ? values : EMPTY_VALUE;
    }
    case 'toggle': return normalizedBoolean(rawValue);
    case 'file':
      if (!Array.isArray(rawValue) || rawValue.length > 1
        || !rawValue.every((value) => typeof value === 'string' && FILE_COMMAND_PATTERN.test(value))) {
        throw new TypeError('Invalid attachment command.');
      }
      return rawValue.length === 0 ? EMPTY_VALUE : [...rawValue] as string[];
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
  return candidate;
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
  fields: readonly SubmissionField[],
  groupOccurrences: ReadonlyMap<RepeatedGroup, readonly string[][]>,
  suppliedPaths: ReadonlyMap<string, readonly string[][]>,
  suppliedIdentities: ReadonlySet<string>,
  invalidIdentities: Set<string>,
  normalizedByIdentity: Map<string, NormalizedFieldSubmissionAnswer>,
  issues: FieldSubmissionIssue[],
  audience: FieldAudienceContext | undefined,
  partial: boolean,
  options: FieldSubmissionOptions,
): void {
  const kinds = fieldConditionValueKinds(fields.map(({ field }) => field));
  for (const submissionField of fields) {
    const { field } = submissionField;
    if (!supportedDefinition(field, options)) continue;
    const paths = field.repeat
      ? uniquePaths(suppliedPaths.get(field.key) ?? [])
      : parentOccurrencePaths(submissionField, groupOccurrences);
    for (const path of paths) {
      const identity = answerIdentity(field.key, path);
      const values = valuesForOccurrence(fields, submissionField, path, normalizedByIdentity);
      const valueImpact = resolveConditionImpacts(field.conditions_enabled === false ? [] : field.conditions, values, kinds)
        .some((impact) => impact.setting === 'display.value');
      const state = resolveEffectiveFieldState(field, values, audience, kinds);
      const effectiveValue = state.value;
      const supplied = suppliedIdentities.has(identity);
      if (!state.visible || state.access === 'hidden' || state.access === 'redacted') {
        normalizedByIdentity.delete(identity);
        if (supplied) {
          issues.push({ code: 'read_only_field', field_key: field.key, occurrence_path: path });
        }
        continue;
      }
      if (state.access !== 'editable' || state.field.input.read_only) {
        const retained = options.persisted?.answers.find((answer) => answer.field_key === field.key && compareOccurrencePaths(answer.occurrence_path, path) === 0);
        if (retained && JSON.stringify(normalizedByIdentity.get(identity)?.value) === JSON.stringify(retained.value)) continue;
        normalizedByIdentity.delete(identity);
        if (supplied) {
          issues.push({ code: 'read_only_field', field_key: field.key, occurrence_path: path });
        }
        continue;
      }
      if (state.field.input.edit_lock !== 'none' && !options.persisted) {
        issues.push({ code: 'unsupported_field', field_key: field.key, occurrence_path: path }); continue;
      }
      if (isFieldValueLocked(state.field, path, options.persisted)) {
        const retained = options.persisted?.answers.find((answer) => answer.field_key === field.key && compareOccurrencePaths(answer.occurrence_path, path) === 0);
        if (valueImpact && JSON.stringify(effectiveValue) !== JSON.stringify(retained?.value)) issues.push({ code: 'read_only_field', field_key: field.key, occurrence_path: path });
        if (retained) normalizedByIdentity.set(identity, retained);
        else normalizedByIdentity.delete(identity);
        continue;
      }
      if (effectiveValue !== undefined && (!supplied || valueImpact)) {
        try {
          const normalized = normalizeValue(state.field, effectiveValue);
          if (normalized !== EMPTY_VALUE) {
            normalizedByIdentity.set(identity, normalizedAnswer(field, path, normalized));
          } else {
            normalizedByIdentity.delete(identity);
          }
        } catch {
          invalidIdentities.add(identity);
          issues.push({ code: 'invalid_value', field_key: field.key, occurrence_path: path });
        }
      }
      if (
        !partial
        &&
        state.field.input.required
        && !normalizedByIdentity.has(identity)
        && !invalidIdentities.has(identity)
      ) {
        issues.push({ code: 'missing_required', field_key: field.key, occurrence_path: path });
      }
      const normalized = normalizedByIdentity.get(identity);
      if (normalized) {
        try {
          const value = normalizeValue(state.field, normalized.value, true);
          if (value === EMPTY_VALUE) normalizedByIdentity.delete(identity);
          else normalizedByIdentity.set(identity, { ...normalized, value: state.field.input.mask ? normalizeFieldMaskValue(state.field.input.mask, value) : value });
        }
        catch { issues.push({ code: 'invalid_value', field_key: field.key, occurrence_path: path }); }
      }
    }
  }
}

function defaultDependencyOrder(fields: readonly SubmissionField[]): readonly SubmissionField[] {
  const ordered: SubmissionField[] = []; const visiting = new Set<string>(); const visited = new Set<string>();
  const byKey = new Map(fields.map((field) => [field.field.key, field]));
  const visit = (entry: SubmissionField) => {
    if (visited.has(entry.field.key)) return;
    if (visiting.has(entry.field.key)) throw new InvalidFieldSubmissionError([{ code: 'unsupported_field', field_key: entry.field.key }]);
    visiting.add(entry.field.key);
    const source = entry.field.default;
    if (source?.enabled !== false && source?.type === 'delegate' && source.delegate_field_key) {
      const dependency = byKey.get(source.delegate_field_key);
      if (dependency) visit(dependency);
    }
    visiting.delete(entry.field.key); visited.add(entry.field.key); ordered.push(entry);
  };
  fields.forEach(visit); return ordered;
}

function applyDefaults(
  fields: readonly SubmissionField[],
  groupOccurrences: ReadonlyMap<RepeatedGroup, readonly string[][]>,
  suppliedPaths: ReadonlyMap<string, readonly string[][]>,
  normalizedByIdentity: Map<string, NormalizedFieldSubmissionAnswer>,
  invalidIdentities: Set<string>,
  issues: FieldSubmissionIssue[],
  records: Readonly<Record<string, readonly FieldSourceRecord[]>>,
  options: FieldSubmissionOptions,
): void {
  for (const submissionField of defaultDependencyOrder(fields)) {
    const { field } = submissionField;
    // Defaults use existing client-owned occurrence identifiers, never invent them.
    if (!supportedDefinition(field, options)) continue;
    const paths = field.repeat ? uniquePaths(suppliedPaths.get(field.key) ?? []) : parentOccurrencePaths(submissionField, groupOccurrences);
    for (const path of paths) {
      const identity = answerIdentity(field.key, path);
      if (normalizedByIdentity.has(identity)) continue;
      const values = valuesForOccurrence(fields, submissionField, path, normalizedByIdentity);
      if (field.default?.type === 'delegate' && field.default.enabled !== false) {
        const source = fields.find((candidate) => candidate.field.key === field.default?.delegate_field_key);
        if (!source) continue;
        const state = resolveEffectiveFieldState(source.field, values, options.audience);
        if (!state.visible || state.access === 'hidden' || state.access === 'redacted') continue;
      }
      const raw = defaultValueForField(field, values, records[field.key] ?? []);
      if (raw === undefined) continue;
      try {
        const normalized = normalizeValue(field, raw);
        if (normalized === EMPTY_VALUE) continue;
        normalizedByIdentity.set(identity, normalizedAnswer(field, path, normalized));
      } catch {
        invalidIdentities.add(identity);
        issues.push({ code: 'invalid_value', field_key: field.key, occurrence_path: path });
      }
    }
  }
}

function normalizedAnswer(
  field: FieldDefinition,
  occurrencePath: readonly string[],
  value: NormalizedFieldSubmissionValue,
): NormalizedFieldSubmissionAnswer {
  return {
    ...(field.id === undefined ? {} : { field_id: field.id }),
    field_key: field.key,
    occurrence_path: [...occurrencePath],
    value_kind: field.value_kind,
    value,
  };
}

function collectSubmissionFields(groups: readonly FieldGroupDefinition[]): SubmissionField[] {
  const fields: SubmissionField[] = [];
  const visit = (
    candidates: readonly FieldGroupDefinition[],
    repeatedGroups: readonly RepeatedGroup[],
  ) => {
    for (const group of candidates) {
      const repeatedGroup: RepeatedGroup | undefined = group.repeat
        ? { group, ancestors: repeatedGroups }
        : undefined;
      const nextRepeatedGroups = repeatedGroup
        ? [...repeatedGroups, repeatedGroup]
        : repeatedGroups;
      for (const field of group.fields) fields.push({ field, repeatedGroups: nextRepeatedGroups });
      visit(group.groups, nextRepeatedGroups);
    }
  };
  visit(groups, []);
  return fields;
}

function occurrenceDepth(field: SubmissionField): number {
  return field.repeatedGroups.length + (field.field.repeat ? 1 : 0);
}

function validateRepeatDefinitions(
  groups: readonly FieldGroupDefinition[],
  issues: FieldSubmissionIssue[],
  depth = 0,
): void {
  for (const group of groups) {
    if (
      group.repeat
      && (
        depth === 0
        || group.step
        || !validRepeat(group.repeat)
        || (group.repeat.minimum_items > 0 && !groupContainsFields(group))
      )
    ) {
      issues.push({ code: 'invalid_repeat' });
    }
    for (const field of group.fields) {
      if (field.repeat && !validRepeat(field.repeat)) {
        issues.push({ code: 'invalid_repeat', field_key: field.key });
      }
    }
    validateRepeatDefinitions(group.groups, issues, depth + 1);
  }
}

function groupContainsFields(group: FieldGroupDefinition): boolean {
  return group.fields.length > 0 || group.groups.some(groupContainsFields);
}

function validRepeat(repeat: NonNullable<FieldDefinition['repeat']>): boolean {
  return [repeat.minimum_items, repeat.initial_items, repeat.maximum_items]
    .every((value) => Number.isInteger(value) && value >= 0 && value <= 100)
    && repeat.minimum_items <= repeat.initial_items
    && repeat.initial_items <= repeat.maximum_items;
}

function validateRepeatCardinality(
  fields: readonly SubmissionField[],
  suppliedPaths: ReadonlyMap<string, readonly string[][]>,
  issues: FieldSubmissionIssue[],
  partial: boolean,
): ReadonlyMap<RepeatedGroup, readonly string[][]> {
  const occurrences = new Map<RepeatedGroup, string[][]>();
  for (const submissionField of fields) {
    for (const path of suppliedPaths.get(submissionField.field.key) ?? []) {
      submissionField.repeatedGroups.forEach((group, index) => {
        const groupPaths = occurrences.get(group) ?? [];
        groupPaths.push(path.slice(0, index + 1));
        occurrences.set(group, groupPaths);
      });
    }
  }
  for (const [group, paths] of occurrences) occurrences.set(group, uniquePaths(paths));

  const repeatedGroups = new Set(fields.flatMap((field) => field.repeatedGroups));
  for (const group of repeatedGroups) {
    const parentPaths = group.ancestors.length === 0
      ? [[]]
      : (occurrences.get(group.ancestors.at(-1)!) ?? []);
    for (const parentPath of parentPaths) {
      const count = (occurrences.get(group) ?? [])
        .filter((path) => path.length === parentPath.length + 1 && hasPrefix(path, parentPath)).length;
      if ((!partial && count < group.group.repeat!.minimum_items) || count > group.group.repeat!.maximum_items) {
        issues.push({ code: 'invalid_repeat', occurrence_path: parentPath });
      }
    }
  }
  for (const submissionField of fields) {
    const repeat = submissionField.field.repeat;
    if (!repeat) continue;
    for (const parentPath of parentOccurrencePaths(submissionField, occurrences)) {
      const count = uniquePaths(suppliedPaths.get(submissionField.field.key) ?? [])
        .filter((path) => path.length === parentPath.length + 1 && hasPrefix(path, parentPath)).length;
      if ((!partial && count < repeat.minimum_items) || count > repeat.maximum_items) {
        issues.push({
          code: 'invalid_repeat',
          field_key: submissionField.field.key,
          occurrence_path: parentPath,
        });
      }
    }
  }
  return occurrences;
}

function parentOccurrencePaths(
  field: SubmissionField,
  occurrences: ReadonlyMap<RepeatedGroup, readonly string[][]>,
): readonly string[][] {
  const parent = field.repeatedGroups.at(-1);
  return parent ? (occurrences.get(parent) ?? []) : [[]];
}

function valuesForOccurrence(
  fields: readonly SubmissionField[],
  target: SubmissionField,
  targetPath: readonly string[],
  answers: ReadonlyMap<string, NormalizedFieldSubmissionAnswer>,
): Record<string, FieldValue | undefined> {
  const values: Record<string, FieldValue | undefined> = {};
  for (const source of fields) {
    if (source.field.repeat && source !== target) continue;
    if (!lineageStartsWith(target.repeatedGroups, source.repeatedGroups)) continue;
    const sourcePath = source.field.repeat
      ? targetPath
      : targetPath.slice(0, source.repeatedGroups.length);
    const answer = answers.get(answerIdentity(source.field.key, sourcePath));
    if (answer) values[source.field.key] = answer.value;
  }
  return values;
}

function lineageStartsWith(
  lineage: readonly RepeatedGroup[],
  expected: readonly RepeatedGroup[],
): boolean {
  return expected.length <= lineage.length
    && expected.every((group, index) => lineage[index] === group);
}

function conditionReferencesSupported(
  target: SubmissionField,
  fieldsByKey: ReadonlyMap<string, SubmissionField>,
): boolean {
  const delegated = target.field.default;
  if (delegated?.enabled !== false && delegated?.type === 'delegate') {
    const source = fieldsByKey.get(delegated.delegate_field_key ?? '');
    if (!source || source.field.repeat || !lineageStartsWith(target.repeatedGroups, source.repeatedGroups)) return false;
  }
  return target.field.conditions_enabled === false || target.field.conditions.every((condition) => condition.enabled === false || condition.rules.every((rule) => {
    const source = fieldsByKey.get(rule.field_key);
    if (!source) return false;
    if (source.field.repeat && source !== target) return false;
    return lineageStartsWith(target.repeatedGroups, source.repeatedGroups);
  }));
}

function uniquePaths(paths: readonly (readonly string[])[]): string[][] {
  return [...new Map(paths.map((path) => [occurrenceKey(path), [...path]])).values()];
}

function hasPrefix(path: readonly string[], prefix: readonly string[]): boolean {
  return prefix.every((part, index) => path[index] === part);
}

function answerIdentity(fieldKey: string, occurrencePath: readonly string[]): string {
  return `${fieldKey}\u0000${occurrenceKey(occurrencePath)}`;
}

function occurrenceKey(occurrencePath: readonly string[]): string {
  return occurrencePath.join('/');
}

function compareOccurrencePaths(left: readonly string[], right: readonly string[]): number {
  const leftKey = occurrenceKey(left);
  const rightKey = occurrenceKey(right);
  return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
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
