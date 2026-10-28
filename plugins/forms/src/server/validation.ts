import { normalizeNotification } from '@platform/api/notifications/validation';
import { flattenFields, validateFieldSchemaDefinition, type FieldSchemaDefinition } from '@platform/field';
import { InvalidFormInputError } from './errors.ts';
import { formDraftExpiry } from '@platform/api-client/form-draft-policy';
import { formCreationCommandExpiry } from '@platform/api-client/form-creation-command';
import { compileFormText } from './text-templates.ts';
import { formConfirmationConditionOperators, formConfirmationTypes, formStatuses, type CreateFormInput, type FormConfirmation, type FormConfirmationCondition, type FormConfirmationRule, type FormNotification, type FormWebhook, type FormSpamProtection, type FormsListInput, type FormsPageInput, type SubmitFormInput, type UpdateFormInput } from './types.ts';

const MAXIMUM_INPUT_BYTES = 1_000_000;
const MAXIMUM_ANSWERS = 500;

export function duplicateFormInput(value: unknown): {command_key:string} {
  assertPayloadSize(value);
  const input = object(value);
  exactKeys(input,['command_key']);
  return {command_key:formCreationCommandKey(input.command_key)};
}

export function formCreationCommandKey(key:unknown):string {
  // Validate syntax here; the transaction's database clock rejects expired or
  // future commands with409, including after recovery metadata was pruned.
  if (typeof key !== 'string' || formCreationCommandExpiry(key,Number.parseInt(key.slice(0,13).replace('-',''),16)) === null) invalid();
  return key;
}
const REVISION_PATTERN = /^[A-Za-z0-9_-]{43}$/u;
const POSITIVE_ID_PATTERN = /^[1-9][0-9]{0,18}$/u;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const OCCURRENCE_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const FORM_TEMPLATE_KEY_PATTERN = /^(?:contact-v1|feedback-v1|registration-v1|user-[0-9a-f-]{36})$/u;

export function createFormInput(value: unknown): CreateFormInput {
  assertPayloadSize(value);
  const input = object(value);
  exactKeys(input, ['name','command_key','template_key']);
  const templateKey = input.template_key;
  if (templateKey !== undefined && (typeof templateKey !== 'string' || !FORM_TEMPLATE_KEY_PATTERN.test(templateKey))) invalid();
  return {
    name: boundedTrimmedString(typeof input.name==='string'?input.name.trim():input.name, 200),
    command_key: formCreationCommandKey(input.command_key),
    ...(templateKey === undefined ? {} : { template_key: templateKey }),
  };
}

export function formTemplateKey(value: unknown): string {
  if (typeof value !== 'string' || !FORM_TEMPLATE_KEY_PATTERN.test(value)) invalid();
  return value;
}

export function saveFormTemplateInput(value: unknown): import('./types.ts').SaveFormTemplateInput {
  assertPayloadSize(value);
  const input = object(value);
  exactKeys(input, ['name', 'description', 'schema']);
  return {
    name: boundedTrimmedString(typeof input.name === 'string' ? input.name.trim() : input.name, 100),
    description: boundedString(input.description, 500, 0),
    schema: validateFieldSchemaDefinition(input.schema, { contextKey: 'form' }),
  };
}

export function updateFormInput(value: unknown): UpdateFormInput {
  assertPayloadSize(value);
  const input = object(value);
  exactKeys(input, [
    'name', 'status', 'description', 'submit_label', 'save_and_continue',
    'confirmation_message', 'confirmation', 'confirmations', 'notifications', 'webhooks', 'spam_protection', 'revision', 'schema',
    'opens_at', 'closes_at', 'response_limit',
    'retention_days',
  ]);
  const opensAt = formScheduleInstant(input.opens_at);
  const closesAt = formScheduleInstant(input.closes_at);
  if (opensAt !== null && closesAt !== null && closesAt <= opensAt) invalid();
  const responseLimit = input.response_limit;
  if (responseLimit !== null && (!Number.isSafeInteger(responseLimit) || (responseLimit as number) < 1 || (responseLimit as number) > 1_000_000)) invalid();
  const retentionDays = input.retention_days ?? null;
  if (retentionDays !== null && (!Number.isSafeInteger(retentionDays) || (retentionDays as number) < 1 || (retentionDays as number) > 3_650)) invalid();
  const status = input.status;
  if (input.save_and_continue !== undefined && typeof input.save_and_continue !== 'boolean') invalid();
  if (!formStatuses.includes(status as never)) invalid();
  const revision = boundedString(input.revision, 43, 43);
  if (!REVISION_PATTERN.test(revision)) invalid();
  const confirmation = input.confirmation === undefined ? undefined : confirmationInput(input.confirmation);
  const confirmations = input.confirmations === undefined ? undefined : confirmationsInput(input.confirmations);
  const schema = validateFieldSchemaDefinition(input.schema, { contextKey: 'form' });
  const fields = new Set(flattenFields(schema.groups).filter((field) => !field.input.remove_field).map((field) => field.key));
  if (confirmations?.some((rule) => rule.conditions.some((condition) => !fields.has(condition.field_key)))) invalid();
  const fileFields = new Set(flattenFields(schema.groups).filter((field) => fields.has(field.key) && field.field_type === 'file').map((field) => field.key));
  const notifications = input.notifications === undefined ? undefined : notificationsInput(input.notifications, fields, fileFields);
  const webhooks = input.webhooks === undefined ? undefined : webhooksInput(input.webhooks, new Set([...fields].filter((key) => !fileFields.has(key))));
  const spamProtection = input.spam_protection === undefined ? undefined : spamProtectionInput(input.spam_protection);
  const confirmationMessage = boundedString(input.confirmation_message, 4_000, 1);
  for (const message of [confirmationMessage, ...(confirmation ? [confirmation.message] : []), ...(confirmations ?? []).map((rule) => rule.confirmation.message)]) validateFormText(message, fields);
  return {
    opens_at: opensAt,
    closes_at: closesAt,
    response_limit: responseLimit as number | null,
    retention_days: retentionDays as number | null,
    name: boundedTrimmedString(input.name, 200),
    status: status as UpdateFormInput['status'],
    save_and_continue: input.save_and_continue === true,
    description: boundedString(input.description, 4_000, 0),
    submit_label: boundedTrimmedString(input.submit_label, 80),
    confirmation_message: confirmationMessage,
    ...(confirmation ? { confirmation } : {}),
    ...(confirmations ? { confirmations } : {}),
    ...(notifications ? { notifications } : {}),
    ...(webhooks ? { webhooks } : {}),
    ...(spamProtection ? { spam_protection: spamProtection } : {}),
    revision,
    schema,
  };
}

