import { validateFieldSchemaDefinition, type FieldSchemaDefinition } from '@alumnicommons/field';
import { InvalidFormInputError } from './errors.ts';
import { formStatuses, type CreateFormInput, type FormsListInput, type FormsPageInput, type SubmitFormInput, type UpdateFormInput } from './types.ts';

const MAXIMUM_INPUT_BYTES = 1_000_000;
const MAXIMUM_ANSWERS = 500;
const REVISION_PATTERN = /^[A-Za-z0-9_-]{43}$/u;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const POSITIVE_ID_PATTERN = /^[1-9][0-9]{0,18}$/u;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const OCCURRENCE_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

export function createFormInput(value: unknown): CreateFormInput {
  assertPayloadSize(value);
  const input = object(value);
  exactKeys(input, ['name', 'slug']);
  return {
    name: boundedTrimmedString(input.name, 200),
    slug: formSlug(input.slug),
  };
}

export function updateFormInput(value: unknown): UpdateFormInput {
  assertPayloadSize(value);
  const input = object(value);
  exactKeys(input, [
    'name', 'slug', 'status', 'description', 'submit_label',
    'confirmation_message', 'revision', 'schema',
  ]);
  const status = input.status;
  if (!formStatuses.includes(status as never)) invalid();
  const revision = boundedString(input.revision, 43, 43);
  if (!REVISION_PATTERN.test(revision)) invalid();
  return {
    name: boundedTrimmedString(input.name, 200),
    slug: formSlug(input.slug),
    status: status as UpdateFormInput['status'],
    description: boundedString(input.description, 4_000, 0),
    submit_label: boundedTrimmedString(input.submit_label, 80),
    confirmation_message: boundedString(input.confirmation_message, 4_000, 1),
    revision,
    schema: validateFieldSchemaDefinition(input.schema, { contextKey: 'form' }),
  };
}

export function submitFormInput(value: unknown): SubmitFormInput {
  assertPayloadSize(value);
  const input = object(value);
  exactKeys(input, ['revision', 'answers']);
  const revision = boundedString(input.revision, 43, 43);
  if (!REVISION_PATTERN.test(revision)) invalid();
  if (!Array.isArray(input.answers) || input.answers.length < 1 || input.answers.length > MAXIMUM_ANSWERS) invalid();
  const seen = new Set<string>();
  const answers = input.answers.map((raw) => {
    const answer = object(raw);
    exactKeys(answer, ['field_key', 'occurrence_path', 'value']);
    const fieldKey = boundedString(answer.field_key, 100, 1);
    if (!/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u.test(fieldKey)) invalid();
    if (!Array.isArray(answer.occurrence_path) || answer.occurrence_path.length > 4) invalid();
    const occurrencePath = answer.occurrence_path.map((part) => {
      if (typeof part !== 'string' || !OCCURRENCE_UUID_PATTERN.test(part)) invalid();
      return part;
    });
    const identity = `${fieldKey}\u0000${occurrencePath.join('/')}`;
    if (seen.has(identity)) invalid();
    seen.add(identity);
    return { field_key: fieldKey, occurrence_path: occurrencePath, value: answer.value };
  });
  return { revision, answers };
}

export function submissionKey(value: unknown): string {
  const key = boundedString(value, 36, 36).toLowerCase();
  if (!UUID_PATTERN.test(key)) invalid();
  return key;
}

export function formsPageInput(limit: unknown, offset: unknown): FormsPageInput {
  return {
    limit: boundedInteger(limit, 20, 1, 100),
    offset: boundedInteger(offset, 0, 0, 1_000_000),
  };
}

export function formsListInput(value: unknown): FormsListInput {
  const input = value === undefined ? {} : object(value);
  exactKeys(input, ['status', 'search', 'limit', 'offset']);
  const page = formsPageInput(input.limit, input.offset);
  const result: FormsListInput = { ...page };
  if (input.status !== undefined) {
    if (!formStatuses.includes(input.status as never)) invalid();
    result.status = input.status as FormsListInput['status'];
  }
  if (input.search !== undefined) {
    const search = boundedTrimmedString(input.search, 200);
    result.search = search;
  }
  return result;
}

export function formId(value: string): string {
  if (!POSITIVE_ID_PATTERN.test(value)) invalid();
  return value;
}

export function formSlug(value: unknown): string {
  const slug = boundedString(value, 160, 1);
  if (!SLUG_PATTERN.test(slug)) invalid();
  return slug;
}

export function assertStoredFormSchema(schema: FieldSchemaDefinition): void {
  validateFieldSchemaDefinition(schema, { contextKey: 'form' });
}

function object(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}

function exactKeys(value: Record<string, unknown>, allowed: readonly string[]): void {
  if (Object.keys(value).some((key) => !allowed.includes(key))) invalid();
}

function boundedString(value: unknown, maximum: number, minimum: number): string {
  if (typeof value !== 'string' || [...value].length < minimum || [...value].length > maximum) invalid();
  return value;
}

function boundedTrimmedString(value: unknown, maximum: number): string {
  const result = boundedString(value, maximum, 1);
  if (result.trim() !== result) invalid();
  return result;
}

function boundedInteger(value: unknown, fallback: number, minimum: number, maximum: number): number {
  if (value === undefined) return fallback;
  if (!Number.isSafeInteger(value) || (value as number) < minimum || (value as number) > maximum) invalid();
  return value as number;
}

function assertPayloadSize(value: unknown): void {
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    invalid();
  }
  if (Buffer.byteLength(serialized, 'utf8') > MAXIMUM_INPUT_BYTES) invalid();
}

function invalid(): never {
  throw new InvalidFormInputError();
}
