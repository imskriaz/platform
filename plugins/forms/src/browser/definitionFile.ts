import { flattenFields, validateFieldSchemaDefinition, type FieldGroupDefinition } from '@platform/field';
import type { FormConfirmation, FormConfirmationCondition, FormConfirmationRule, FormDefinition, FormNotification, FormSpamProtection, FormWebhook } from './types.ts';
import { compileFormTextTemplate } from './templateModel.ts';
import { normalizeMailRecipient, validateNotificationText } from '@platform/extensions/notification-validation';

export const maximumDefinitionFileBytes = 1_000_000;

function portableGroups(groups: readonly FieldGroupDefinition[]): FieldGroupDefinition[] {
  return groups.map(({ id: _id, groups: children, fields, ...group }) => ({
    ...(void _id, group),
    groups: portableGroups(children),
    fields: fields.map(({ id: _fieldId, ...field }) => (void _fieldId, field)),
  }));
}

export function exportFormDefinition(form: FormDefinition): string {
  return JSON.stringify({
    version: 2,
    name: form.name,
    description: form.description,
    submit_label: form.submit_label,
    save_and_continue: form.save_and_continue === true,
    opens_at: form.opens_at,
    closes_at: form.closes_at,
    response_limit: form.response_limit,
    retention_days: form.retention_days ?? null,
    confirmation_message: form.confirmation_message,
    confirmation: form.confirmation,
    confirmations: form.confirmations,
    notifications: form.notifications,
    webhooks: form.webhooks,
    spam_protection: form.spam_protection,
    schema: { ...form.schema, groups: portableGroups(form.schema.groups as FieldGroupDefinition[]) },
  }, null, 2);
}

/** Validate everything consumed by the editor before replacing its current draft. */
export function importFormDefinition(text: string, destination: FormDefinition): FormDefinition {
  if (new TextEncoder().encode(text).byteLength > maximumDefinitionFileBytes) throw new Error('Invalid definition');
  const file = record(JSON.parse(text));
  if (file.version !== 2 || Object.keys(file).some((key) => !['version', 'name', 'description', 'submit_label', 'save_and_continue', 'opens_at', 'closes_at', 'response_limit', 'retention_days', 'confirmation_message', 'confirmation', 'confirmations', 'notifications', 'webhooks', 'spam_protection', 'schema'].includes(key))) throw new Error('Invalid definition');
  return validateFormDefinitionContent(file, destination);
}

/** Imports and recovery replies must satisfy the same editor content contract. */
export function validateFormDefinitionContent(file: Record<string, unknown>, destination: FormDefinition): FormDefinition {
  const policy = validateFormResponsePolicy(file);
  if (file.save_and_continue !== undefined && typeof file.save_and_continue !== 'boolean') throw new Error('Invalid definition');
  const schema = validateFieldSchemaDefinition(file.schema, { contextKey: 'form' });
  const notifications = file.notifications === undefined ? [] : notificationDefinitions(file.notifications);
  const webhooks = file.webhooks === undefined ? [] : webhookDefinitions(file.webhooks);
  const spamProtection = file.spam_protection === undefined ? { honeypot: false } : spamProtectionDefinition(file.spam_protection);
  const confirmationMessage = string(file.confirmation_message, 4_000, 1);
  const confirmation = file.confirmation === undefined
    ? { type: 'message' as const, message: confirmationMessage }
    : confirmationDefinition(file.confirmation);
  const confirmations = file.confirmations === undefined ? [] : confirmationRules(file.confirmations);
  const fields = new Set(flattenFields(schema.groups).filter((field) => !field.input.remove_field).map((field) => field.key));
  const fileFields = new Set(flattenFields(schema.groups).filter(field => !field.input.remove_field && field.field_type === 'file').map(field => field.key));
  if (confirmations.some((rule) => rule.conditions.some((condition) => !fields.has(condition.field_key)))) throw new Error('Invalid confirmation field');
  if (notifications.some((notification) => notification.condition?.conditions.some((condition) => !fields.has(condition.field_key)))) throw new Error('Invalid notification field');
  if (notifications.some(notification => notification.attachments?.some(key => !fileFields.has(key)))) throw new Error('Invalid attachment field');
  if (webhooks.some(webhook => webhook.fields.some(key => !fields.has(key) || fileFields.has(key)))) throw new Error('Invalid integration field');
  for (const text of [confirmationMessage, confirmation.message, ...confirmations.map((rule) => rule.confirmation.message), ...notifications.flatMap((notification) => [notification.subject, notification.body])]) compileFormTextTemplate(text, fields);
  return {
    ...destination,
    name: string(file.name, 200, 1, true),
    description: string(file.description, 4_000),
    submit_label: string(file.submit_label, 80, 1, true),
    save_and_continue: file.save_and_continue === true,
    ...policy,
    confirmation_message: confirmationMessage,
    confirmation,
    confirmations,
    notifications,
    webhooks,
    spam_protection: spamProtection,
    schema: { ...destination.schema, groups: portableGroups(schema.groups) },
  };
}

