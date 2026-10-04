import { randomUUID } from 'node:crypto';
import { createFieldGroupDefinition, type FieldSchemaDefinition } from '@platform/field';
import type { PoolClient } from 'pg';
import { withTransaction } from '../../database/pool.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import {
  FormNotFoundError,
  FormRevisionConflictError,
  InvalidFormInputError,
  InvalidStoredFormError,
  FormSubmissionNotFoundError,
} from './errors.ts';
import {
  databaseCount,
  databaseTimestamp,
  defaultFormMeta,
  definition,
  formById,
  formSelect,
  formSummary,
  lockedFormById,
  lockedPublishedFormById,
  matchesReplacement,
  publishedFormById,
  replaceFormMeta,
  type FormRow,
} from './form-records.ts';
import { storeSubmission } from './submission-persistence.ts';
import { queueFormNotifications } from './submission-notifications.ts';
import type {
  CreateFormInput,
  FormDefinition,
  FormPage,
  FormSubmissionPage,
  FormSubmissionDetail,
  FormSubmissionReceipt,
  FormsFieldSchemaStore,
  FormsListInput,
  NormalizedFormAnswer,
  FormsPageInput,
  FormsRepositoryContract,
  FormsRequestContext,
  FormsTransactionRunner,
  UpdateFormInput,
} from './types.ts';
import { assertStoredFormSchema } from './validation.ts';

type CountRow = { total: string };

type SubmissionSummaryRow = {
  submission_key: string;
  submitted_by_user_id: string | null;
  submitted_at: Date;
  answer_count: string;
};
type SubmissionAnswerRow = {
  field_key: string;
  occurrence_path: string[];
  value_kind: NormalizedFormAnswer['valueKind'];
  value_text: string | null;
  value_integer: string | null;
  value_decimal: string | null;
  value_boolean: boolean | null;
  value_timestamp: Date | null;
  value_json: unknown | null;
  submitted_by_user_id: string | null;
  submitted_at: Date;
};

export class PostgreSQLFormsRepository implements FormsRepositoryContract {
  readonly #schemas: FormsFieldSchemaStore;
  readonly #runTransaction: FormsTransactionRunner;
  readonly #queueNotifications: typeof queueFormNotifications;

  constructor(
    schemas: FormsFieldSchemaStore,
    runTransaction: FormsTransactionRunner = withTransaction,
    queueNotifications: typeof queueFormNotifications = queueFormNotifications,
  ) {
    this.#schemas = schemas;
    this.#runTransaction = runTransaction;
    this.#queueNotifications = queueNotifications;
  }

