import { createHash } from 'node:crypto';
import path from 'node:path';
import type { PoolClient } from 'pg';
import { flattenFields, projectFieldSchemaForAudience, InvalidFieldSubmissionError, type FieldAudienceContext, type FieldDefinition, type FieldGroupDefinition, type FieldSchemaDefinition } from '@platform/field';
import { formCreationCommandCreatedAt } from '@platform/api-client/form-creation-command';
import { formAttachmentPolicy } from '@platform/api-client/form-attachment-policy';
import { withTransaction } from '@platform/api/database';
import { FileAssetObjectStore, inspectUpload, newAssetObjectKey, assetStorageConfiguration, withTimeout, AssetTooLargeError } from '@platform/api/storage';
import type { AssetMutationObjectStore } from '@platform/api/storage/types';
import type { TenantContext } from '@platform/api/tenancy';
import { databaseCount, databaseTimestamp, definition, lockedPublishedFormById } from './form-records.ts';
import { submitFormInput } from './validation.ts';
import { FormAttachmentCapacityError, FormAttachmentConflictError, FormAttachmentNotFoundError, FormAttachmentUnavailableError, FormNotFoundError, FormRevisionConflictError, FormsForbiddenError, FormUnavailableError, InvalidFormInputError, InvalidStoredFormError } from './errors.ts';
import type { FormAttachment, FormAttachmentInput, FormsFieldSchemaStore, FormsRequestContext, FormsTransactionRunner, NormalizedFormAnswer } from './types.ts';
import { notificationAttachmentLimits, NotificationSendFailedError, type DriverAttachment, type NotificationSourceResolver, type NotificationSourceReference, type NotificationSourceScope } from '@platform/notification-contracts';
import { PostgreSQLPluginActivationRepository } from '@platform/api/plugins/activation';
import { formsManifest } from './manifest.ts';

export { formAttachmentPolicy };

