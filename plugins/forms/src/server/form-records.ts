import { createHash } from 'node:crypto';
import type { FieldSchemaDefinition } from '@platform/field';
import type { PoolClient } from 'pg';
import type { TenantContext } from '@platform/api/tenancy';
import { InvalidStoredFormError } from './errors.ts';
import { confirmationInput, confirmationsInput, notificationsInput, webhooksInput, spamProtectionInput } from './validation.ts';
import { submissionSummaries } from './submission-summaries.ts';
import type { FormConfirmation, FormConfirmationRule, FormDefinition, FormNotification, FormSpamProtection, FormStatus, FormSummary, UpdateFormInput } from './types.ts';

export type FormRow = {
  opens_at: Date | null;
  closes_at: Date | null;
  response_limit: number | null;
  retention_days?: number | null;
  id: string;
  field_group_id: string;
  name: string;
  view_count: string;
  status: FormStatus;
  description: string;
  submit_label: string;
  save_and_continue: boolean;
  confirmation_message: string;
  confirmation_config: string | null;
  notifications_config: string | null;
  webhooks_config?: string | null;
  spam_protection_config?: string | null;
  submission_count: string;
  schema_updated_at: Date;
  created_at: Date;
  updated_at: Date;
};

export async function formById(
  client: PoolClient,
  tenant: TenantContext,
  formId: string,
): Promise<FormRow | undefined> {
  const result = await client.query<FormRow>(`
    ${formSelect()}
    WHERE form.id = $1::BIGINT AND form.network_id = $2::BIGINT AND form.site_id = $3::BIGINT
  `, [formId, tenant.network_id, tenant.site_id]);
  return result.rows[0];
}

export async function lockedFormById(
  client: PoolClient,
  tenant: TenantContext,
  formId: string,
  lock: 'UPDATE' | 'SHARE' = 'UPDATE',
): Promise<FormRow | undefined> {
  const result = await client.query<{id:string}>(`
    SELECT form.id::TEXT FROM form
    WHERE form.id = $1::BIGINT AND form.network_id = $2::BIGINT AND form.site_id = $3::BIGINT
    FOR ${lock} OF form
  `, [formId, tenant.network_id, tenant.site_id]);
  // Read metadata in a fresh statement after any lock wait; the earlier
  // statement snapshot may predate a concurrent definition replacement.
  return result.rows[0] ? formById(client,tenant,formId) : undefined;
}

export async function publishedFormById(
  client: PoolClient,
  tenant: TenantContext,
  formId: string,
): Promise<FormRow | undefined> {
  await client.query(`
    UPDATE form SET view_count = view_count + 1
    WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND site_id = $3::BIGINT AND status = 'published'
  `, [formId, tenant.network_id, tenant.site_id]);
  const result = await client.query<FormRow>(`
    ${formSelect()}
    WHERE form.id = $1::BIGINT AND form.network_id = $2::BIGINT AND form.site_id = $3::BIGINT
      AND form.status = 'published'
  `, [formId, tenant.network_id, tenant.site_id]);
  return result.rows[0];
}

export async function lockedPublishedFormById(
  client: PoolClient,
  tenant: TenantContext,
  formId: string,
): Promise<FormRow | undefined> {
  const lock = await client.query<{ locked: boolean }>(
    'SELECT lock_published_form($1::BIGINT, $2::BIGINT, $3::BIGINT) AS locked',
    [tenant.network_id, tenant.site_id, formId],
  );
  if (!lock.rows[0]?.locked) return undefined;
  const result = await client.query<FormRow>(`
    ${formSelect()}
    WHERE form.id = $1::BIGINT AND form.network_id = $2::BIGINT AND form.site_id = $3::BIGINT
      AND form.status = 'published'
  `, [formId, tenant.network_id, tenant.site_id]);
  return result.rows[0];
}