function spamProtectionDefinition(value: unknown): FormSpamProtection {
  const item = record(value);
  if (Object.keys(item).some((key) => key !== 'honeypot') || typeof item.honeypot !== 'boolean') throw new Error('Invalid spam protection');
  return { honeypot: item.honeypot };
}

/** Public schemas omit hidden fields; their admission settings remain complete. */
export function validateFormResponsePolicy(file: Record<string, unknown>): Pick<FormDefinition, 'opens_at' | 'closes_at' | 'response_limit' | 'retention_days'> {
  const opensAt = scheduleInstant(file.opens_at);
  const closesAt = scheduleInstant(file.closes_at);
  if (opensAt !== null && closesAt !== null && closesAt <= opensAt) throw new Error('Invalid schedule');
  if (file.response_limit !== null && (!Number.isSafeInteger(file.response_limit) || (file.response_limit as number) < 1 || (file.response_limit as number) > 1_000_000)) throw new Error('Invalid response limit');
  const retentionDays = file.retention_days;
  if (retentionDays !== null && (!Number.isSafeInteger(retentionDays) || (retentionDays as number) < 1 || (retentionDays as number) > 3_650)) throw new Error('Invalid retention');
  return { opens_at: opensAt, closes_at: closesAt, response_limit: file.response_limit as number | null, retention_days: retentionDays as number | null };
}

function scheduleInstant(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/u.test(value)) throw new Error('Invalid schedule');
  const date = new Date(value);
  const calendar = new Date(`${value.slice(0, 7)}-01T00:00:00Z`);
  calendar.setUTCMonth(Number(value.slice(5, 7)), 0);
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999 || Number(value.slice(8, 10)) < 1 || Number(value.slice(8, 10)) > calendar.getUTCDate() || Number(value.slice(11, 13)) > 23 || Number(value.slice(14, 16)) > 59 || Number(value.slice(17, 19)) > 59) throw new Error('Invalid schedule');
  return date.toISOString();
}

function confirmationRules(value: unknown): FormConfirmationRule[] {
  if (!Array.isArray(value) || value.length > 20) throw new Error('Invalid confirmations');
  const keys = new Set<string>();
  return value.map((raw) => {
    const item = record(raw);
    if (typeof item.key !== 'string' || keys.has(item.key) || typeof item.name !== 'string' || Object.keys(item).some((key) => !['key', 'name', 'match', 'conditions', 'confirmation'].includes(key))) throw new Error('Invalid confirmations');
    keys.add(item.key);
    return { key: string(item.key, 80, 1, true), name: string(item.name, 160, 1, true), ...conditionGroup({ match: item.match, conditions: item.conditions }), confirmation: confirmationDefinition(item.confirmation) };
  });
}