/** Worker authority stays inside the Forms adapter; Core never sees object keys. */
export function createFormsDeliveryResolver(environment: NodeJS.ProcessEnv = process.env, transaction: FormsTransactionRunner = withTransaction, objectStore?: AssetMutationObjectStore): NotificationSourceResolver {
  const activation = new PostgreSQLPluginActivationRepository([formsManifest]);
  let objects = objectStore;
  let unsettled: Promise<Buffer> | undefined;
  const context = (scope: NotificationSourceScope) => ({ networkId: scope.networkId, siteId: scope.siteId, taskWorker: true, notificationDelivery: true, signal: scope.signal });
  const assertSource = async (client: PoolClient, source: NotificationSourceReference, scope: NotificationSourceScope) => {
    scope.signal.throwIfAborted();
    if (source.owner !== 'forms' || !/^[1-9][0-9]{0,18}$/u.test(source.resourceId)
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(source.eventId)) throw new NotificationSendFailedError('The Form delivery source is invalid.');
    if (!await activation.enabled({ scopeType: 'site', networkId: scope.networkId, siteId: scope.siteId }, formsManifest, client)) throw new NotificationSendFailedError('The Form delivery source is disabled.');
    const active = await client.query<{ active: boolean }>(`SELECT EXISTS (
      SELECT 1 FROM form_submission_lifecycle AS response
      WHERE response.network_id=$1::BIGINT AND response.site_id=$2::BIGINT AND response.form_id=$3::BIGINT
        AND response.submission_key=$4::UUID AND response.state='active'
        AND NOT EXISTS (SELECT 1 FROM form_meta AS policy WHERE policy.network_id=response.network_id
          AND policy.site_id=response.site_id AND policy.form_id=response.form_id AND policy.meta_key='retention_days'
          AND policy.value_kind='integer' AND response.submitted_at <= clock_timestamp() - policy.value_integer * INTERVAL '1 day')
    ) AS active`, [scope.networkId, scope.siteId, source.resourceId, source.eventId]);
    if (active.rows[0]?.active !== true) throw new NotificationSendFailedError('The Form delivery source is no longer available.');
  };
  return {
    assertActive: (source, scope) => transaction(context(scope), (client) => assertSource(client, source, scope)),
    async resolveAttachments(source, references, scope) {
      if (!references.length) return [];
      if (references.length > notificationAttachmentLimits.maximumCount || unsettled) throw new NotificationSendFailedError('Private attachment delivery is busy.', true);
      const rows = await transaction(context(scope), async (client) => {
        await assertSource(client, source, scope);
        const result = await client.query<AttachmentRow>(`SELECT ${columns} FROM form_attachment
          WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND form_id=$3::BIGINT AND submission_key=$4::UUID
            AND id=ANY($5::UUID[]) AND state='claimed' ORDER BY id`, [scope.networkId, scope.siteId, source.resourceId, source.eventId, references.map(({ id }) => id)]);
        return result.rows;
      });
      if (rows.length !== references.length) throw new NotificationSendFailedError('A private Form attachment is no longer available.');
      let bytes = 0;
      for (const row of rows) {
        const size = Number(row.size_bytes); bytes += size;
        if (!Number.isSafeInteger(size) || size < 1 || size > notificationAttachmentLimits.maximumFileBytes || bytes > notificationAttachmentLimits.maximumTotalBytes
          || !row.file_name || !row.mime_type) throw new NotificationSendFailedError('The Form attachments exceed the delivery budget.');
      }
      if (!objects) {
        if (!environment.ASSET_STORAGE_ROOT) throw new NotificationSendFailedError('Private Form storage is unavailable.', true);
        objects = new FileAssetObjectStore(path.resolve(environment.ASSET_STORAGE_ROOT, '.private', 'forms'));
      }
      const attachments: DriverAttachment[] = [];
      try {
        for (const reference of references) {
          scope.signal.throwIfAborted();
          const row = rows.find((item) => item.id === reference.id)!;
          const opening = objects.open(row.object_key);
          let content: Buffer;
          try { content = await withTimeout(opening, assetStorageConfiguration(environment).operationTimeoutMs); }
          catch {
            unsettled = opening;
            void opening.then((late) => late.fill(0), () => {}).finally(() => { if (unsettled === opening) unsettled = undefined; });
            throw new NotificationSendFailedError('Private Form storage is unavailable.', true);
          }
          attachments.push({ name: row.file_name!, contentType: row.mime_type!, content });
          if (content.byteLength !== Number(row.size_bytes) || createHash('sha256').update(content).digest('hex') !== row.checksum_sha256) throw new NotificationSendFailedError('Private Form attachment integrity failed.');
        }
        scope.signal.throwIfAborted();
        return attachments;
      } catch (error) {
        for (const attachment of attachments) attachment.content.fill(0);
        throw error;
      }
    },
  };
}

type AttachmentRow = {
  id: string; form_id: string; field_id: string; field_key: string; occurrence_path: string[];
  request_fingerprint: string; object_key: string; file_name: string | null; mime_type: string | null;
  size_bytes: string; checksum_sha256: string; state: FormAttachment['state'];
  expires_at: Date; submission_key: string | null;
};
const columns = `id::TEXT, form_id::TEXT, field_id::TEXT, field_key, occurrence_path::TEXT[],
  request_fingerprint, object_key, file_name, mime_type, size_bytes::TEXT,
  checksum_sha256, state, expires_at, submission_key::TEXT`;
type AuthorizeUpload = (client: PoolClient) => Promise<FieldAudienceContext>;

/** One private metadata authority; Core owns filesystem publication and integrity. */
export class FormAttachmentStore {
  readonly #schemas: FormsFieldSchemaStore;
  readonly #transaction: FormsTransactionRunner;
  #store: AssetMutationObjectStore | undefined;
  readonly #unsettled = new Set<Promise<unknown>>();
  constructor(schemas: FormsFieldSchemaStore, transaction: FormsTransactionRunner = withTransaction, store?: AssetMutationObjectStore) {
    this.#schemas = schemas; this.#transaction = transaction; this.#store = store;
  }

