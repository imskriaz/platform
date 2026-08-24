import { randomUUID } from 'node:crypto';
import type { FieldSchemaDefinition } from '@alumnicommons/field';
import type { PoolClient } from 'pg';
import { withTransaction } from '../../database/pool.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import {
  FormNotFoundError,
  FormRevisionConflictError,
  FormSlugConflictError,
  InvalidFormInputError,
  InvalidStoredFormError,
} from './errors.ts';
import {
  databaseCount,
  databaseErrorCode,
  databaseTimestamp,
  defaultFormMeta,
  definition,
  formById,
  formSelect,
  formSummary,
  lockedFormById,
  lockedPublishedFormBySlug,
  matchesReplacement,
  publishedFormBySlug,
  replaceFormMeta,
  type FormRow,
} from './form-records.ts';
import { storeSubmission } from './submission-persistence.ts';
import type {
  CreateFormInput,
  FormDefinition,
  FormPage,
  FormSubmissionPage,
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

export class PostgreSQLFormsRepository implements FormsRepositoryContract {
  readonly #schemas: FormsFieldSchemaStore;
  readonly #runTransaction: FormsTransactionRunner;

  constructor(
    schemas: FormsFieldSchemaStore,
    runTransaction: FormsTransactionRunner = withTransaction,
  ) {
    this.#schemas = schemas;
    this.#runTransaction = runTransaction;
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
          AND ($4::TEXT IS NULL OR name ILIKE $4::TEXT ESCAPE '\' OR slug ILIKE $4::TEXT ESCAPE '\')
      `, [tenant.network_id, tenant.site_id, status, search]);
      const rows = await client.query<FormRow>(`
        ${formSelect()}
        WHERE form.network_id = $1::BIGINT AND form.site_id = $2::BIGINT
          AND ($3::TEXT IS NULL OR form.status = $3::TEXT)
          AND ($4::TEXT IS NULL OR form.name ILIKE $4::TEXT ESCAPE '\' OR form.slug ILIKE $4::TEXT ESCAPE '\')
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
    slug: string,
  ): Promise<FormDefinition> {
    return this.#runTransaction(context.transactionContext, async (client) => {
      const row = await publishedFormBySlug(client, tenant, slug);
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
        [],
      );
      assertStoredFormSchema(stored.schema);
      try {
        const result = await client.query<{ id: string }>(`
          INSERT INTO form (
            network_id, site_id, field_group_id, created_by_user_id,
            name, slug, status
          ) VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, $4::BIGINT, $5, $6, 'draft')
          RETURNING id::TEXT
        `, [
          tenant.network_id,
          tenant.site_id,
          stored.rootGroupId,
          creatorId(context),
          input.name,
          input.slug,
        ]);
        const formId = result.rows[0]?.id;
        if (!formId) throw new Error('PostgreSQL did not return the created Form.');
        await replaceFormMeta(client, tenant, formId, defaultFormMeta());
        const row = await formById(client, tenant, formId);
        if (!row) throw new Error('PostgreSQL did not return the created Form.');
        return definition(row, stored.schema);
      } catch (error) {
        if (databaseErrorCode(error) === '23505') throw new FormSlugConflictError();
        throw error;
      }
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
      try {
        const result = await client.query<{ id: string }>(`
          UPDATE form
          SET name = $4, slug = $5, status = $6
          WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND site_id = $3::BIGINT
          RETURNING id::TEXT
        `, [formId, tenant.network_id, tenant.site_id, input.name, input.slug, input.status]);
        if (!result.rows[0]) throw new FormRevisionConflictError();
        await replaceFormMeta(client, tenant, formId, input);
        const updated = await formById(client, tenant, formId);
        if (!updated) throw new FormRevisionConflictError();
        return definition(updated, schema);
      } catch (error) {
        if (databaseErrorCode(error) === '23505') throw new FormSlugConflictError();
        throw error;
      }
    });
  }

  submit(
    tenant: TenantContext,
    context: FormsRequestContext,
    slug: string,
    submissionKey: string,
    expectedRevision: string,
    assertActive: (client: PoolClient) => Promise<void>,
    prepare: (
      schema: FieldSchemaDefinition,
      client: PoolClient,
    ) => Promise<readonly NormalizedFormAnswer[]>,
  ): Promise<FormSubmissionReceipt> {
    return this.#runTransaction(context.transactionContext, async (client) => {
      const row = await lockedPublishedFormBySlug(client, tenant, slug);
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
      return storeSubmission(client, tenant, row.id, submissionKey, submitterId, await prepare(schema, client));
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
      const count = await client.query<CountRow>(`
        SELECT COUNT(DISTINCT submission_key)::TEXT AS total
        FROM form_data
        WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND form_id = $3::BIGINT
      `, [tenant.network_id, tenant.site_id, formId]);
      const rows = await client.query<SubmissionSummaryRow>(`
        SELECT submission_key::TEXT,
               submitted_by_user_id::TEXT,
               MIN(submitted_at) AS submitted_at,
               COUNT(*)::TEXT AS answer_count
        FROM form_data
        WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND form_id = $3::BIGINT
        GROUP BY submission_key, submitted_by_user_id
        ORDER BY MIN(submitted_at) DESC, submission_key DESC
        LIMIT $4::INTEGER OFFSET $5::INTEGER
      `, [tenant.network_id, tenant.site_id, formId, page.limit, page.offset]);
      return {
        items: rows.rows.map((row) => ({
          submission_key: row.submission_key,
          submitted_by_user_id: row.submitted_by_user_id,
          submitted_at: databaseTimestamp(row.submitted_at),
          answer_count: databaseCount(row.answer_count),
        })),
        page: { ...page, total: databaseCount(count.rows[0]?.total) },
      };
    });
  }

  async #definition(client: PoolClient, row: FormRow): Promise<FormDefinition> {
    const schema = await this.#schemas.read(client, row.field_group_id);
    assertStoredFormSchema(schema);
    return definition(row, schema);
  }
}

function creatorId(context: FormsRequestContext): string | null {
  return context.actor?.networkMember === true ? context.actor.userId : null;
}

function escapedSearch(value: string): string {
  return value.replace(/[\\%_]/gu, (character) => `\\${character}`);
}
