import type { NotificationDeliveryContract } from '@platform/api/notifications/types';
import { submissionRequestFingerprint } from './submission-receipts.ts';
import { answerInput } from './submission-values.ts';
import { projectFieldSchemaForAudience, validateFieldSchemaDefinition, type FieldAudienceContext, type FieldSourceQueryInput, type FieldSourceQueryResult } from '@platform/field';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { formDraftExpiry } from '@platform/api-client/form-draft-policy';
import type { TenantContext } from '@platform/api/tenancy';
import {
  FormsForbiddenError,
  InvalidFormInputError,
  FormCreationConflictError,
  FormSubmissionNotFoundError,
  FormNotFoundError,
  FormRevisionConflictError,
} from './errors.ts';
import type {
  FormDefinition,
  FormPage,
  FormSubmissionPage,
  FormDraftPage,
  FormSubmissionDetail,
  FormSubmissionAuditPage,
  FormSubmissionReceipt,
  FormDraft,
  FormDraftReceipt,
  FormTemplatePage,
  FormTemplateSummary,
  FormsActivationGate,
  FormsActor,
  FormsAudienceResolver,
  FormsAuthorizer,
  FormsFieldValueValidator,
  FormsListInput,
  FormsPageInput,
  FormsRepositoryContract,
  NormalizedFormAnswer,
} from './types.ts';
import {
  createFormInput,
  duplicateFormInput,
  formCreationCommandKey,
  formId,
  formsListInput,
  formsPageInput,
  submissionKey,
  submitFormInput,
  draftToken,
  updateFormInput,
  formTemplateKey,
  saveFormTemplateInput,
} from './validation.ts';
import { createFormsHooks, type FormsHooks } from './hooks.ts';
import { listFormStarterTemplates } from './starter-templates.ts';
import type { FormAttachmentStore } from './attachments.ts';
import type { FormAttachment, FormAttachmentInput } from './types.ts';

const noHooks = createFormsHooks();

export class FormsService {
  readonly #repository: FormsRepositoryContract;
  readonly #activation: FormsActivationGate;
  readonly #authorization: FormsAuthorizer;
  readonly #values: FormsFieldValueValidator;
  readonly #audience: FormsAudienceResolver;
  readonly #hooks: FormsHooks;
  readonly #attachments: FormAttachmentStore | undefined;
  readonly #delivery: Pick<NotificationDeliveryContract, 'available'> | undefined;

  constructor(
    repository: FormsRepositoryContract,
    activation: FormsActivationGate,
    authorization: FormsAuthorizer,
    values: FormsFieldValueValidator,
    audience: FormsAudienceResolver,
    hooks: FormsHooks = noHooks,
    attachments?: FormAttachmentStore,
    delivery?: Pick<NotificationDeliveryContract, 'available'>,
  ) {
    this.#repository = repository;
    this.#activation = activation;
    this.#authorization = authorization;
    this.#values = values;
    this.#audience = audience;
    this.#hooks = hooks;
    this.#attachments = attachments;
    this.#delivery = delivery;
  }

  async list(
    tenant: TenantContext,
    actor: FormsActor,
    input: FormsListInput = { limit: 20, offset: 0 },
  ): Promise<FormPage> {
    await this.#activation.assertActive(tenant);
    await this.#require(tenant, actor, 'forms.definitions', 'view');
    return this.#repository.list(tenant, adminRequestContext(tenant, actor), formsListInput(input));
  }

  async listTemplates(tenant: TenantContext, actor: FormsActor): Promise<FormTemplatePage> {
    await this.#activation.assertActive(tenant);
    await this.#require(tenant, actor, 'forms.definitions', 'create');
    await this.#require(tenant, actor, 'forms.definitions', 'view');
    return this.#repository.listTemplates
      ? this.#repository.listTemplates(tenant, adminRequestContext(tenant, actor))
      : listFormStarterTemplates();
  }