  async upload(tenant: TenantContext, context: FormsRequestContext, formId: string, id: string, input: FormAttachmentInput, authorize: AuthorizeUpload, signal?: AbortSignal): Promise<FormAttachment> {
    const created = formCreationCommandCreatedAt(id);
    if (created === null || created + formAttachmentPolicy.lifetimeMs <= Date.now()) throw new InvalidFormInputError();
    const [answer] = submitFormInput({ revision: input.revision, answers: [{ field_key: input.field_key, occurrence_path: input.occurrence_path, value: [] }] }).answers;
    const inspected = inspectUpload({ file_name: input.file_name, declared_type: input.declared_type, alt_text: '', content: input.content });
    if (inspected.content.byteLength > formAttachmentPolicy.maximumFileBytes) throw new AssetTooLargeError();
    const content = Buffer.from(inspected.content);
    const checksum = createHash('sha256').update(content).digest('hex');
    const fingerprint = createHash('sha256').update(JSON.stringify([input.revision, answer!.field_key, answer!.occurrence_path, inspected.file_name, inspected.mime_type, content.byteLength, checksum])).digest('hex');
    const row = await this.#transaction({ ...context.transactionContext, signal }, async (client) => {
      const audience = await authorize(client);
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`form-attachment:${tenant.network_id}:${tenant.site_id}:${id}`]);
      const existing = await this.#owned(client, tenant, context, formId, id, 'UPDATE');
      if (existing) {
        if (existing.request_fingerprint !== fingerprint) throw new FormAttachmentConflictError();
        if (['purging', 'purged'].includes(existing.state)) throw new FormAttachmentNotFoundError();
        return existing;
      }
      const source = await lockedPublishedFormById(client, tenant, formId);
      if (!source) throw new FormNotFoundError();
      await this.#schemas.lockForRead(client, source.field_group_id);
      const schema = await this.#schemas.read(client, source.field_group_id);
      if (definition(source, schema).revision !== input.revision) throw new FormRevisionConflictError();
      const field = attachmentField(projectFieldSchemaForAudience(schema, audience).groups, answer!.field_key);
      if (!field || !field.field.id || field.field.field_type !== 'file' || field.depth !== answer!.occurrence_path.length
        || field.field.input.remove_field || field.field.input.read_only || field.field.input.redact) throw new FormsForbiddenError();
      const available = await client.query<{ availability: string }>('SELECT form_submission_availability($1::BIGINT,$2::BIGINT,$3::BIGINT) AS availability', [tenant.network_id, tenant.site_id, formId]);
      const availability = available.rows[0]?.availability;
      if (!['open', 'not_open', 'closed', 'limit_reached'].includes(availability ?? '')) throw new InvalidStoredFormError();
      if (availability !== 'open') throw new FormUnavailableError(availability as FormUnavailableError['reason']);
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`form-attachment-owner:${tenant.network_id}:${tenant.site_id}:${owner(context)}`]);
      const budget = await client.query<{ commands: string; files: string; bytes: string }>(`SELECT
        COUNT(*) FILTER (WHERE state <> 'claimed')::TEXT AS commands,
        COUNT(*) FILTER (WHERE state <> 'purged')::TEXT AS files,
        COALESCE(SUM(size_bytes) FILTER (WHERE state <> 'purged'),0)::TEXT AS bytes
        FROM form_attachment WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND owner_user_id=$3::BIGINT`, [tenant.network_id, tenant.site_id, owner(context)]);
      const usage = budget.rows[0];
      if (databaseCount(usage?.commands) >= formAttachmentPolicy.maximumCommandsPerMemberSite
        || databaseCount(usage?.files) >= formAttachmentPolicy.maximumFilesPerMemberSite
        || databaseCount(usage?.bytes) + content.byteLength > formAttachmentPolicy.maximumBytesPerMemberSite) throw new FormAttachmentCapacityError();
      const result = await client.query<AttachmentRow>(`INSERT INTO form_attachment
        (id,network_id,site_id,form_id,owner_user_id,field_id,field_key,occurrence_path,schema_revision,
         request_fingerprint,object_key,file_name,mime_type,size_bytes,checksum_sha256,expires_at)
        VALUES ($1::UUID,$2::BIGINT,$3::BIGINT,$4::BIGINT,$5::BIGINT,$6::BIGINT,$7,$8::UUID[],$9,$10,$11,$12,$13,$14,$15,$16)
        RETURNING ${columns}`, [id, tenant.network_id, tenant.site_id, formId, owner(context), field.field.id, answer!.field_key,
        answer!.occurrence_path, input.revision, fingerprint, newAssetObjectKey(tenant.network_id, tenant.site_id), inspected.file_name,
        inspected.mime_type, content.byteLength, checksum, new Date(created + formAttachmentPolicy.lifetimeMs)]);
      if (!result.rows[0]) throw new FormAttachmentUnavailableError();
      return result.rows[0];
    });
    if (row.state === 'claimed') return metadata(row);
    if (row.state === 'staged') {
      try {
        if (!await this.#verify(row, signal)) {
          await this.#io((operationSignal) => this.#objects().put(tenant.network_id, tenant.site_id, content, row.object_key, operationSignal), signal);
        }
      } catch (error) {
        // Another identical writer may publish first. Never overwrite or compensate
        // a committed object; retry verification against its reserved fingerprint.
        if (!await this.#verify(row, signal)) throw new FormAttachmentUnavailableError('Private upload storage is unavailable.', { cause: error });
      }
    }
    if (!await this.#verify(row, signal)) throw new FormAttachmentUnavailableError();
    return this.#transaction({ ...context.transactionContext, signal }, async (client) => {
      await authorize(client);
      const current = await this.#owned(client, tenant, context, formId, id, 'UPDATE');
      if (!current || ['purging', 'purged'].includes(current.state)) throw new FormAttachmentNotFoundError();
      if (current.request_fingerprint !== fingerprint) throw new FormAttachmentConflictError();
      if (current.state === 'staged') {
        const updated = await client.query<AttachmentRow>(`UPDATE form_attachment SET state='ready'
          WHERE id=$1::UUID AND state='staged' AND expires_at > clock_timestamp() RETURNING ${columns}`, [id]);
        if (!updated.rows[0]) throw new FormAttachmentNotFoundError();
        return metadata(updated.rows[0]);
      }
      return metadata(current);
    });
  }

  async get(tenant: TenantContext, context: FormsRequestContext, formId: string, id: string, authorize: AuthorizeUpload): Promise<FormAttachment> {
    attachmentId(id);
    return this.#transaction(context.transactionContext, async (client) => {
      await authorize(client);
      const row = await this.#owned(client, tenant, context, formId, id);
      if (!row || ['purging', 'purged'].includes(row.state) || row.state !== 'claimed' && row.expires_at.getTime() <= Date.now()) throw new FormAttachmentNotFoundError();
      return metadata(row);
    });
  }

  async discard(tenant: TenantContext, context: FormsRequestContext, formId: string, id: string, authorize: AuthorizeUpload): Promise<void> {
    attachmentId(id);
    await this.#transaction(context.transactionContext, async (client) => {
      await authorize(client);
      const row = await this.#owned(client, tenant, context, formId, id, 'UPDATE');
      if (!row) throw new FormAttachmentNotFoundError();
      if (row.state === 'claimed') throw new FormAttachmentConflictError();
      if (['purging', 'purged'].includes(row.state)) return;
      await client.query("UPDATE form_attachment SET state='purging' WHERE id=$1::UUID", [id]);
    });
  }

  async validate(client: PoolClient, tenant: TenantContext, context: FormsRequestContext, formId: string, schema: FieldSchemaDefinition, answers: readonly NormalizedFormAnswer[], recover = false): Promise<readonly NormalizedFormAnswer[]> {
    const files = new Set(flattenFields(schema.groups).filter((field) => field.field_type === 'file').map((field) => field.key));
    if (!answers.some((answer) => files.has(answer.fieldKey))) return answers;
    const deadline = AbortSignal.any([...(context.transactionContext.signal ? [context.transactionContext.signal] : []), AbortSignal.timeout(formAttachmentPolicy.requestTimeoutMs)]);
    const retained: NormalizedFormAnswer[] = [];
    for (const answer of answers) {
      if (!files.has(answer.fieldKey)) { retained.push(answer); continue; }
      const id = Array.isArray(answer.valueJson) && answer.valueJson.length === 1 ? answer.valueJson[0] : undefined;
      let row: AttachmentRow | undefined;
      if (typeof id === 'string') {
        attachmentId(id);
        const found = await client.query<AttachmentRow>(`SELECT ${columns} FROM form_attachment
          WHERE id=$1::UUID AND network_id=$2::BIGINT AND site_id=$3::BIGINT AND form_id=$4::BIGINT
            AND owner_user_id=$5::BIGINT AND field_id=$6::BIGINT AND field_key=$7 AND occurrence_path=$8::UUID[]
            AND state='ready' AND expires_at > clock_timestamp() FOR UPDATE`, [id, tenant.network_id, tenant.site_id, formId,
          owner(context), answer.fieldId, answer.fieldKey, answer.occurrencePath]);
        row = found.rows[0];
      }
      if (!row) {
        if (recover) continue;
        throw new InvalidFieldSubmissionError([{ code: 'invalid_value', field_key: answer.fieldKey, occurrence_path: answer.occurrencePath }]);
      }
      if (!await this.#verify(row, deadline)) {
        if (recover) continue;
        throw new FormAttachmentUnavailableError();
      }
      retained.push(answer);
    }
    return retained;
  }

  async claim(client: PoolClient, tenant: TenantContext, context: FormsRequestContext, formId: string, submissionKey: string, schema: FieldSchemaDefinition, answers: readonly NormalizedFormAnswer[]): Promise<void> {
    const fields = new Set(flattenFields(schema.groups).filter((field) => field.field_type === 'file').map((field) => field.key));
    for (const answer of answers) {
      if (!fields.has(answer.fieldKey)) continue;
      const id = (answer.valueJson as string[])[0];
      const updated = await client.query(`UPDATE form_attachment SET state='claimed', submission_key=$6::UUID
        WHERE id=$1::UUID AND network_id=$2::BIGINT AND site_id=$3::BIGINT AND form_id=$4::BIGINT
          AND owner_user_id=$5::BIGINT AND state='ready' AND expires_at > clock_timestamp()`, [id, tenant.network_id, tenant.site_id, formId, owner(context), submissionKey]);
      if (updated.rowCount !== 1) throw new FormAttachmentConflictError();
    }
  }

  /** Templates receive filenames; persisted answers retain private opaque IDs. */
  async display(client: PoolClient, tenant: TenantContext, context: FormsRequestContext, formId: string, schema: FieldSchemaDefinition, answers: readonly NormalizedFormAnswer[]): Promise<readonly NormalizedFormAnswer[]> {
    const files = new Set(flattenFields(schema.groups).filter((field) => field.field_type === 'file').map((field) => field.key));
    return Promise.all(answers.map(async (answer) => {
      if (!files.has(answer.fieldKey)) return answer;
      const id = (answer.valueJson as string[])[0]!;
      const row = await this.#owned(client, tenant, context, formId, id);
      if (!row?.file_name || !['ready', 'claimed'].includes(row.state)) throw new FormAttachmentNotFoundError();
      return { ...answer, valueJson: [row.file_name] };
    }));
  }

  async content(tenant: TenantContext, context: FormsRequestContext, formId: string, id: string, authorize: (client: PoolClient) => Promise<void>, administrative = false): Promise<{ attachment: FormAttachment; body: Buffer }> {
    attachmentId(id);
    return this.#transaction(context.transactionContext, async (client) => {
      await authorize(client);
      const found = await client.query<AttachmentRow>(`SELECT ${columns} FROM form_attachment
        WHERE id=$1::UUID AND network_id=$2::BIGINT AND site_id=$3::BIGINT AND form_id=$4::BIGINT
          AND ($5::BOOLEAN OR owner_user_id=$6::BIGINT)
          AND ((state='ready' AND expires_at > clock_timestamp()) OR (state='claimed' AND EXISTS (
            SELECT 1 FROM form_submission_lifecycle WHERE network_id=form_attachment.network_id AND site_id=form_attachment.site_id
              AND form_id=form_attachment.form_id AND submission_key=form_attachment.submission_key AND state='active')))
        FOR SHARE OF form_attachment`, [id, tenant.network_id, tenant.site_id, formId, administrative, context.actor?.userId ?? context.transactionContext.userId]);
      const row = found.rows[0];
      if (!row || administrative && row.state !== 'claimed') throw new FormAttachmentNotFoundError();
      const body = await this.#io(() => this.#objects().open(row.object_key), context.transactionContext.signal);
      if (body.byteLength !== Number(row.size_bytes) || createHash('sha256').update(body).digest('hex') !== row.checksum_sha256) throw new FormAttachmentUnavailableError();
      return { attachment: metadata(row), body };
    });
  }

  #objects(): AssetMutationObjectStore {
    if (!this.#store) {
      const root = process.env.ASSET_STORAGE_ROOT;
      if (!root) throw new FormAttachmentUnavailableError('Private upload storage is not configured.');
      this.#store = new FileAssetObjectStore(path.resolve(root, '.private', 'forms'));
    }
    return this.#store;
  }
  async #verify(row: AttachmentRow, signal?: AbortSignal): Promise<boolean> {
    return this.#io(async (operationSignal) => {
      const store = this.#objects();
      if (store.verify) return store.verify(row.object_key, Number(row.size_bytes), row.checksum_sha256, operationSignal);
      const body = await store.open(row.object_key);
      return body.byteLength === Number(row.size_bytes) && createHash('sha256').update(body).digest('hex') === row.checksum_sha256;
    }, signal);
  }
  async #io<T>(run: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
    // ponytail: a timed-out native operation closes this store's admission;
    // use per-object admission only if stalled storage needs parallel recovery.
    if (this.#unsettled.size) throw new FormAttachmentUnavailableError();
    const timeout = assetStorageConfiguration().operationTimeoutMs;
    const operationSignal = AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(timeout)]);
    operationSignal.throwIfAborted();
    const pending = run(operationSignal);
    try {
      const result = await withTimeout(pending, timeout);
      operationSignal.throwIfAborted();
      return result;
    } catch (error) {
      // Native I/O may settle after observation expires. Return within the deadline
      // and block new storage work until it actually settles; never finalize it.
      this.#unsettled.add(pending);
      void pending.then(() => this.#unsettled.delete(pending), () => this.#unsettled.delete(pending));
      throw new FormAttachmentUnavailableError('Private file storage is unavailable.', { cause: error });
    }
  }
  async #owned(client: PoolClient, tenant: TenantContext, context: FormsRequestContext, formId: string, id: string, lock?: 'UPDATE'): Promise<AttachmentRow | undefined> {
    const result = await client.query<AttachmentRow>(`SELECT ${columns} FROM form_attachment
      WHERE id=$1::UUID AND network_id=$2::BIGINT AND site_id=$3::BIGINT AND form_id=$4::BIGINT AND owner_user_id=$5::BIGINT
      ${lock ? 'FOR UPDATE' : ''}`, [id, tenant.network_id, tenant.site_id, formId, owner(context)]);
    return result.rows[0];
  }
}