export function formSelect(): string {
  return `
    SELECT form.id::TEXT,
           form.field_group_id::TEXT,
           form.name,
           form.view_count::TEXT,
           form.status,
           form.opens_at, form.closes_at, form.response_limit,
           COALESCE((
             SELECT meta.value_integer FROM form_meta AS meta
             WHERE meta.form_id = form.id AND meta.meta_key = 'retention_days' AND meta.value_kind = 'integer'
           ), NULL)::INTEGER AS retention_days,
           COALESCE((
             SELECT meta.value_boolean FROM form_meta AS meta
             WHERE meta.form_id = form.id AND meta.meta_key = 'save_and_continue' AND meta.value_kind = 'boolean'
           ), FALSE) AS save_and_continue,
           COALESCE((
             SELECT meta.value_text FROM form_meta AS meta
             WHERE meta.form_id = form.id AND meta.meta_key = 'description' AND meta.value_kind = 'text'
           ), '') AS description,
           COALESCE((
             SELECT meta.value_text FROM form_meta AS meta
             WHERE meta.form_id = form.id AND meta.meta_key = 'submit_label' AND meta.value_kind = 'text'
           ), 'Submit') AS submit_label,
           COALESCE((
             SELECT meta.value_text FROM form_meta AS meta
             WHERE meta.form_id = form.id AND meta.meta_key = 'confirmation_message' AND meta.value_kind = 'text'
           ), 'Your response has been received.') AS confirmation_message,
           (
             SELECT meta.value_text FROM form_meta AS meta
             WHERE meta.form_id = form.id AND meta.meta_key = 'confirmation_config' AND meta.value_kind = 'text'
           ) AS confirmation_config,
           (
             SELECT meta.value_text FROM form_meta AS meta
             WHERE meta.form_id = form.id AND meta.meta_key = 'notifications_config' AND meta.value_kind = 'text'
           ) AS notifications_config,
           (
             SELECT meta.value_text FROM form_meta AS meta
             WHERE meta.form_id = form.id AND meta.meta_key = 'webhooks_config' AND meta.value_kind = 'text'
           ) AS webhooks_config,
           (
             SELECT meta.value_text FROM form_meta AS meta
             WHERE meta.form_id = form.id AND meta.meta_key = 'spam_protection_config' AND meta.value_kind = 'text'
           ) AS spam_protection_config,
           (SELECT COUNT(*)::TEXT FROM (
             ${submissionSummaries('form.network_id', 'form.site_id', 'form.id')}
           ) AS submissions) AS submission_count,
           COALESCE((
             SELECT MAX(schema_change.changed_at)
             FROM (
               SELECT schema_group.updated_at AS changed_at
               FROM field_groups AS schema_group
               JOIN field_groups AS root_group ON root_group.id = form.field_group_id
               WHERE schema_group.network_scope_id = root_group.network_scope_id
                 AND schema_group.site_scope_id = root_group.site_scope_id
                 AND schema_group.context_key = root_group.context_key
                 AND schema_group.schema_key = root_group.schema_key
               UNION ALL
               SELECT schema_field.updated_at
               FROM fields AS schema_field
               WHERE schema_field.root_group_id = form.field_group_id
               UNION ALL
               SELECT schema_meta.updated_at
               FROM field_meta AS schema_meta
               JOIN fields AS schema_field ON schema_field.id = schema_meta.field_id
               WHERE schema_field.root_group_id = form.field_group_id
             ) AS schema_change
           ), form.updated_at) AS schema_updated_at,
           form.created_at,
           form.updated_at
    FROM form
  `;
}

export function definition(row: FormRow, schema: FieldSchemaDefinition): FormDefinition {
  const summary = formSummary(row);
  const { submission_count: _submissionCount, view_count: _viewCount, updated_at: _updatedAt, revision: _summaryRevision, ...stable } = summary;
  const metadata = {
    opens_at: row.opens_at === null ? null : databaseTimestamp(row.opens_at),
    closes_at: row.closes_at === null ? null : databaseTimestamp(row.closes_at),
    response_limit: row.response_limit,
    retention_days: row.retention_days ?? null,
    description: row.description,
    save_and_continue: row.save_and_continue === true,
    submit_label: row.submit_label,
    confirmation_message: row.confirmation_message,
    ...(parseConfirmation(row.confirmation_config) ? { confirmation: parseConfirmation(row.confirmation_config) } : {}),
    ...(parseConfirmations(row.confirmation_config) ? { confirmations: parseConfirmations(row.confirmation_config) } : {}),
    ...(parseNotifications(row.notifications_config) ? { notifications: parseNotifications(row.notifications_config) } : {}),
    ...(parseWebhooks(row.webhooks_config) ? { webhooks: parseWebhooks(row.webhooks_config) } : {}),
    ...(parseSpamProtection(row.spam_protection_config) ? { spam_protection: parseSpamProtection(row.spam_protection_config) } : {}),
  };
  return { ...summary, ...metadata, schema, revision: revisionFor({ ...stable, ...metadata, schema }) };
}