  async saveTemplate(tenant: TenantContext, actor: FormsActor, rawInput: unknown): Promise<FormTemplateSummary> {
    await this.#activation.assertActive(tenant);
    await this.#require(tenant, actor, 'forms.definitions', 'create');
    if (!this.#repository.saveTemplate) throw new FormsForbiddenError();
    return this.#repository.saveTemplate(tenant, adminRequestContext(tenant, actor), saveFormTemplateInput(rawInput));
  }

  async deleteTemplate(tenant: TenantContext, actor: FormsActor, rawKey: unknown): Promise<{ deleted: true }> {
    await this.#activation.assertActive(tenant);
    await this.#require(tenant, actor, 'forms.definitions', 'create');
    if (!this.#repository.deleteTemplate || !await this.#repository.deleteTemplate(tenant, adminRequestContext(tenant, actor), formTemplateKey(rawKey))) throw new FormNotFoundError();
    return { deleted: true };
  }

  async get(
    tenant: TenantContext,
    actor: FormsActor,
    rawFormId: string,
  ): Promise<FormDefinition> {
    await this.#activation.assertActive(tenant);
    await this.#require(tenant, actor, 'forms.definitions', 'view');
    return this.#repository.get(tenant, adminRequestContext(tenant, actor), formId(rawFormId));
  }

  async create(
    tenant: TenantContext,
    actor: FormsActor,
    rawInput: unknown,
  ): Promise<FormDefinition> {
    await this.#activation.assertActive(tenant);
    await this.#require(tenant, actor, 'forms.definitions', 'create');
    await this.#require(tenant, actor, 'forms.definitions', 'view');
    return this.#repository.create(tenant, adminRequestContext(tenant, actor), createFormInput(rawInput),async client=>{
      await this.#activation.assertActive(tenant,client);
      await this.#require(tenant,actor,'forms.definitions','create',client);
      await this.#require(tenant,actor,'forms.definitions','view',client);
    });
  }