function conditionGroup(value: unknown): { match: 'all' | 'any'; conditions: FormConfirmationCondition[] } {
  const item = record(value);
  if ((item.match !== 'all' && item.match !== 'any') || !Array.isArray(item.conditions) || item.conditions.length > 20 || Object.keys(item).some((key) => !['match', 'conditions'].includes(key))) throw new Error('Invalid condition group');
  const conditions = item.conditions.map((condition) => {
    const entry = record(condition);
    if (typeof entry.field_key !== 'string' || !['equals', 'not_equals', 'contains', 'is_empty', 'is_not_empty'].includes(String(entry.operator)) || Object.keys(entry).some((key) => !['field_key', 'operator', 'value'].includes(key))) throw new Error('Invalid condition');
    const empty = entry.operator === 'is_empty' || entry.operator === 'is_not_empty';
    if (empty ? entry.value !== undefined : entry.value === undefined) throw new Error('Invalid condition value');
    return { field_key: string(entry.field_key, 100, 1), operator: entry.operator as FormConfirmationCondition['operator'], ...(empty ? {} : { value: string(entry.value, 500) }) };
  });
  return { match: item.match, conditions };
}

function notificationDefinitions(value: unknown): FormNotification[] {
  if (!Array.isArray(value) || value.length > 20) throw new Error('Invalid notifications');
  const keys = new Set<string>();
  return value.map((raw) => {
    const item = record(raw);
    const key = string(item.key, 80, 1, true);
    if (keys.has(key) || typeof item.enabled !== 'boolean' || !Array.isArray(item.to) || item.to.length < 1 || item.to.length > 20 || Object.keys(item).some((name) => !['key', 'enabled', 'to', 'subject', 'body', 'condition', 'attachments'].includes(name))) throw new Error('Invalid notification');
    keys.add(key);
    const to = item.to.map((recipient) => normalizeMailRecipient(string(recipient, 254, 1, true)));
    if (new Set(to).size !== to.length) throw new Error('Invalid notification');
    const subject = string(item.subject, 240, 1);
    const body = string(item.body, 8_000, 1);
    validateNotificationText(subject, body);
    return { key, enabled: item.enabled, to, subject, body, ...(item.condition === undefined ? {} : { condition: conditionGroup(item.condition) }), ...(item.attachments === undefined ? {} : { attachments: fieldKeys(item.attachments, 10) }) };
  });
}

function fieldKeys(value: unknown, maximum: number): string[] {
  if (!Array.isArray(value) || value.length > maximum || value.some(key => typeof key !== 'string' || !/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u.test(key)) || new Set(value).size !== value.length) throw new Error('Invalid field selection');
  return value;
}

function webhookDefinitions(value: unknown): FormWebhook[] {
  if (!Array.isArray(value) || value.length > 20) throw new Error('Invalid integrations');
  const keys = new Set<string>();
  return value.map(raw => {
    const item = record(raw);
    const key = string(item.key, 80, 1, true);
    const destination = string(item.destination, 120, 1, true);
    if (keys.has(key) || typeof item.enabled !== 'boolean' || !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/u.test(destination) || Object.keys(item).some(name => !['key', 'enabled', 'destination', 'fields'].includes(name))) throw new Error('Invalid integration');
    keys.add(key);
    return { key, enabled: item.enabled, destination, fields: fieldKeys(item.fields, 100) };
  });
}

function confirmationDefinition(value: unknown): FormConfirmation {
  const item = record(value);
  if (Object.keys(item).some((key) => !['type', 'message', 'page', 'url'].includes(key)) || (item.type !== 'page' && item.page !== undefined) || (item.type !== 'redirect' && item.url !== undefined)) throw new Error('Invalid confirmation');
  const message = string(item.message, 4_000, 1);
  if (item.type === 'message') return { type: 'message', message };
  if (item.type === 'page') {
    const page = string(item.page, 500, 1, true);
    if (!/^\/(?!\/)[^\s\\]*$/u.test(page)) throw new Error('Invalid page');
    return { type: 'page', message, page };
  }
  if (item.type === 'redirect') {
    const url = string(item.url, 2_000, 1, true);
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('Invalid redirect');
    return { type: 'redirect', message, url };
  }
  throw new Error('Invalid confirmation');
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid definition');
  return value as Record<string, unknown>;
}

function string(value: unknown, maximum: number, minimum = 0, trimmed = false): string {
  if (typeof value !== 'string' || [...value].length < minimum || [...value].length > maximum || (trimmed && (value.trim() !== value || !value.trim()))) throw new Error('Invalid definition');
  return value;
}