export function formSummary(row: FormRow): FormSummary {
  if (!row.id || !row.field_group_id || !row.name || !['draft', 'published', 'archived'].includes(row.status)) {
    throw new InvalidStoredFormError();
  }
  const summary = {
    id: row.id,
    name: row.name,
    status: row.status,
    submission_count: databaseCount(row.submission_count),
    view_count: databaseCount(row.view_count),
    created_at: databaseTimestamp(row.created_at),
    updated_at: databaseTimestamp(row.updated_at),
  };
  return {
    ...summary,
    revision: revisionFor({
      ...summary,
      description: row.description,
      opens_at: row.opens_at === null ? null : databaseTimestamp(row.opens_at),
      closes_at: row.closes_at === null ? null : databaseTimestamp(row.closes_at),
      response_limit: row.response_limit,
      retention_days: row.retention_days ?? null,
      save_and_continue: row.save_and_continue === true,
      submit_label: row.submit_label,
      confirmation_message: row.confirmation_message,
      ...(parseConfirmation(row.confirmation_config) ? { confirmation: parseConfirmation(row.confirmation_config) } : {}),
      ...(parseConfirmations(row.confirmation_config) ? { confirmations: parseConfirmations(row.confirmation_config) } : {}),
      ...(parseNotifications(row.notifications_config) ? { notifications: parseNotifications(row.notifications_config) } : {}),
      ...(parseWebhooks(row.webhooks_config) ? { webhooks: parseWebhooks(row.webhooks_config) } : {}),
      ...(parseSpamProtection(row.spam_protection_config) ? { spam_protection: parseSpamProtection(row.spam_protection_config) } : {}),
      schema_updated_at: databaseTimestamp(row.schema_updated_at),
    }),
  };
}

export function matchesReplacement(current: FormDefinition, input: UpdateFormInput): boolean {
  return current.name === input.name
    && current.opens_at === input.opens_at && current.closes_at === input.closes_at && current.response_limit === input.response_limit
    && (current.retention_days ?? null) === (input.retention_days ?? null)
    && current.status === input.status
    && (current.save_and_continue === true) === (input.save_and_continue === true)
    && current.description === input.description
    && current.submit_label === input.submit_label
    && current.confirmation_message === input.confirmation_message
    && JSON.stringify(current.confirmation ?? null) === JSON.stringify(input.confirmation ?? null)
    && JSON.stringify(current.confirmations ?? null) === JSON.stringify(input.confirmations ?? null)
    && JSON.stringify(current.notifications ?? null) === JSON.stringify(input.notifications ?? null)
    && JSON.stringify(current.webhooks ?? null) === JSON.stringify(input.webhooks ?? null)
    && JSON.stringify(current.spam_protection ?? null) === JSON.stringify(input.spam_protection ?? null)
    && JSON.stringify(current.schema) === JSON.stringify(input.schema);
}

export function defaultFormMeta(): Pick<UpdateFormInput, 'description' | 'submit_label' | 'confirmation_message' | 'confirmation' | 'confirmations' | 'notifications' | 'webhooks' | 'spam_protection' | 'save_and_continue' | 'retention_days'> {
  return {
    description: '',
    save_and_continue: false,
    submit_label: 'Submit',
    confirmation_message: 'Your response has been received.',
    confirmation: { type: 'message', message: 'Your response has been received.' },
    confirmations: [],
    notifications: [],
    webhooks: [],
    spam_protection: { honeypot: false },
    retention_days: null,
  };
}