export function spamProtectionInput(value: unknown): FormSpamProtection {
  const input = object(value);
  exactKeys(input, ['honeypot']);
  if (typeof input.honeypot !== 'boolean') invalid();
  return { honeypot: input.honeypot };
}

export function formScheduleInstant(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/u.test(value)) invalid();
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) invalid();
  // Reject normalized invalid calendar dates before accepting an offset instant.
  const day = Number(value.slice(8, 10));
  const month = Number(value.slice(5, 7));
  const year = Number(value.slice(0, 4));
  const days = [31, year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (month < 1 || month > 12 || day < 1 || day > days[month - 1]! || Number(value.slice(11, 13)) > 23 || Number(value.slice(14, 16)) > 59 || Number(value.slice(17, 19)) > 59) invalid();
  return date.toISOString();
}

export function confirmationsInput(value: unknown): FormConfirmationRule[] {
  if (!Array.isArray(value) || value.length > 20) invalid();
  const keys = new Set<string>();
  return value.map((raw) => {
    const input = object(raw);
    exactKeys(input, ['key', 'name', 'match', 'conditions', 'confirmation']);
    const key = boundedTrimmedString(input.key, 80);
    if (keys.has(key)) invalid();
    keys.add(key);
    const name = boundedTrimmedString(input.name, 160);
    return { key, name, ...conditionGroupInput({ match: input.match, conditions: input.conditions }), confirmation: confirmationInput(input.confirmation) };
  });
}

function conditionGroupInput(value: unknown): Pick<FormConfirmationRule, 'match' | 'conditions'> {
  const input = object(value);
  exactKeys(input, ['match', 'conditions']);
  if (input.match !== 'all' && input.match !== 'any') invalid();
  if (!Array.isArray(input.conditions) || input.conditions.length > 20) invalid();
  const conditions = input.conditions.map((condition) => {
    const item = object(condition);
    exactKeys(item, ['field_key', 'operator', 'value']);
    const field_key = boundedString(item.field_key, 100, 1);
    if (!formConfirmationConditionOperators.includes(item.operator as never)) invalid();
    const operator = item.operator as FormConfirmationCondition['operator'];
    const value = item.value === undefined ? undefined : boundedString(item.value, 500, 0);
    if ((operator === 'is_empty' || operator === 'is_not_empty') && value !== undefined) invalid();
    if ((operator !== 'is_empty' && operator !== 'is_not_empty') && value === undefined) invalid();
    return { field_key, operator, ...(value === undefined ? {} : { value }) };
  });
  return { match: input.match, conditions };
}