function owner(context: FormsRequestContext): string {
  const id = context.actor?.userId ?? context.transactionContext.userId;
  if (!id || !/^[1-9][0-9]{0,18}$/u.test(id)) throw new FormsForbiddenError();
  return id;
}
function attachmentId(id: string): void {
  if (formCreationCommandCreatedAt(id) === null) throw new InvalidFormInputError();
}
function attachmentField(groups: readonly FieldGroupDefinition[], key: string, depth = 0): { field: FieldDefinition; depth: number } | undefined {
  for (const group of groups) {
    const nextDepth = depth + (group.repeat ? 1 : 0);
    const field = group.fields.find((entry) => entry.key === key);
    if (field) return { field, depth: nextDepth + (field.repeat ? 1 : 0) };
    const child = attachmentField(group.groups, key, nextDepth);
    if (child) return child;
  }
  return undefined;
}
export function formAttachmentMetadata(row: Pick<AttachmentRow, 'id' | 'form_id' | 'field_key' | 'occurrence_path' | 'file_name' | 'mime_type' | 'size_bytes' | 'state' | 'expires_at'>): FormAttachment {
  if (row.file_name === null || row.mime_type === null) throw new InvalidStoredFormError();
  return { id: row.id, form_id: row.form_id, field_key: row.field_key, occurrence_path: [...row.occurrence_path],
    file_name: row.file_name, mime_type: row.mime_type, size_bytes: databaseCount(row.size_bytes), state: row.state,
    expires_at: databaseTimestamp(row.expires_at), content_url: `/api/v1/forms/${row.form_id}/attachments/${row.id}/content` };
}

const metadata = formAttachmentMetadata;