export async function replaceFormMeta(
  client: PoolClient,
  tenant: TenantContext,
  formId: string,
  input: Pick<UpdateFormInput, 'description' | 'submit_label' | 'confirmation_message' | 'confirmation' | 'confirmations' | 'notifications' | 'webhooks' | 'spam_protection' | 'save_and_continue' | 'retention_days'>,
): Promise<void> {
  await client.query(`
    INSERT INTO form_meta (network_id, site_id, form_id, meta_key, value_kind, value_boolean)
    VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, 'save_and_continue', 'boolean', $4)
    ON CONFLICT (form_id, meta_key) DO UPDATE SET value_kind = 'boolean', value_boolean = EXCLUDED.value_boolean,
      value_text = NULL, value_integer = NULL, value_decimal = NULL, value_timestamp = NULL, value_json = NULL
  `, [tenant.network_id, tenant.site_id, formId, input.save_and_continue === true]);
  const entries = [
    ['description', input.description],
    ['submit_label', input.submit_label],
    ['confirmation_message', input.confirmation_message],
  ] as const;
  for (const [key, value] of entries) {
    await client.query(`
      INSERT INTO form_meta (
        network_id, site_id, form_id, meta_key, value_kind, value_text
      ) VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, $4, 'text', $5)
      ON CONFLICT (form_id, meta_key)
      DO UPDATE SET value_kind = 'text', value_text = EXCLUDED.value_text,
                    value_integer = NULL, value_decimal = NULL,
                    value_boolean = NULL, value_timestamp = NULL, value_json = NULL
    `, [tenant.network_id, tenant.site_id, formId, key, value]);
  }
  if (input.retention_days == null) await client.query(`
    DELETE FROM form_meta WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
      AND form_id = $3::BIGINT AND meta_key = 'retention_days'
  `, [tenant.network_id, tenant.site_id, formId]);
  else await client.query(`
    INSERT INTO form_meta (network_id, site_id, form_id, meta_key, value_kind, value_integer)
    VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, 'retention_days', 'integer', $4::INTEGER)
    ON CONFLICT (form_id, meta_key) DO UPDATE SET value_kind = 'integer', value_integer = EXCLUDED.value_integer,
      value_text = NULL, value_boolean = NULL, value_decimal = NULL, value_timestamp = NULL, value_json = NULL
  `, [tenant.network_id, tenant.site_id, formId, input.retention_days]);
  {
    await client.query(`
      INSERT INTO form_meta (network_id, site_id, form_id, meta_key, value_kind, value_text)
      VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, 'webhooks_config', 'text', $4)
      ON CONFLICT (form_id, meta_key) DO UPDATE SET value_kind = 'text', value_text = EXCLUDED.value_text,
        value_integer = NULL, value_decimal = NULL, value_boolean = NULL, value_timestamp = NULL, value_json = NULL
    `, [tenant.network_id, tenant.site_id, formId, JSON.stringify(input.webhooks ?? [])]);
  }
  {
    const confirmation = {
      ...(input.confirmation ?? { type: 'message' as const, message: input.confirmation_message }),
      rules: input.confirmations ?? [],
    };
    await client.query(`
      INSERT INTO form_meta (network_id, site_id, form_id, meta_key, value_kind, value_text)
      VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, 'confirmation_config', 'text', $4)
      ON CONFLICT (form_id, meta_key) DO UPDATE SET value_kind = 'text', value_text = EXCLUDED.value_text,
        value_integer = NULL, value_decimal = NULL, value_boolean = NULL, value_timestamp = NULL, value_json = NULL
    `, [tenant.network_id, tenant.site_id, formId, JSON.stringify(confirmation)]);
  }
  {
    await client.query(`
      INSERT INTO form_meta (network_id, site_id, form_id, meta_key, value_kind, value_text)
      VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, 'notifications_config', 'text', $4)
      ON CONFLICT (form_id, meta_key) DO UPDATE SET value_kind = 'text', value_text = EXCLUDED.value_text,
        value_integer = NULL, value_decimal = NULL, value_boolean = NULL, value_timestamp = NULL, value_json = NULL
    `, [tenant.network_id, tenant.site_id, formId, JSON.stringify(input.notifications ?? [])]);
  }
  {
    await client.query(`
      INSERT INTO form_meta (network_id, site_id, form_id, meta_key, value_kind, value_text)
      VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, 'spam_protection_config', 'text', $4)
      ON CONFLICT (form_id, meta_key) DO UPDATE SET value_kind = 'text', value_text = EXCLUDED.value_text,
        value_integer = NULL, value_decimal = NULL, value_boolean = NULL, value_timestamp = NULL, value_json = NULL
    `, [tenant.network_id, tenant.site_id, formId, JSON.stringify(input.spam_protection ?? { honeypot: false })]);
  }
}

function parseSpamProtection(value: string | null | undefined): FormSpamProtection | undefined {
  if (value === null || value === undefined) return undefined;
  try { return spamProtectionInput(JSON.parse(value)); }
  catch { throw new InvalidStoredFormError(); }
}

function parseConfirmation(value: string | null): FormConfirmation | undefined {
  if (value === null || value === undefined) return undefined;
  try {
    const { rules: _rules, ...confirmation } = JSON.parse(value);
    return confirmationInput(confirmation);
  } catch { throw new InvalidStoredFormError(); }
}

function parseConfirmations(value: string | null): FormConfirmationRule[] | undefined {
  if (value === null || value === undefined) return undefined;
  try {
    const parsed = JSON.parse(value);
    return confirmationsInput(parsed.rules ?? []);
  } catch { throw new InvalidStoredFormError(); }
}

function parseNotifications(value: string | null): FormNotification[] | undefined {
  if (value === null || value === undefined) return undefined;
  try { return notificationsInput(JSON.parse(value)); }
  catch { throw new InvalidStoredFormError(); }
}

function parseWebhooks(value: string | null | undefined): import('./types.ts').FormWebhook[] | undefined {
  if (value === null || value === undefined) return undefined;
  try { return webhooksInput(JSON.parse(value)); }
  catch { throw new InvalidStoredFormError(); }
}

export function databaseTimestamp(value: Date): string {
  if (!(value instanceof Date) || Number.isNaN(value.valueOf())) throw new InvalidStoredFormError();
  return value.toISOString();
}

export function databaseCount(value: string | undefined): number {
  if (value === undefined || !/^(?:0|[1-9][0-9]*)$/u.test(value)) throw new InvalidStoredFormError();
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count < 0) throw new InvalidStoredFormError();
  return count;
}

function revisionFor(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('base64url');
}