export function notificationsInput(value: unknown, fields?: ReadonlySet<string>, fileFields?: ReadonlySet<string>): FormNotification[] {
  if (!Array.isArray(value) || value.length > 20) invalid();
  const keys = new Set<string>();
  return value.map((raw) => {
    const input = object(raw);
    exactKeys(input, ['key', 'enabled', 'to', 'subject', 'body', 'condition', 'attachments']);
    const key = boundedTrimmedString(input.key, 80);
    if (typeof input.enabled !== 'boolean' || !Array.isArray(input.to) || input.to.length < 1 || input.to.length > 20) invalid();
    if (keys.has(key)) invalid();
    keys.add(key);
    const subject = boundedString(input.subject, 240, 1);
    const body = boundedString(input.body, 8_000, 1);
    validateFormText(subject, fields);
    validateFormText(body, fields);
    const to = input.to.map((recipient) => {
      try {
        return normalizeNotification({ type: 'mail', recipient: boundedTrimmedString(recipient, 254), subject, body, notificationType: 'forms.submission', idempotencyKey: 'forms.validation' }).recipient;
      } catch { invalid(); }
    });
    if (new Set(to).size !== to.length) invalid();
    const condition = input.condition === undefined ? undefined : conditionGroupInput(input.condition);
    if (fields && condition?.conditions.some((entry) => !fields.has(entry.field_key))) invalid();
    const attachments = input.attachments === undefined ? undefined : deliveryFieldKeys(input.attachments, 10, fileFields ?? fields);
    return { key, enabled: input.enabled, to, subject, body, ...(condition ? { condition } : {}), ...(attachments === undefined ? {} : { attachments }) };
  });
}

export function webhooksInput(value: unknown, fields?: ReadonlySet<string>): FormWebhook[] {
  if (!Array.isArray(value) || value.length > 20) invalid();
  const keys = new Set<string>();
  return value.map((raw) => {
    const input = object(raw); exactKeys(input, ['key', 'enabled', 'destination', 'fields']);
    const key = boundedTrimmedString(input.key, 80);
    const destination = boundedTrimmedString(input.destination, 120);
    if (keys.has(key) || typeof input.enabled !== 'boolean' || !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/u.test(destination)) invalid();
    keys.add(key);
    return { key, enabled: input.enabled, destination, fields: deliveryFieldKeys(input.fields, 100, fields) };
  });
}

function deliveryFieldKeys(value: unknown, maximum: number, fields?: ReadonlySet<string>): string[] {
  if (!Array.isArray(value) || value.length > maximum) invalid();
  const keys = value.map((key) => boundedTrimmedString(key, 100));
  if (new Set(keys).size !== keys.length || keys.some((key) => !/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u.test(key) || fields && !fields.has(key))) invalid();
  return keys;
}

function validateFormText(source: string, fields?: ReadonlySet<string>): void {
  try { compileFormText(source, fields); }
  catch { invalid(); }
}

export function confirmationInput(value: unknown): FormConfirmation {
  return confirmationValue(value, 1);
}
export function confirmationSnapshotInput(value: unknown): FormConfirmation {
  return confirmationValue(value, 0);
}
function confirmationValue(value: unknown, minimumMessageLength: number): FormConfirmation {
  const input = object(value);
  exactKeys(input, ['type', 'message', 'page', 'url']);
  if (!formConfirmationTypes.includes(input.type as never)) invalid();
  const message = boundedString(input.message, 4_000, minimumMessageLength);
  const page = input.page === undefined ? undefined : boundedTrimmedString(input.page, 500);
  const url = input.url === undefined ? undefined : boundedTrimmedString(input.url, 2_000);
  if (input.type === 'page' && (!page || !/^\/(?!\/)[^\s\\]*$/u.test(page))) invalid();
  if (input.type === 'redirect' && (!url || !safeRedirectUrl(url))) invalid();
  if (input.type !== 'page' && page !== undefined) invalid();
  if (input.type !== 'redirect' && url !== undefined) invalid();
  return { type: input.type as FormConfirmation['type'], message, ...(page ? { page } : {}), ...(url ? { url } : {}) };
}

function safeRedirectUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export function submitFormInput(value: unknown): SubmitFormInput {
  assertPayloadSize(value);
  const input = object(value);
  exactKeys(input, ['revision', 'answers', 'honeypot']);
  const revision = boundedString(input.revision, 43, 43);
  if (!REVISION_PATTERN.test(revision)) invalid();
  if (!Array.isArray(input.answers) || input.answers.length > MAXIMUM_ANSWERS) invalid();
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
  if (input.honeypot !== undefined && (typeof input.honeypot !== 'string' || input.honeypot.length > 200)) invalid();
  return { revision, answers, ...(input.honeypot === undefined ? {} : { honeypot: input.honeypot }) };
}

export function submissionKey(value: unknown): string {
  const key = boundedString(value, 36, 36).toLowerCase();
  if (!UUID_PATTERN.test(key)) invalid();
  return key;
}

export function draftToken(value: unknown, allowExpired = false): string {
  const when = allowExpired && typeof value === 'string' ? Math.min(Date.now(), Number(value.slice(0, 13))) : Date.now();
  if (formDraftExpiry(value, when) === null) invalid();
  return value as string;
}

export function formsPageInput(limit: unknown, offset: unknown, rawSearch?: unknown): FormsPageInput {
  const result: FormsPageInput = {
    limit: boundedInteger(limit, 20, 1, 100),
    offset: boundedInteger(offset, 0, 0, 1_000_000),
  };
  if (rawSearch !== undefined) result.search = boundedTrimmedString(rawSearch, 200);
  return result;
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
  if (typeof value !== 'string' || !POSITIVE_ID_PATTERN.test(value) || BigInt(value) > 9223372036854775807n) invalid();
  return value;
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