  async getCreation(tenant:TenantContext,actor:FormsActor,rawKey:unknown):Promise<FormDefinition> {
    await this.#activation.assertActive(tenant);
    await this.#require(tenant,actor,'forms.definitions','view');
    let key;
    try{key=formCreationCommandKey(rawKey);}catch{throw new FormCreationConflictError();}
    return this.#repository.getCreation(tenant,adminRequestContext(tenant,actor),key,async client=>{
      await this.#activation.assertActive(tenant,client);
      await this.#require(tenant,actor,'forms.definitions','view',client);
    });
  }

  async duplicate(
    tenant: TenantContext,
    actor: FormsActor,
    rawFormId: string,
    rawInput: unknown,
  ): Promise<FormDefinition> {
    await this.#activation.assertActive(tenant);
    await this.#require(tenant,actor,'forms.definitions','create');
    await this.#require(tenant,actor,'forms.definitions','view');
    const id = formId(rawFormId);
    const {command_key} = duplicateFormInput(rawInput);
    return this.#repository.duplicate(tenant,adminRequestContext(tenant,actor),id,command_key,async client=>{
      await this.#activation.assertActive(tenant,client);
      await this.#require(tenant,actor,'forms.definitions','create',client);
      await this.#require(tenant,actor,'forms.definitions','view',client);
    });
  }

  async replace(
    tenant: TenantContext,
    actor: FormsActor,
    rawFormId: string,
    rawInput: unknown,
  ): Promise<FormDefinition> {
    await this.#activation.assertActive(tenant);
    const input = updateFormInput(rawInput);
    if (input.status === 'published') await this.#values.assertSupported(input.schema);
    await this.#require(
      tenant,
      actor,
      'forms.definitions',
      input.status === 'published' ? 'publish' : input.status === 'archived' ? 'archive' : 'edit',
    );
    if (input.status === 'published' && this.#delivery) {
      if (input.notifications?.some((notification) => notification.enabled) && !await this.#delivery.available(tenant, 'mail', true)
        || input.webhooks?.some((webhook) => webhook.enabled) && !await this.#delivery.available(tenant, 'crm.webhook', true)) throw new InvalidFormInputError();
    }
    return this.#repository.replace(
      tenant,
      adminRequestContext(tenant, actor),
      formId(rawFormId),
      input,
    );
  }

  async getPublished(
    tenant: TenantContext,
    actor: FormsActor,
    rawFormId: string,
  ): Promise<FormDefinition> {
    await this.#activation.assertActive(tenant);
    requireMember(actor);
    const [form, audience] = await Promise.all([
      this.#repository.getPublished(
        tenant,
        publicRequestContext(tenant, actor),
        formId(rawFormId),
      ),
      this.#audience.resolve(tenant, actor),
    ]);
    if (!audience.networkMember) throw new FormsForbiddenError();
    const { notifications: _notifications, webhooks: _webhooks, ...published } = form;
    return { ...published, schema: projectFieldSchemaForAudience(form.schema, audience.context) };
  }

  async source(tenant: TenantContext, actor: FormsActor, rawFormId: string, input: FieldSourceQueryInput, signal?: AbortSignal, rawDraftToken?: unknown) {
    const form = await this.getPublished(tenant, actor, rawFormId);
    const audience = await this.#audience.resolve(tenant, actor);
    if (!audience.networkMember || !this.#values.source) throw new FormsForbiddenError();
    if (rawDraftToken !== undefined) {
      const token = draftToken(rawDraftToken); const hash = draftHash(token);
      const request: import('./types.ts').FormsRequestContext = publicRequestContext(tenant, actor);
      if (signal) request.transactionContext = { ...request.transactionContext, signal };
      let result: FieldSourceQueryResult | undefined;
      const saved = await this.#repository.getDraft(tenant, request, form.id, hash, async (schema, answers, client) => {
        const currentAudience = await this.#audience.resolve(tenant, actor, client);
        if (!currentAudience.networkMember) throw new FormsForbiddenError();
        result = await this.#values.source!(projectFieldSchemaForAudience({ ...schema, revision: form.revision }, currentAudience.context), input,
          { tenant, actor, audience: currentAudience.context }, signal, { tenant, actor, client, formId: form.id, draftKeyHash: hash, operation: 'read' });
        return answers;
      }, (client) => this.#activation.assertActive(tenant, client));
      if (saved.currentRevision !== form.revision || !result) throw new FormRevisionConflictError();
      return result;
    }
    return this.#values.source({ ...form.schema, revision: form.revision }, input, { tenant, actor, audience: audience.context }, signal);
  }

  async previewSource(tenant: TenantContext, actor: FormsActor, rawFormId: string, input: { schema: unknown; query: FieldSourceQueryInput }, signal?: AbortSignal) {
    const form = await this.get(tenant, actor, rawFormId);
    const audience = await this.#audience.resolve(tenant, actor);
    if (!this.#values.source) throw new FormsForbiddenError();
    const schema = validateFieldSchemaDefinition(input.schema, { contextKey: 'form', schemaKey: form.schema.schema_key });
    return this.#values.source(projectFieldSchemaForAudience(schema, audience.context), input.query, { tenant, actor, audience: audience.context }, signal);
  }

  async submit(
    tenant: TenantContext,
    actor: FormsActor,
    rawFormId: string,
    rawSubmissionKey: unknown,
    rawInput: unknown,
    rawDraftToken?: unknown,
    rawDraftVersion?: unknown,
  ): Promise<FormSubmissionReceipt> {
    await this.#activation.assertActive(tenant);
    requireMember(actor);
    const id = formId(rawFormId);
    const input = submitFormInput(rawInput);
    const requestFingerprint = submissionRequestFingerprint(input);
    let normalizedAnswers: readonly NormalizedFormAnswer[] = [];
    const receipt = await this.#repository.submit(
      tenant,
      publicRequestContext(tenant, actor),
      id,
      submissionKey(rawSubmissionKey),
      input.revision,
      requestFingerprint,
      async (client) => {
        await this.#activation.assertActive(tenant, client);
        if (!(await this.#audience.resolve(tenant, actor, client)).networkMember) throw new FormsForbiddenError();
      },
      async (schema, client) => {
        const audience = await this.#audience.resolve(tenant, actor, client);
        if (!audience.networkMember) throw new FormsForbiddenError();
        if (rawDraftToken !== undefined) draftToken(rawDraftToken);
        const filtered = submitFormInput(await this.#hooks.applyFilters('forms.submission.beforeValidate', structuredClone(input), { tenant, actor, formId: id }));
        if (filtered.revision !== input.revision) throw new InvalidFormInputError();
        normalizedAnswers = await this.#values.validate(schema, filtered.answers, audience.context, {
          tenant, actor, client, formId: id, operation: 'submit',
          ...(typeof rawDraftToken === 'string' ? { draftKeyHash: draftHash(rawDraftToken) } : {}),
        });
        return normalizedAnswers;
      },
      typeof rawDraftToken === 'string' ? draftHash(rawDraftToken) : undefined,
      typeof rawDraftVersion === 'string' ? rawDraftVersion : undefined,
      input.honeypot,
    );
    if (!receipt.replayed) await this.#notifySubmission(tenant, actor, receipt, normalizedAnswers);
    return receipt;
  }

  async uploadAttachment(tenant: TenantContext, actor: FormsActor, rawFormId: string, rawAttachmentId: string, input: FormAttachmentInput, signal?: AbortSignal): Promise<FormAttachment> {
    requireMember(actor);
    await this.#activation.assertActive(tenant);
    if (!this.#attachments) throw new FormsForbiddenError();
    return this.#attachments.upload(tenant, publicRequestContext(tenant, actor), formId(rawFormId), rawAttachmentId, input,
      (client) => this.#attachmentAudience(tenant, actor, client), signal);
  }

  async getAttachment(tenant: TenantContext, actor: FormsActor, rawFormId: string, id: string): Promise<FormAttachment> {
    requireMember(actor);
    await this.#activation.assertActive(tenant);
    if (!this.#attachments) throw new FormsForbiddenError();
    return this.#attachments.get(tenant, publicRequestContext(tenant, actor), formId(rawFormId), id,
      (client) => this.#attachmentAudience(tenant, actor, client));
  }

  async discardAttachment(tenant: TenantContext, actor: FormsActor, rawFormId: string, id: string): Promise<void> {
    requireMember(actor);
    await this.#activation.assertActive(tenant);
    if (!this.#attachments) throw new FormsForbiddenError();
    return this.#attachments.discard(tenant, publicRequestContext(tenant, actor), formId(rawFormId), id,
      (client) => this.#attachmentAudience(tenant, actor, client));
  }

  async attachmentContent(tenant: TenantContext, actor: FormsActor, rawFormId: string, id: string, administrative = false): Promise<{ attachment: FormAttachment; body: Buffer }> {
    await this.#activation.assertActive(tenant);
    if (!this.#attachments) throw new FormsForbiddenError();
    if (administrative) await this.#require(tenant, actor, 'forms.submissions', 'view');
    else requireMember(actor);
    return this.#attachments.content(tenant, administrative ? adminRequestContext(tenant, actor) : publicRequestContext(tenant, actor), formId(rawFormId), id,
      async (client) => {
        if (administrative) {
          await this.#activation.assertActive(tenant, client);
          await this.#require(tenant, actor, 'forms.submissions', 'view', client);
        } else await this.#attachmentAudience(tenant, actor, client);
      }, administrative);
  }

  async #attachmentAudience(tenant: TenantContext, actor: FormsActor, client: PoolClient) {
    await this.#activation.assertActive(tenant, client);
    const audience = await this.#audience.resolve(tenant, actor, client);
    if (!audience.networkMember) throw new FormsForbiddenError();
    return audience.context;
  }

  async getReceipt(
    tenant: TenantContext,
    actor: FormsActor,
    rawFormId: string,
    rawSubmissionKey: unknown,
  ): Promise<FormSubmissionReceipt> {
    await this.#activation.assertActive(tenant);
    requireMember(actor);
    // Recheck current membership/activation without consulting mutable Form
    // schema or audience-specific answers from the accepted response.
    return this.#repository.getReceipt(tenant, publicRequestContext(tenant, actor), formId(rawFormId), submissionKey(rawSubmissionKey), async (client) => {
      await this.#activation.assertActive(tenant, client);
      if (!(await this.#audience.resolve(tenant, actor, client)).networkMember) throw new FormsForbiddenError();
    });
  }

  async deleteOwnDraft(tenant: TenantContext, actor: FormsActor, rawFormId: string, rawDraftToken: unknown, rawVersion: unknown): Promise<void> {
    requireMember(actor);
    const id = formId(rawFormId);
    // Withdrawal remains available after expiry, closure or Plugin disable.
    const token = draftToken(rawDraftToken, true);
    if (typeof rawVersion !== 'string' || !/^[A-Za-z0-9_-]{43}$/u.test(rawVersion)) throw new InvalidFormInputError();
    await this.#repository.deleteOwnDraft(tenant, publicRequestContext(tenant, actor), id, draftHash(token), rawVersion, async (client) => {
      if (!(await this.#audience.resolve(tenant, actor, client)).networkMember) throw new FormsForbiddenError();
    });
  }

  async saveDraft(
    tenant: TenantContext,
    actor: FormsActor,
    rawFormId: string,
    rawDraftToken: unknown,
    rawInput: unknown,
    expectedVersion: string,
  ): Promise<FormDraftReceipt> {
    await this.#activation.assertActive(tenant);
    requireMember(actor);
    const id = formId(rawFormId);
    const input = submitFormInput(rawInput);
    const token = draftToken(rawDraftToken);
    if (expectedVersion !== '' && !/^[A-Za-z0-9_-]{43}$/u.test(expectedVersion)) throw new InvalidFormInputError();
    let lockedOccurrences: Array<{ field_key: string; occurrence_path: string[] }> = [];
    let currentAudience: FieldAudienceContext = {};
    const saved = await this.#repository.saveDraft(
      tenant,
      publicRequestContext(tenant, actor),
      id,
      draftHash(token),
      input.revision,
      expectedVersion,
      new Date(formDraftExpiry(token)!),
      async (schema, client) => {
        const audience = await this.#audience.resolve(tenant, actor, client);
        if (!audience.networkMember) throw new FormsForbiddenError();
        currentAudience = audience.context;
        const context = { tenant, actor, client, formId: id, draftKeyHash: draftHash(token), operation: 'save' as const };
        return this.#values.validateDraft(schema, input.answers, audience.context, context);
      },
      (client) => this.#activation.assertActive(tenant, client),
      async (schema, answers, client) => {
        const context = { tenant, actor, client, formId: id, draftKeyHash: draftHash(token), operation: 'save' as const };
        await this.#values.recordDraft?.(answers, context);
        lockedOccurrences = await this.#values.lockedOccurrences?.(schema, context, answers, currentAudience) ?? [];
      },
    );
    return {
      form_id: id,
      draft_key: token,
      revision: saved.revision,
      version: saved.version,
      expires_at: saved.expiresAt.toISOString(),
      saved_at: saved.savedAt.toISOString(),
      locked_occurrences: lockedOccurrences,
    };
  }

  async getDraft(
    tenant: TenantContext,
    actor: FormsActor,
    rawFormId: string,
    rawDraftToken: unknown,
  ): Promise<FormDraft> {
    await this.#activation.assertActive(tenant);
    requireMember(actor);
    const id = formId(rawFormId);
    const token = draftToken(rawDraftToken);
    let lockedOccurrences: Array<{ field_key: string; occurrence_path: string[] }> = [];
    const draft = await this.#repository.getDraft(
      tenant,
      publicRequestContext(tenant, actor),
      id,
      draftHash(token),
      async (schema, answers, client, stale) => {
        const audience = await this.#audience.resolve(tenant, actor, client);
        if (!audience.networkMember) throw new FormsForbiddenError();
        const input = submitFormInput({ revision: schema.revision, answers });
        const context = { tenant, actor, client, formId: id, draftKeyHash: draftHash(token), operation: 'read' as const };
        const normalized = await (stale && this.#values.recoverDraft
          ? this.#values.recoverDraft(schema, input.answers, audience.context, context)
          : this.#values.validateDraft(schema, input.answers, audience.context, context));
        lockedOccurrences = await this.#values.lockedOccurrences?.(schema, context, undefined, audience.context) ?? [];
        const retained = this.#attachments
          ? await this.#attachments.validate(client, tenant, publicRequestContext(tenant, actor), id, schema, normalized, true)
          : normalized;
        return retained.map(answerInput);
      },
      (client) => this.#activation.assertActive(tenant, client),
    );
    return {
      form_id: id,
      revision: draft.revision,
      current_revision: draft.currentRevision,
      omitted_answer_count: draft.omittedAnswerCount,
      version: draft.version,
      answers: draft.answers,
      expires_at: draft.expiresAt.toISOString(),
      updated_at: draft.updatedAt.toISOString(),
      locked_occurrences: lockedOccurrences,
    };
  }

  async exportSubmissions(tenant: TenantContext, actor: FormsActor, rawFormId: string, search?: string, signal?: AbortSignal): Promise<import('./types.ts').FormSubmissionExport> {
    await this.#activation.assertActive(tenant);
    await this.#require(tenant, actor, 'forms.submissions', 'view');
    const page = formsPageInput(1, 0, search);
    const context: import('./types.ts').FormsRequestContext = adminRequestContext(tenant, actor);
    if (signal) context.transactionContext = { ...context.transactionContext, signal };
    return this.#repository.exportSubmissions(tenant, context, formId(rawFormId), page.search, async (client) => {
      await this.#activation.assertActive(tenant, client);
      await this.#require(tenant, actor, 'forms.submissions', 'view', client);
    });
  }

  async listSubmissions(
    tenant: TenantContext,
    actor: FormsActor,
    rawFormId: string,
    page: FormsPageInput = { limit: 20, offset: 0 },
  ): Promise<FormSubmissionPage> {
    await this.#activation.assertActive(tenant);
    await this.#require(tenant, actor, 'forms.submissions', 'view');
    return this.#repository.listSubmissions(
      tenant,
      adminRequestContext(tenant, actor),
      formId(rawFormId),
      formsPageInput(page.limit, page.offset, page.search),
    );
  }

  async listDrafts(tenant: TenantContext, actor: FormsActor, rawFormId: string, page: FormsPageInput = { limit: 20, offset: 0 }): Promise<FormDraftPage> {
    await this.#activation.assertActive(tenant);
    await this.#require(tenant, actor, 'forms.submissions', 'view');
    return this.#repository.listDrafts(tenant, adminRequestContext(tenant, actor), formId(rawFormId), formsPageInput(page.limit, page.offset, page.search));
  }

  async deleteDraft(tenant: TenantContext, actor: FormsActor, rawFormId: string, rawDraftId: unknown): Promise<{ deleted: true }> {
    await this.#activation.assertActive(tenant);
    await this.#require(tenant, actor, 'forms.submissions', 'redact');
    if (typeof rawDraftId !== 'string' || !/^[1-9][0-9]{0,18}$/u.test(rawDraftId) || BigInt(rawDraftId) > 9223372036854775807n) throw new InvalidFormInputError();
    await this.#repository.deleteDraft(tenant, adminRequestContext(tenant, actor), formId(rawFormId), rawDraftId);
    return { deleted: true };
  }

  async getSubmission(
    tenant: TenantContext,
    actor: FormsActor,
    rawFormId: string,
    rawSubmissionKey: unknown,
  ): Promise<FormSubmissionDetail> {
    await this.#activation.assertActive(tenant);
    await this.#require(tenant, actor, 'forms.submissions', 'view');
    const detail = await this.#repository.getSubmission(
      tenant,
      adminRequestContext(tenant, actor),
      formId(rawFormId),
      submissionKey(rawSubmissionKey),
    );
    const can_redact = await this.#authorization.allowed(
      actor,
      { scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id },
      'forms.submissions',
      'redact',
      transactionContext(tenant, actor),
    );
    return { ...detail, can_redact };
  }

  async redactSubmission(
    tenant: TenantContext,
    actor: FormsActor,
    rawFormId: string,
    rawSubmissionKey: unknown,
    reason: 'manual' | 'retention' = 'manual',
  ): Promise<{ state: 'redacted' }> {
    await this.#activation.assertActive(tenant);
    await this.#require(tenant, actor, 'forms.submissions', 'redact');
    const result = await this.#repository.redactSubmission(
      tenant,
      adminRequestContext(tenant, actor),
      formId(rawFormId),
      submissionKey(rawSubmissionKey),
      reason,
    );
    if (result === 'not_found') throw new FormSubmissionNotFoundError();
    return { state: 'redacted' };
  }

  async listSubmissionAudit(
    tenant: TenantContext,
    actor: FormsActor,
    rawFormId: string,
    rawSubmissionKey: unknown,
    page: FormsPageInput = { limit: 20, offset: 0 },
  ): Promise<FormSubmissionAuditPage> {
    await this.#activation.assertActive(tenant);
    await this.#require(tenant, actor, 'forms.submissions', 'view');
    return this.#repository.listSubmissionAudit(
      tenant,
      adminRequestContext(tenant, actor),
      formId(rawFormId),
      submissionKey(rawSubmissionKey),
      formsPageInput(page.limit, page.offset, page.search),
    );
  }

  async #require(
    tenant: TenantContext,
    actor: FormsActor,
    capability: 'forms.definitions' | 'forms.submissions',
    action: 'view' | 'create' | 'edit' | 'publish' | 'archive' | 'redact',
    client?: PoolClient,
  ): Promise<void> {
    if (!await this.#authorization.allowed(
      actor,
      { scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id },
      capability,
      action,
      transactionContext(tenant, actor),
      client,
    )) throw new FormsForbiddenError();
  }

  async #notifySubmission(
    tenant: TenantContext,
    actor: FormsActor,
    receipt: FormSubmissionReceipt,
    answers: readonly NormalizedFormAnswer[],
  ): Promise<void> {
    try {
      await this.#hooks.doAction('forms.submission.created', {
        tenant,
        formId: receipt.form_id,
        submissionKey: receipt.submission_key,
        submittedByUserId: actor.userId,
        answers: answers.map((answer) => ({ ...answer, occurrencePath: [...answer.occurrencePath],
          ...(answer.valueKind === 'json' && Array.isArray(answer.valueJson) && answer.valueJson.length === 1
            && typeof answer.valueJson[0] === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(answer.valueJson[0])
            ? { valueJson: ['[private file]'] } : {}),
        })),
      });
    } catch {
      console.error('Forms submission hook failed after the immutable submission was stored.');
    }
  }
}

function draftHash(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

function requireMember(actor: FormsActor): void {
  if (!actor.userId || !actor.networkMember) throw new FormsForbiddenError();
}

function adminRequestContext(tenant: TenantContext, actor: FormsActor) {
  // Every caller reaches this helper only after the exact Forms capability was
  // authorized above. Project that narrow decision into the existing Site
  // administration RLS boundary so custom Site roles can perform the approved
  // operation without granting broader authority to the request principal.
  return {
    actor,
    transactionContext: { ...transactionContext(tenant, actor), siteAdmin: true },
  };
}

function publicRequestContext(tenant: TenantContext, actor: FormsActor) {
  return { actor, transactionContext: { ...transactionContext(tenant, actor), siteAdmin: false } };
}

function transactionContext(tenant: TenantContext, actor: FormsActor) {
  return {
    networkId: tenant.network_id,
    siteId: tenant.site_id,
    userId: actor.userId,
    platformAdmin: actor.platformAdmin,
    networkAdmin: actor.networkAdmin,
    siteAdmin: actor.siteAdmin,
  };
}