  list(
    tenant: TenantContext,
    context: FormsRequestContext,
    input: FormsListInput,
  ): Promise<FormPage> {
    return this.#runTransaction(context.transactionContext, async (client) => {
      const status = input.status ?? null;
      const search = input.search ? `%${escapedSearch(input.search)}%` : null;
      const count = await client.query<CountRow>(`
        SELECT COUNT(*)::TEXT AS total
        FROM form
        WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
          AND ($3::TEXT IS NULL OR status = $3::TEXT)
          AND ($4::TEXT IS NULL OR name ILIKE $4::TEXT ESCAPE '\')
      `, [tenant.network_id, tenant.site_id, status, search]);
      const rows = await client.query<FormRow>(`
        ${formSelect()}
        WHERE form.network_id = $1::BIGINT AND form.site_id = $2::BIGINT
          AND ($3::TEXT IS NULL OR form.status = $3::TEXT)
          AND ($4::TEXT IS NULL OR form.name ILIKE $4::TEXT ESCAPE '\')
        ORDER BY form.id DESC
        LIMIT $5::INTEGER OFFSET $6::INTEGER
      `, [tenant.network_id, tenant.site_id, status, search, input.limit, input.offset]);
      return {
        items: rows.rows.map(formSummary),
        page: { limit: input.limit, offset: input.offset, total: databaseCount(count.rows[0]?.total) },
      };
    });
  }

  get(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
  ): Promise<FormDefinition> {
    return this.#runTransaction(context.transactionContext, async (client) => {
      const row = await formById(client, tenant, formId);
      if (!row) throw new FormNotFoundError();
      return this.#definition(client, row);
    });
  }

  getPublished(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
  ): Promise<FormDefinition> {
    return this.#runTransaction(context.transactionContext, async (client) => {
      const row = await publishedFormById(client, tenant, formId);
      if (!row) throw new FormNotFoundError();
      return this.#definition(client, row);
    });
  }

  create(
    tenant: TenantContext,
    context: FormsRequestContext,
    input: CreateFormInput,
  ): Promise<FormDefinition> {
    return this.#runTransaction(context.transactionContext, async (client) => {
      const stored = await this.#schemas.create(
        client,
        { networkId: tenant.network_id, siteId: tenant.site_id },
        `form-${randomUUID()}`,
        [{
          ...createFieldGroupDefinition({ key: 'page_1', label: 'Page 1' }),
          step: { key: 'page_1_step', label: 'Page 1', sort_order: 0 },
        }],
      );
      assertStoredFormSchema(stored.schema);
      const result = await client.query<{ id: string }>(`
        INSERT INTO form (
          network_id, site_id, field_group_id, created_by_user_id,
          name, status
        ) VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, $4::BIGINT, $5, 'draft')
        RETURNING id::TEXT
      `, [
        tenant.network_id,
        tenant.site_id,
        stored.rootGroupId,
        creatorId(context),
        input.name,
      ]);
      const formId = result.rows[0]?.id;
      if (!formId) throw new Error('PostgreSQL did not return the created Form.');
      await replaceFormMeta(client, tenant, formId, defaultFormMeta());
      const row = await formById(client, tenant, formId);
      if (!row) throw new Error('PostgreSQL did not return the created Form.');
      return definition(row, stored.schema);
    });
  }

  replace(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
    input: UpdateFormInput,
  ): Promise<FormDefinition> {
    return this.#runTransaction(context.transactionContext, async (client) => {
      const row = await lockedFormById(client, tenant, formId);
      if (!row) throw new FormNotFoundError();
      await this.#schemas.lockForWrite(client, row.field_group_id);
      const current = await this.#definition(client, row);
      if (current.revision !== input.revision) {
        if (matchesReplacement(current, input)) return current;
        throw new FormRevisionConflictError();
      }
      if (input.schema.schema_key !== current.schema.schema_key) throw new InvalidFormInputError();
      const schema = await this.#schemas.replace(client, row.field_group_id, input.schema.groups);
      assertStoredFormSchema(schema);
      const result = await client.query<{ id: string }>(`
        UPDATE form
        SET name = $4, status = $5
        WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND site_id = $3::BIGINT
        RETURNING id::TEXT
      `, [formId, tenant.network_id, tenant.site_id, input.name, input.status]);
      if (!result.rows[0]) throw new FormRevisionConflictError();
      await replaceFormMeta(client, tenant, formId, input);
      const updated = await formById(client, tenant, formId);
      if (!updated) throw new FormRevisionConflictError();
      return definition(updated, schema);
    });
  }

  submit(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
    submissionKey: string,
    expectedRevision: string,
    assertActive: (client: PoolClient) => Promise<void>,
    prepare: (
      schema: FieldSchemaDefinition,
      client: PoolClient,
    ) => Promise<readonly NormalizedFormAnswer[]>,
  ): Promise<FormSubmissionReceipt> {
    return this.#runTransaction({ ...context.transactionContext, notificationDelivery: true }, async (client) => {
      const row = await lockedPublishedFormById(client, tenant, formId);
      if (!row) throw new FormNotFoundError();
      await assertActive(client);
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `${row.id}:${submissionKey}`,
      ]);
      await this.#schemas.lockForRead(client, row.field_group_id);
      const schema = await this.#schemas.read(client, row.field_group_id);
      assertStoredFormSchema(schema);
      const current = definition(row, schema);
      if (current.revision !== expectedRevision) throw new FormRevisionConflictError();
      const submitterId = context.actor?.networkMember === true ? context.actor.userId : undefined;
      if (!submitterId) throw new InvalidStoredFormError();
      const answers = await prepare(schema, client);
      const receipt = await storeSubmission(client, tenant, row.id, submissionKey, submitterId, answers);
      if (!receipt.replayed) await this.#queueNotifications(client, tenant, current, receipt, answers);
      return receipt;
    });
  }

  listSubmissions(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
    page: FormsPageInput,
  ): Promise<FormSubmissionPage> {
    return this.#runTransaction(context.transactionContext, async (client) => {
      if (!await formById(client, tenant, formId)) throw new FormNotFoundError();
      const search = page.search ? `%${escapedSearch(page.search)}%` : null;
      const count = await client.query<CountRow>(`
        SELECT COUNT(DISTINCT submission_key)::TEXT AS total
        FROM form_data
        WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND form_id = $3::BIGINT
          AND ($4::TEXT IS NULL OR submission_key::TEXT ILIKE $4 OR COALESCE(submitted_by_user_id::TEXT, '') ILIKE $4)
      `, [tenant.network_id, tenant.site_id, formId, search]);
      const rows = await client.query<SubmissionSummaryRow>(`
        SELECT submission_key::TEXT,
               submitted_by_user_id::TEXT,
               MIN(submitted_at) AS submitted_at,
               COUNT(*)::TEXT AS answer_count
        FROM form_data
        WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND form_id = $3::BIGINT
          AND ($4::TEXT IS NULL OR submission_key::TEXT ILIKE $4 OR COALESCE(submitted_by_user_id::TEXT, '') ILIKE $4)
        GROUP BY submission_key, submitted_by_user_id
        ORDER BY MIN(submitted_at) DESC, submission_key DESC
        LIMIT $5::INTEGER OFFSET $6::INTEGER
      `, [tenant.network_id, tenant.site_id, formId, search, page.limit, page.offset]);
      return {
        items: rows.rows.map((row) => ({
          submission_key: row.submission_key,
          submitted_by_user_id: row.submitted_by_user_id,
          submitted_at: databaseTimestamp(row.submitted_at),
          answer_count: databaseCount(row.answer_count),
        })),
        page: { limit: page.limit, offset: page.offset, total: databaseCount(count.rows[0]?.total) },
      };
    });
  }

  getSubmission(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
    submissionKey: string,
  ): Promise<FormSubmissionDetail> {
    return this.#runTransaction(context.transactionContext, async (client) => {
      if (!await formById(client, tenant, formId)) throw new FormNotFoundError();
      const result = await client.query<SubmissionAnswerRow>(`
        SELECT field.field_key, data.occurrence_path, data.value_kind,
               data.value_text, data.value_integer::TEXT, data.value_decimal::TEXT,
               data.value_boolean, data.value_timestamp, data.value_json,
               data.submitted_by_user_id::TEXT, data.submitted_at
        FROM form_data AS data
        JOIN fields AS field ON field.id = data.field_id
        WHERE data.network_id = $1::BIGINT AND data.site_id = $2::BIGINT
          AND data.form_id = $3::BIGINT AND data.submission_key = $4::UUID
        ORDER BY field.field_key, data.occurrence_path
      `, [tenant.network_id, tenant.site_id, formId, submissionKey]);
      const first = result.rows[0];
      if (!first) throw new FormSubmissionNotFoundError();
      return {
        submission_key: submissionKey,
        submitted_by_user_id: first.submitted_by_user_id,
        submitted_at: databaseTimestamp(first.submitted_at),
        answer_count: result.rows.length,
        answers: result.rows.map((row) => ({
          field_key: row.field_key,
          occurrence_path: row.occurrence_path,
          value_kind: row.value_kind,
          value: storedAnswerValue(row),
        })),
      };
    });
  }

  async #definition(client: PoolClient, row: FormRow): Promise<FormDefinition> {
    const schema = await this.#schemas.read(client, row.field_group_id);
    assertStoredFormSchema(schema);
    return definition(row, schema);
  }
}

function storedAnswerValue(row: SubmissionAnswerRow): unknown {
  switch (row.value_kind) {
    case 'text': return row.value_text;
    case 'integer': return row.value_integer;
    case 'decimal': return row.value_decimal;
    case 'boolean': return row.value_boolean;
    case 'timestamp': return row.value_timestamp ? databaseTimestamp(row.value_timestamp) : null;
    case 'json': return row.value_json;
    default: throw new InvalidStoredFormError();
  }
}

function creatorId(context: FormsRequestContext): string | null {
  return context.actor?.networkMember === true ? context.actor.userId : null;
}

function escapedSearch(value: string): string {
  return value.replace(/[\\%_]/gu, (character) => `\\${character}`);
}
