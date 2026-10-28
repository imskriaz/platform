import { FormExportCapacityError, formExportPolicy, submissionExportHeader, submissionExportLine } from './export.ts';
import { createHash, randomUUID } from 'node:crypto';
import { formDraftPolicy } from '@platform/api-client/form-draft-policy';
import { createFieldGroupDefinition, fieldSubmissionProvenance, flattenFields, processFieldSubmission, type FieldGroupDefinition, type FieldSchemaDefinition } from '@platform/field';
import { answerInput } from './submission-values.ts';
import type { PoolClient } from 'pg';
import { withTransaction } from '@platform/api/database';
import type { TenantContext } from '@platform/api/tenancy';
import {
  FormNotFoundError,
  FormRevisionConflictError,
  InvalidFormInputError,
  InvalidStoredFormError,
  FormsForbiddenError,
  FormSubmissionNotFoundError,
  FormSubmissionConflictError,
  FormDraftNotFoundError,
  FormDraftExpiredError,
  FormDraftConflictError,
  FormUnavailableError,
  FormTemplateConflictError,
  FormTemplateCapacityError,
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
import { submissionSummaries } from './submission-summaries.ts';
import { duplicateSavedForm, independentGroups } from './duplication.ts';
import { getFormCreationCommand,runFormCreationCommand } from './creation-commands.ts';
import { formStarterTemplate, listFormStarterTemplates } from './starter-templates.ts';
import { submissionConfirmation } from './submission-confirmation.ts';
import { assertNoHistoricalSubmission, reserveReceipt, storedReceipt } from './submission-receipts.ts';
import { queueFormNotifications } from './submission-notifications.ts';
import { recordAcceptedSubmission, redactSubmission } from './lifecycle.ts';
import { FormAttachmentStore, formAttachmentMetadata } from './attachments.ts';
import type {
  CreateFormInput,
  FormDefinition,
  FormPage,
  FormSubmissionPage,
  FormDraftPage,
  FormSubmissionDetailRecord,
  FormSubmissionAuditPage,
  FormSubmissionReceipt,
  FormAnswerInput,
  FormsFieldSchemaStore,
  FormsListInput,
  NormalizedFormAnswer,
  FormsPageInput,
  FormsRepositoryContract,
  FormsRequestContext,
  FormsTransactionRunner,
  FormTemplatePage,
  FormTemplateSummary,
  SaveFormTemplateInput,
  UpdateFormInput,
} from './types.ts';
import { assertStoredFormSchema, formTemplateKey } from './validation.ts';

type CountRow = { total: string };

type SubmissionSummaryRow = {
  submission_key: string;
  submitted_by_user_id: string | null;
  submitted_at: Date;
  answer_count: string;
  state: 'active' | 'redacted';
};
type SubmissionAnswerRow = {
  field_key: string;
  field_label: string;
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
  attachment_id?: string | null;
  attachment_file_name?: string | null;
  attachment_mime_type?: string | null;
  attachment_size_bytes?: string;
  attachment_expires_at?: Date;
};

function templateSummary(input: { key: string; label: string; description: string; schema: FieldSchemaDefinition; custom: boolean }): FormTemplateSummary {
  return { key: input.key, label: input.label, description: input.description, field_count: flattenFields(input.schema.groups).filter((field) => !field.input.remove_field).length, custom: input.custom };
}

export class PostgreSQLFormsRepository implements FormsRepositoryContract {
  readonly #schemas: FormsFieldSchemaStore;
  readonly #runTransaction: FormsTransactionRunner;
  readonly #queueNotifications: typeof queueFormNotifications;
  readonly attachments: FormAttachmentStore;

  constructor(
    schemas: FormsFieldSchemaStore,
    runTransaction: FormsTransactionRunner = withTransaction,
    queueNotifications: typeof queueFormNotifications = queueFormNotifications,
    attachments = new FormAttachmentStore(schemas, runTransaction),
  ) {
    this.#schemas = schemas;
    this.#runTransaction = runTransaction;
    this.#queueNotifications = queueNotifications;
    this.attachments = attachments;
  }

  listTemplates(tenant: TenantContext, context: FormsRequestContext): Promise<FormTemplatePage> {
    return this.#runTransaction(context.transactionContext, async (client) => {
      const rows = await client.query<{ template_key: string; name: string; description: string; schema: FieldSchemaDefinition }>(`
        SELECT template_key, name, description, schema
        FROM form_template
        WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND owner_user_id=$3::BIGINT
        ORDER BY updated_at DESC, id DESC LIMIT 97
      `, [tenant.network_id, tenant.site_id, context.actor?.userId ?? context.transactionContext.userId]);
      return { items: [...listFormStarterTemplates().items, ...rows.rows.map((row) => templateSummary({ key: row.template_key, label: row.name, description: row.description, schema: row.schema, custom: true }))] };
    });
  }

  saveTemplate(tenant: TenantContext, context: FormsRequestContext, input: SaveFormTemplateInput): Promise<FormTemplateSummary> {
    const owner = context.actor?.userId ?? context.transactionContext.userId;
    if (!owner) return Promise.reject(new FormsForbiddenError());
    const key = `user-${randomUUID()}`;
    return this.#runTransaction(context.transactionContext, async (client) => {
      const scope = [tenant.network_id, tenant.site_id, owner];
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`form-template:${scope.join(':')}`]);
      const existing = await client.query<{ template_key: string; name: string; description: string; matches: boolean }>(`
        SELECT template_key, name, description, (description=$5 AND schema=$6::JSONB) AS matches
        FROM form_template WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND owner_user_id=$3::BIGINT AND name=$4
      `, [...scope, input.name, input.description, JSON.stringify(input.schema)]);
      if (existing.rows[0]) {
        const row = existing.rows[0];
        if (!row.matches) throw new FormTemplateConflictError();
        return templateSummary({ key: row.template_key, label: row.name, description: row.description, schema: input.schema, custom: true });
      }
      let result;
      try { result = await client.query<{ template_key: string; name: string; description: string }>(`
        INSERT INTO form_template (network_id, site_id, owner_user_id, template_key, name, description, schema)
        VALUES ($1::BIGINT,$2::BIGINT,$3::BIGINT,$4,$5,$6,$7::JSONB)
        RETURNING template_key, name, description
      `, [...scope, key, input.name, input.description, JSON.stringify(input.schema)]); }
      catch (error) {
        const failure = error as { code?: string; constraint?: string };
        if (failure.code === 'P0001' && failure.constraint === 'form_template_capacity') throw new FormTemplateCapacityError();
        if (failure.code === '23505' && failure.constraint === 'form_template_name_unique') throw new FormTemplateConflictError();
        throw error;
      }
      const row = result.rows[0];
      if (!row) throw new Error('PostgreSQL did not return the saved Form template.');
      return templateSummary({ key: row.template_key, label: row.name, description: row.description, schema: input.schema, custom: true });
    });
  }

  deleteTemplate(tenant: TenantContext, context: FormsRequestContext, rawKey: string): Promise<boolean> {
    const key = formTemplateKey(rawKey);
    if (!key.startsWith('user-')) return Promise.resolve(false);
    return this.#runTransaction(context.transactionContext, async (client) => {
      const result = await client.query(`DELETE FROM form_template WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND owner_user_id=$3::BIGINT AND template_key=$4`, [tenant.network_id, tenant.site_id, context.actor?.userId ?? context.transactionContext.userId, key]);
      return result.rowCount === 1;
    });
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
      return { ...await this.#definition(client, row), availability: await submissionAvailability(client, tenant, formId) };
    });
  }

  create(
    tenant: TenantContext,
    context: FormsRequestContext,
    input: CreateFormInput,
    authorize: (client: PoolClient) => Promise<void>,
  ): Promise<FormDefinition> {
    const requester=context.actor?.userId??context.transactionContext.userId;
    if(!requester)return Promise.reject(new FormsForbiddenError());
    return this.#runTransaction(context.transactionContext, async (client) => runFormCreationCommand(client,tenant,requester,input.command_key,{action:'create',value:input.name,sourceFormId:null,...(input.template_key ? { templateKey: input.template_key } : {})},this.#schemas,authorize,async()=>{
      const template = input.template_key ? await this.#template(client, tenant, context, input.template_key) : undefined;
      const stored = await this.#schemas.create(
        client,
        { networkId: tenant.network_id, siteId: tenant.site_id },
        `form-${randomUUID()}`,
        template?.groups ?? [{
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
      await replaceFormMeta(client, tenant, formId, { ...defaultFormMeta(), ...(template ? { description: template.description } : {}) });
      const row = await formById(client, tenant, formId);
      if (!row) throw new Error('PostgreSQL did not return the created Form.');
      return definition(row, stored.schema);
    }));
  }

  getCreation(tenant:TenantContext,context:FormsRequestContext,commandKey:string,authorize:(client:PoolClient)=>Promise<void>):Promise<FormDefinition> {
    const requester=context.actor?.userId??context.transactionContext.userId;
    if(!requester)return Promise.reject(new FormsForbiddenError());
    return this.#runTransaction(context.transactionContext,client=>getFormCreationCommand(client,tenant,requester,commandKey,this.#schemas,authorize));
  }

  duplicate(tenant:TenantContext,context:FormsRequestContext,sourceFormId:string,commandKey:string,authorize:(client:PoolClient)=>Promise<void>):Promise<FormDefinition> {
    const requester=context.actor?.userId??context.transactionContext.userId;
    if (!requester) return Promise.reject(new FormsForbiddenError());
    return this.#runTransaction(context.transactionContext,client=>duplicateSavedForm(client,tenant,requester,creatorId(context),sourceFormId,commandKey,this.#schemas,authorize));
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
        SET name = $4, status = $5, opens_at = $6::TIMESTAMPTZ, closes_at = $7::TIMESTAMPTZ, response_limit = $8::INTEGER
        WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND site_id = $3::BIGINT
        RETURNING id::TEXT
      `, [formId, tenant.network_id, tenant.site_id, input.name, input.status, input.opens_at, input.closes_at, input.response_limit]);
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
    requestFingerprint: string,
    assertActive: (client: PoolClient) => Promise<void>,
    prepare: (
      schema: FieldSchemaDefinition,
      client: PoolClient,
      current?: FormDefinition,
    ) => Promise<readonly NormalizedFormAnswer[]>,
    completedDraftHash?: Buffer,
    completedDraftVersion?: string,
    honeypot?: string,
  ): Promise<FormSubmissionReceipt> {
    return this.#runTransaction({ ...context.transactionContext, notificationDelivery: true }, async (client) => {
      await assertActive(client);
      const submitterId = context.actor?.networkMember === true ? context.actor.userId : undefined;
      if (!submitterId) throw new InvalidStoredFormError();
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `form-submission:${tenant.network_id}:${tenant.site_id}:${formId}:${submissionKey}`,
      ]);
      const accepted = await storedReceipt(client, tenant, formId, submissionKey, submitterId);
      if (accepted) {
        if (accepted.fingerprint !== requestFingerprint) throw new FormSubmissionConflictError();
        return accepted.receipt;
      }
      await assertNoHistoricalSubmission(client, tenant, formId, submissionKey, submitterId);
      const row = await lockedPublishedFormById(client, tenant, formId);
      if (!row) throw new FormNotFoundError();
      await this.#schemas.lockForRead(client, row.field_group_id);
      const schema = await this.#schemas.read(client, row.field_group_id);
      assertStoredFormSchema(schema);
      const current = definition(row, schema);
      if (current.revision !== expectedRevision) throw new FormRevisionConflictError();
      if (current.spam_protection?.honeypot === true && (honeypot ?? '').trim() !== '') throw new InvalidFormInputError();
      // Draft save and final submission must acquire owner before value-history locks.
      if (completedDraftHash) await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`form-draft:${tenant.network_id}:${tenant.site_id}:${submitterId}`]);
      const answers = await prepare(schema, client, current);
      await this.attachments.validate(client, tenant, context, formId, schema, answers);
      const displayAnswers = await this.attachments.display(client, tenant, context, formId, schema, answers);
      const confirmation = submissionConfirmation(current, displayAnswers);
      if (completedDraftHash) {
        const saved = await client.query<{ version: string; revision: string }>(`
          SELECT version, draft_revision AS revision FROM form_draft WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
            AND form_id = $3::BIGINT AND owner_user_id = $4::BIGINT AND draft_key_hash = $5::BYTEA
            AND expires_at > clock_timestamp() FOR UPDATE
        `, [tenant.network_id, tenant.site_id, formId, submitterId, completedDraftHash]);
        if (!completedDraftVersion || saved.rows[0]?.version !== completedDraftVersion || saved.rows[0]?.revision !== expectedRevision) throw new FormDraftConflictError();
      }
      let receipt: FormSubmissionReceipt;
      try { receipt = await reserveReceipt(client, tenant, formId, submissionKey, submitterId, expectedRevision, requestFingerprint, confirmation); }
      catch (error) {
        const failure = error as { code?: string; constraint?: string; detail?: string };
        if (failure.code === 'P0001' && failure.constraint === 'form_submission_availability' && ['not_open', 'closed', 'limit_reached'].includes(failure.detail ?? '')) throw new FormUnavailableError(failure.detail as FormUnavailableError['reason']);
        throw error;
      }
      await recordAcceptedSubmission(client, tenant, formId, submissionKey, submitterId);
      await this.attachments.claim(client, tenant, context, formId, submissionKey, schema, answers);
      await storeSubmission(client, tenant, row.id, submissionKey, submitterId, answers);
      await this.#queueNotifications(client, tenant, current, receipt, displayAnswers, undefined, answers);
      if (completedDraftHash && !receipt.replayed) await client.query(`
        DELETE FROM form_draft WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
          AND form_id = $3::BIGINT AND owner_user_id = $4::BIGINT AND draft_key_hash = $5::BYTEA AND version = $6::TEXT
      `, [tenant.network_id, tenant.site_id, formId, submitterId, completedDraftHash, completedDraftVersion]);
      return receipt;
    });
  }

  getReceipt(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
    submissionKey: string,
    assertActive: (client: PoolClient) => Promise<void>,
  ): Promise<FormSubmissionReceipt> {
    return this.#runTransaction(context.transactionContext, async (client) => {
      await assertActive(client);
      const owner = context.actor?.networkMember === true ? context.actor.userId : undefined;
      if (!owner) throw new InvalidStoredFormError();
      const accepted = await storedReceipt(client, tenant, formId, submissionKey, owner);
      if (accepted) return accepted.receipt;
      await assertNoHistoricalSubmission(client, tenant, formId, submissionKey, owner);
      throw new FormSubmissionNotFoundError();
    });
  }

  exportSubmissions(tenant: TenantContext, context: FormsRequestContext, formId: string, search: string | undefined, authorize: (client: PoolClient) => Promise<void>): Promise<import('./types.ts').FormSubmissionExport> {
    const deadline = AbortSignal.timeout(formExportPolicy.timeoutMs);
    const signal = context.transactionContext.signal ? AbortSignal.any([context.transactionContext.signal, deadline]) : deadline;
    return this.#runTransaction({ ...context.transactionContext, signal }, async (client) => {
      await authorize(client);
      if (!await formById(client, tenant, formId)) throw new FormNotFoundError();
      signal.throwIfAborted();
      // Sort only bounded metadata; the scalar payload projection runs after sorting, per cursor fetch.
      // One statement snapshot spans every fetch; later authorization still reads fresh authority.
      await client.query(`DECLARE form_export NO SCROLL CURSOR FOR
        WITH selected AS MATERIALIZED (
          SELECT * FROM (${submissionSummaries()}) AS submissions
          WHERE ($4::TEXT IS NULL OR submission_key::TEXT ILIKE $4 OR COALESCE(submitted_by_user_id, '') ILIKE $4)
          ORDER BY submitted_at DESC, submission_key DESC LIMIT $5::INTEGER
        ), headers AS (
          SELECT *, COUNT(*) OVER ()::TEXT AS export_total FROM selected
        ), ordered AS MATERIALIZED (
          SELECT headers.submission_key, headers.submitted_by_user_id, headers.submitted_at, headers.state, headers.export_total,
                 data.id AS answer_id, field.field_key, data.occurrence_path, data.value_kind, field.field_type
          FROM headers
          LEFT JOIN form_data AS data ON data.network_id=$1::BIGINT AND data.site_id=$2::BIGINT
            AND data.form_id=$3::BIGINT AND data.submission_key=headers.submission_key AND headers.state='active'
          LEFT JOIN fields AS field ON field.id=data.field_id
          ORDER BY headers.submitted_at DESC, headers.submission_key DESC, field.field_key, data.occurrence_path
          LIMIT $6::INTEGER
        )
        SELECT ordered.*,
          CASE WHEN export_total::INTEGER < $5::INTEGER THEN (
            SELECT CASE WHEN ordered.field_type='file' THEN to_jsonb((
              SELECT attachment.file_name FROM form_attachment AS attachment
              WHERE attachment.network_id=payload.network_id AND attachment.site_id=payload.site_id
                AND attachment.form_id=payload.form_id AND attachment.submission_key=payload.submission_key AND attachment.state='claimed'
                AND attachment.field_id=payload.field_id AND attachment.occurrence_path=payload.occurrence_path
                AND payload.value_json=jsonb_build_array(attachment.id::TEXT)
            )) ELSE CASE payload.value_kind
              WHEN 'text' THEN to_jsonb(payload.value_text)
              WHEN 'integer' THEN to_jsonb(payload.value_integer::TEXT)
              WHEN 'decimal' THEN to_jsonb(payload.value_decimal::TEXT)
              WHEN 'boolean' THEN to_jsonb(payload.value_boolean)
              WHEN 'timestamp' THEN to_jsonb(payload.value_timestamp)
              WHEN 'json' THEN payload.value_json
            END END FROM form_data AS payload
            WHERE payload.id=ordered.answer_id AND payload.network_id=$1::BIGINT AND payload.site_id=$2::BIGINT AND payload.form_id=$3::BIGINT
          ) END AS answer_value
        FROM ordered
        ORDER BY submitted_at DESC, submission_key DESC, field_key, occurrence_path
      `, [tenant.network_id, tenant.site_id, formId, search ? `%${escapedSearch(search)}%` : null, formExportPolicy.maximumSubmissions + 1, formExportPolicy.maximumAnswers + formExportPolicy.maximumSubmissions + 1]);
      const lines = [submissionExportHeader];
      let bytes = Buffer.byteLength(JSON.stringify({ csv: submissionExportHeader, submission_count: 0 }));
      let total = 0; let answers = 0;
      while (true) {
        signal.throwIfAborted();
        const batch = await client.query<{ submission_key: string; submitted_by_user_id: string | null; submitted_at: Date; state: 'active' | 'redacted'; export_total: string;
          field_key: string | null; occurrence_path: string[]; value_kind: NormalizedFormAnswer['valueKind']; answer_value: unknown }>(`FETCH FORWARD ${formExportPolicy.batchSize} FROM form_export`);
        signal.throwIfAborted();
        if (!batch.rows.length) break;
        for (const row of batch.rows) {
          const count = databaseCount(row.export_total);
          if (total === 0) bytes += String(count).length - 1;
          total = count;
          if (total > formExportPolicy.maximumSubmissions || row.field_key && ++answers > formExportPolicy.maximumAnswers) throw new FormExportCapacityError();
          const header = { submission_key: row.submission_key, submitted_at: databaseTimestamp(row.submitted_at), submitted_by_user_id: row.submitted_by_user_id };
          const answer = row.state === 'active' && row.field_key ? { field_key: row.field_key, occurrence_path: row.occurrence_path,
            value: row.value_kind === 'timestamp' && row.answer_value !== null ? databaseTimestamp(new Date(String(row.answer_value))) : row.answer_value } : undefined;
          const line = submissionExportLine(header, answer);
          bytes += Buffer.byteLength(JSON.stringify(line)) - 2;
          if (bytes > formExportPolicy.maximumBytes) throw new FormExportCapacityError();
          lines.push(line);
        }
      }
      await client.query('CLOSE form_export');
      await authorize(client);
      signal.throwIfAborted();
      return { csv: lines.join(''), submission_count: total };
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
        SELECT COUNT(*)::TEXT AS total FROM (${submissionSummaries()}) AS submissions
        WHERE ($4::TEXT IS NULL OR submission_key::TEXT ILIKE $4 OR COALESCE(submitted_by_user_id, '') ILIKE $4)
      `, [tenant.network_id, tenant.site_id, formId, search]);
      const rows = await client.query<SubmissionSummaryRow>(`
        SELECT submission_key::TEXT, submitted_by_user_id, submitted_at, answer_count, state
        FROM (${submissionSummaries()}) AS submissions
        WHERE ($4::TEXT IS NULL OR submission_key::TEXT ILIKE $4 OR COALESCE(submitted_by_user_id, '') ILIKE $4)
        ORDER BY submitted_at DESC, submission_key DESC
        LIMIT $5::INTEGER OFFSET $6::INTEGER
      `, [tenant.network_id, tenant.site_id, formId, search, page.limit, page.offset]);
      return {
        items: rows.rows.map((row) => ({
          submission_key: row.submission_key,
          submitted_by_user_id: row.submitted_by_user_id,
          submitted_at: databaseTimestamp(row.submitted_at),
          answer_count: databaseCount(row.answer_count),
          state: row.state,
        })),
        page: { limit: page.limit, offset: page.offset, total: databaseCount(count.rows[0]?.total) },
      };
    });
  }

  listDrafts(tenant: TenantContext, context: FormsRequestContext, formId: string, page: FormsPageInput): Promise<FormDraftPage> {
    return this.#runTransaction(context.transactionContext, async (client) => {
      if (!await formById(client, tenant, formId)) throw new FormNotFoundError();
      const search = page.search ? `%${escapedSearch(page.search)}%` : null;
      const count = await client.query<CountRow>(`SELECT COUNT(*)::TEXT AS total FROM form_draft WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND form_id=$3::BIGINT AND expires_at > clock_timestamp() AND ($4::TEXT IS NULL OR owner_user_id::TEXT ILIKE $4)`, [tenant.network_id, tenant.site_id, formId, search]);
      const rows = await client.query<{ id: string; owner_user_id: string; draft_revision: string; answer_count: string; expires_at: Date; updated_at: Date }>(`SELECT id::TEXT, owner_user_id::TEXT, draft_revision, jsonb_array_length(draft_answers)::TEXT AS answer_count, expires_at, updated_at FROM form_draft WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND form_id=$3::BIGINT AND expires_at > clock_timestamp() AND ($4::TEXT IS NULL OR owner_user_id::TEXT ILIKE $4) ORDER BY updated_at DESC, id DESC LIMIT $5::INTEGER OFFSET $6::INTEGER`, [tenant.network_id, tenant.site_id, formId, search, page.limit, page.offset]);
      return { items: rows.rows.map((row) => ({ id: row.id, owner_user_id: row.owner_user_id, revision: row.draft_revision, answer_count: databaseCount(row.answer_count), expires_at: databaseTimestamp(row.expires_at), updated_at: databaseTimestamp(row.updated_at) })), page: { limit: page.limit, offset: page.offset, total: databaseCount(count.rows[0]?.total) } };
    });
  }

  async #template(client: PoolClient, tenant: TenantContext, context: FormsRequestContext, key: string): Promise<{ groups: FieldGroupDefinition[]; description: string } | undefined> {
    if (!key.startsWith('user-')) return formStarterTemplate(key as Parameters<typeof formStarterTemplate>[0]);
    const owner = context.actor?.userId ?? context.transactionContext.userId;
    const result = await client.query<{ description: string; schema: FieldSchemaDefinition }>(`SELECT description, schema FROM form_template WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND owner_user_id=$3::BIGINT AND template_key=$4`, [tenant.network_id, tenant.site_id, owner, key]);
    const row = result.rows[0];
    if (!row) throw new InvalidFormInputError();
    assertStoredFormSchema(row.schema);
    return { groups: independentGroups(row.schema.groups), description: row.description };
  }

  deleteDraft(tenant: TenantContext, context: FormsRequestContext, formId: string, draftId: string): Promise<boolean> {
    return this.#runTransaction(context.transactionContext, async (client) => {
      if (!await formById(client, tenant, formId)) throw new FormNotFoundError();
      const owner = await client.query<{ owner_user_id: string }>('SELECT owner_user_id::TEXT FROM form_draft WHERE id=$4::BIGINT AND network_id=$1::BIGINT AND site_id=$2::BIGINT AND form_id=$3::BIGINT', [tenant.network_id, tenant.site_id, formId, draftId]);
      if (!owner.rows[0]) return false;
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`form-draft:${tenant.network_id}:${tenant.site_id}:${owner.rows[0].owner_user_id}`]);
      const result = await client.query('DELETE FROM form_draft WHERE id=$4::BIGINT AND network_id=$1::BIGINT AND site_id=$2::BIGINT AND form_id=$3::BIGINT', [tenant.network_id, tenant.site_id, formId, draftId]);
      return (result.rowCount ?? 0) > 0;
    });
  }

  deleteOwnDraft(tenant: TenantContext, context: FormsRequestContext, formId: string, draftKeyHash: Buffer, version: string, authorize: (client: PoolClient) => Promise<void>): Promise<void> {
    return this.#runTransaction(context.transactionContext, async (client) => {
      await authorize(client);
      const owner = creatorId(context);
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`form-draft:${tenant.network_id}:${tenant.site_id}:${owner}`]);
      const scope = [tenant.network_id, tenant.site_id, formId, owner, draftKeyHash];
      const saved = await client.query<{ version: string }>(`SELECT version FROM form_draft
        WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND form_id=$3::BIGINT AND owner_user_id=$4::BIGINT AND draft_key_hash=$5::BYTEA FOR UPDATE`, scope);
      if (!saved.rows[0]) return;
      if (saved.rows[0].version !== version) throw new FormDraftConflictError();
      await client.query(`DELETE FROM form_draft WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT
        AND form_id=$3::BIGINT AND owner_user_id=$4::BIGINT AND draft_key_hash=$5::BYTEA AND version=$6`, [...scope, version]);
    });
  }

  getSubmission(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
    submissionKey: string,
  ): Promise<FormSubmissionDetailRecord> {
    return this.#runTransaction(context.transactionContext, async (client) => {
      if (!await formById(client, tenant, formId)) throw new FormNotFoundError();
      // Keep the header and answer reads consistent with concurrent redaction.
      await client.query(`
        SELECT lock_form_submission($1::BIGINT, $2::BIGINT, $3::BIGINT, $4::UUID)
      `, [tenant.network_id, tenant.site_id, formId, submissionKey]);
      const header = await client.query<SubmissionSummaryRow>(`
        SELECT submission_key::TEXT, submitted_by_user_id, submitted_at, answer_count, state
        FROM (${submissionSummaries(undefined, undefined, undefined, '$4::UUID')}) AS submissions
      `, [tenant.network_id, tenant.site_id, formId, submissionKey]);
      const first = header.rows[0];
      if (!first) throw new FormSubmissionNotFoundError();
      const result = await client.query<SubmissionAnswerRow>(`
        SELECT field.field_key, field.label AS field_label, data.occurrence_path, data.value_kind,
               data.value_text, data.value_integer::TEXT, data.value_decimal::TEXT,
               data.value_boolean, data.value_timestamp, data.value_json,
               data.submitted_by_user_id::TEXT, data.submitted_at,
               attachment.id::TEXT AS attachment_id, attachment.file_name AS attachment_file_name,
               attachment.mime_type AS attachment_mime_type, attachment.size_bytes::TEXT AS attachment_size_bytes,
               attachment.expires_at AS attachment_expires_at
        FROM form_data AS data
        JOIN fields AS field ON field.id = data.field_id
        LEFT JOIN form_attachment AS attachment ON attachment.network_id=data.network_id AND attachment.site_id=data.site_id
          AND attachment.form_id=data.form_id AND attachment.submission_key=data.submission_key AND attachment.state='claimed'
          AND attachment.field_id=data.field_id AND attachment.occurrence_path=data.occurrence_path
          AND data.value_json=jsonb_build_array(attachment.id::TEXT)
        WHERE data.network_id = $1::BIGINT AND data.site_id = $2::BIGINT
          AND data.form_id = $3::BIGINT AND data.submission_key = $4::UUID
        ORDER BY field.field_key, data.occurrence_path
      `, [tenant.network_id, tenant.site_id, formId, submissionKey]);
      return {
        submission_key: submissionKey,
        submitted_by_user_id: first.submitted_by_user_id,
        submitted_at: databaseTimestamp(first.submitted_at),
        answer_count: databaseCount(first.answer_count),
        state: first.state,
        answers: result.rows.map((row) => ({
          field_key: row.field_key,
          field_label: row.field_label,
          occurrence_path: row.occurrence_path,
          value_kind: row.value_kind,
          value: storedAnswerValue(row),
          ...(row.attachment_id ? { attachment: {
            ...formAttachmentMetadata({ id: row.attachment_id, form_id: formId, field_key: row.field_key,
              occurrence_path: row.occurrence_path, file_name: row.attachment_file_name ?? null,
              mime_type: row.attachment_mime_type ?? null, size_bytes: row.attachment_size_bytes!, state: 'claimed',
              expires_at: row.attachment_expires_at! }),
            content_url: `/api/v1/admin/forms/${formId}/attachments/${row.attachment_id}/content`,
          } } : {}),
        })),
      };
    });
  }

  redactSubmission(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
    submissionKey: string,
    reason: 'manual' | 'retention',
  ): Promise<'redacted' | 'not_found'> {
    return this.#runTransaction(context.transactionContext, (client) => redactSubmission(
      client, tenant, formId, submissionKey, context.actor?.userId ?? null, reason,
    ));
  }

  listSubmissionAudit(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
    submissionKey: string,
    page: FormsPageInput,
  ): Promise<FormSubmissionAuditPage> {
    return this.#runTransaction(context.transactionContext, async (client) => {
      if (!await formById(client, tenant, formId)) throw new FormNotFoundError();
      const header = await client.query(`
        SELECT submission_key FROM (${submissionSummaries(undefined, undefined, undefined, '$4::UUID')}) AS submissions
      `, [tenant.network_id, tenant.site_id, formId, submissionKey]);
      if (!header.rows.length) throw new FormSubmissionNotFoundError();
      const count = await client.query<CountRow>(`
        SELECT COUNT(*)::TEXT AS total FROM form_submission_audit
        WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND form_id = $3::BIGINT AND submission_key = $4::UUID
      `, [tenant.network_id, tenant.site_id, formId, submissionKey]);
      const rows = await client.query<{ id: string; event_type: 'submitted' | 'redacted' | 'exported'; actor_user_id: string | null; reason: string | null; metadata: unknown; event_at: Date }>(`
        SELECT id::TEXT, event_type, actor_user_id::TEXT, reason, metadata, event_at
        FROM form_submission_audit
        WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND form_id = $3::BIGINT AND submission_key = $4::UUID
        ORDER BY event_at DESC, id DESC LIMIT $5::INTEGER OFFSET $6::INTEGER
      `, [tenant.network_id, tenant.site_id, formId, submissionKey, page.limit, page.offset]);
      return {
        items: rows.rows.map((row) => ({ id: row.id, event_type: row.event_type, actor_user_id: row.actor_user_id, reason: row.reason, metadata: auditMetadata(row.metadata), event_at: databaseTimestamp(row.event_at) })),
        page: { limit: page.limit, offset: page.offset, total: databaseCount(count.rows[0]?.total) },
      };
    });
  }

  saveDraft(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
    draftKeyHash: Buffer,
    revision: string,
    expectedVersion: string,
    expiresAt: Date,
    prepare: (schema: FieldSchemaDefinition, client: PoolClient) => Promise<readonly NormalizedFormAnswer[]>,
    assertActive: (client: PoolClient) => Promise<void>,
    afterSave?: (schema: FieldSchemaDefinition, answers: readonly NormalizedFormAnswer[], client: PoolClient) => Promise<void>,
  ): Promise<{ version: string; revision: string; expiresAt: Date; savedAt: Date }> {
    return this.#runTransaction(context.transactionContext, async (client) => {
      const row = await lockedPublishedFormById(client, tenant, formId);
      if (!row || !row.save_and_continue) throw new FormNotFoundError();
      await assertActive(client);
      await this.#schemas.lockForRead(client, row.field_group_id);
      const schema = await this.#schemas.read(client, row.field_group_id);
      assertStoredFormSchema(schema);
      if (definition(row, schema).revision !== revision) throw new FormRevisionConflictError();
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`form-draft:${tenant.network_id}:${tenant.site_id}:${creatorId(context)}`]);
      const answers = await prepare(schema, client);
      await this.attachments.validate(client, tenant, context, formId, schema, answers);
      const availability = await submissionAvailability(client, tenant, formId);
      if (availability !== 'open') throw new FormUnavailableError(availability);
      await client.query(`DELETE FROM form_draft WHERE id IN (
        SELECT id FROM form_draft WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
          AND owner_user_id = $3::BIGINT AND expires_at <= clock_timestamp() AND draft_key_hash <> $4::BYTEA ORDER BY expires_at LIMIT $5::INTEGER
      )`, [tenant.network_id, tenant.site_id, creatorId(context), draftKeyHash, formDraftPolicy.cleanupBatch]);
      const serialized = answers.map(answerInput);
      const provenance = fieldSubmissionProvenance(schema);
      const savedProvenance = Object.fromEntries(serialized.map((answer) => [answer.field_key, provenance[answer.field_key]]));
      const version = createHash('sha256').update(JSON.stringify([revision, serialized])).digest('base64url');
      const result = await client.query<{ version: string; revision: string; expires_at: Date; updated_at: Date }>(`
        INSERT INTO form_draft (
          network_id, site_id, form_id, draft_key_hash, draft_revision,
          draft_answers, owner_user_id, expires_at, version, draft_provenance
        ) SELECT $1::BIGINT, $2::BIGINT, $3::BIGINT, $4::BYTEA, $5, $6::JSONB, $7::BIGINT, $8::TIMESTAMPTZ, $9, $12::JSONB
        WHERE $8::TIMESTAMPTZ > clock_timestamp() AND form_submission_availability($1::BIGINT, $2::BIGINT, $3::BIGINT) = 'open' AND (
          EXISTS (SELECT 1 FROM form_draft WHERE draft_key_hash = $4::BYTEA)
          OR ($10::TEXT = '' AND (SELECT COUNT(*) FROM form_draft WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND owner_user_id = $7::BIGINT) < $11::INTEGER))
        ON CONFLICT (draft_key_hash) DO UPDATE SET
          draft_revision = EXCLUDED.draft_revision,
          draft_answers = EXCLUDED.draft_answers,
          draft_provenance = EXCLUDED.draft_provenance,
          version = EXCLUDED.version,
          updated_at = NOW()
        WHERE form_draft.form_id = EXCLUDED.form_id
          AND form_draft.network_id = EXCLUDED.network_id
          AND form_draft.site_id = EXCLUDED.site_id
          AND form_draft.owner_user_id = EXCLUDED.owner_user_id
          AND form_draft.expires_at > clock_timestamp()
          AND (form_draft.version = $10::TEXT OR form_draft.version = EXCLUDED.version)
        RETURNING version, draft_revision AS revision, expires_at, updated_at
      `, [tenant.network_id, tenant.site_id, formId, draftKeyHash, revision, JSON.stringify(serialized), creatorId(context), expiresAt, version, expectedVersion, formDraftPolicy.maximumPerMemberSite, JSON.stringify(savedProvenance)]);
      const saved = result.rows[0];
      if (!saved) {
        const availability = await submissionAvailability(client, tenant, formId);
        if (availability !== 'open') throw new FormUnavailableError(availability);
        throw new FormDraftConflictError();
      }
      await afterSave?.(schema, answers, client);
      return { version: saved.version, revision: saved.revision, expiresAt: saved.expires_at, savedAt: saved.updated_at };
    });
  }

  getDraft(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
    draftKeyHash: Buffer,
    verify: (schema: FieldSchemaDefinition, answers: FormAnswerInput[], client: PoolClient, stale: boolean) => Promise<readonly FormAnswerInput[] | void>,
    assertActive: (client: PoolClient) => Promise<void>,
  ): Promise<{ version: string; revision: string; currentRevision: string; omittedAnswerCount: number; answers: FormAnswerInput[]; expiresAt: Date; updatedAt: Date }> {
    return this.#runTransaction(context.transactionContext, async (client) => {
      const form = await lockedPublishedFormById(client, tenant, formId);
      if (!form || !form.save_and_continue) throw new FormNotFoundError();
      await assertActive(client);
      await this.#schemas.lockForRead(client, form.field_group_id);
      const schema = await this.#schemas.read(client, form.field_group_id);
      assertStoredFormSchema(schema);
      const result = await client.query<{ version: string; revision: string; draft_answers: unknown; draft_provenance: unknown; expires_at: Date; updated_at: Date; expired: boolean }>(`
        SELECT version, draft_revision AS revision, draft_answers, draft_provenance, expires_at, updated_at, expires_at <= clock_timestamp() AS expired
        FROM form_draft
        WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND form_id = $3::BIGINT
          AND draft_key_hash = $4::BYTEA AND owner_user_id = $5::BIGINT
        LIMIT 1
      `, [tenant.network_id, tenant.site_id, formId, draftKeyHash, creatorId(context)]);
      const row = result.rows[0];
      if (!row) throw new FormDraftNotFoundError();
      if (row.expired) throw new FormDraftExpiredError();
      if (!Array.isArray(row.draft_answers)) throw new InvalidStoredFormError();
      const currentRevision = definition(form, schema).revision;
      const stale = currentRevision !== row.revision;
      let candidates = row.draft_answers as FormAnswerInput[];
      if (stale) {
        const currentProvenance = fieldSubmissionProvenance(schema);
        const saved = row.draft_provenance;
        // Drafts created before provenance was added remain recoverable as an
        // explicit review with zero trusted answers; never guess compatibility.
        if (!saved || typeof saved !== 'object' || Array.isArray(saved)) candidates = [];
        else candidates = candidates.filter((answer) => answer && typeof answer.field_key === 'string'
          && Object.hasOwn(saved, answer.field_key) && Object.hasOwn(currentProvenance, answer.field_key)
          && (saved as Record<string, unknown>)[answer.field_key] === currentProvenance[answer.field_key]);
      }
      const verified = await verify(schema, candidates, client, stale);
      const answers = [...(verified ?? candidates)];
      const recovered = new Set(answers.map((answer) => JSON.stringify([answer.field_key, answer.occurrence_path])));
      const omittedAnswerCount = row.draft_answers.filter((answer) => !recovered.has(JSON.stringify([answer.field_key, answer.occurrence_path]))).length;
      return { version: row.version, revision: row.revision, currentRevision, omittedAnswerCount, answers, expiresAt: row.expires_at, updatedAt: row.updated_at };
    });
  }

  async #definition(client: PoolClient, row: FormRow): Promise<FormDefinition> {
    const schema = await this.#schemas.read(client, row.field_group_id);
    assertStoredFormSchema(schema);
    return definition(row, schema);
  }
}

function auditMetadata(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

async function submissionAvailability(client: PoolClient, tenant: TenantContext, formId: string): Promise<NonNullable<FormDefinition['availability']>> {
  const result = await client.query<{ reason: string }>('SELECT form_submission_availability($1::BIGINT, $2::BIGINT, $3::BIGINT) AS reason', [tenant.network_id, tenant.site_id, formId]);
  const reason = result.rows[0]?.reason;
  if (!['open', 'not_open', 'closed', 'limit_reached'].includes(reason ?? '')) throw new InvalidStoredFormError();
  return reason as NonNullable<FormDefinition['availability']>;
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
