import type {
  FieldGroupDefinition,
  FieldSchemaDefinition,
  FieldValueKind,
  FieldAudienceContext,
  FieldSourceQueryInput,
  FieldSourceQueryResult,
} from '@platform/field';
import type { PoolClient } from 'pg';
import type { TransactionContext } from '@platform/api/database';
import type { TenantContext } from '@platform/api/tenancy';

export const formStatuses = ['draft', 'published', 'archived'] as const;
export type FormStatus = (typeof formStatuses)[number];

export type FormsActor = {
  userId: string;
  platformAdmin: boolean;
  networkAdmin: boolean;
  siteAdmin: boolean;
  networkMember: boolean;
};

export type FormSummary = {
  id: string;
  name: string;
  view_count: number;
  status: FormStatus;
  submission_count: number;
  created_at: string;
  updated_at: string;
  revision: string;
};

export const formConfirmationTypes = ['message', 'page', 'redirect'] as const;
export type FormConfirmationType = (typeof formConfirmationTypes)[number];
export type FormConfirmation = {
  type: FormConfirmationType;
  message: string;
  page?: string;
  url?: string;
};
export const formConfirmationConditionOperators = ['equals', 'not_equals', 'contains', 'is_empty', 'is_not_empty'] as const;
export type FormConfirmationConditionOperator = (typeof formConfirmationConditionOperators)[number];
export type FormConfirmationCondition = { field_key: string; operator: FormConfirmationConditionOperator; value?: string };
export type FormConfirmationRule = { key: string; name: string; match: 'all' | 'any'; conditions: FormConfirmationCondition[]; confirmation: FormConfirmation };
export type FormNotification = {
  condition?: Pick<FormConfirmationRule, 'match' | 'conditions'>;
  key: string;
  enabled: boolean;
  to: string[];
  subject: string;
  body: string;
  attachments?: string[];
};
export type FormWebhook = { key: string; enabled: boolean; destination: string; fields: string[] };
export type FormSpamProtection = { honeypot: boolean };

export type FormDefinition = FormSummary & {
  opens_at: string | null;
  closes_at: string | null;
  response_limit: number | null;
  retention_days?: number | null;
  availability?: 'open' | 'not_open' | 'closed' | 'limit_reached';
  save_and_continue?: boolean;
  description: string;
  submit_label: string;
  confirmation_message: string;
  /** Optional during the clean metadata cutover; absent rows use the message default. */
  confirmation?: FormConfirmation;
  confirmations?: FormConfirmationRule[];
  notifications?: FormNotification[];
  webhooks?: FormWebhook[];
  spam_protection?: FormSpamProtection;
  schema: FieldSchemaDefinition;
};

export type FormTemplateSummary = {
  key: string;
  label: string;
  description: string;
  field_count: number;
  custom?: boolean;
};
export type FormTemplatePage = { items: FormTemplateSummary[] };
export type SaveFormTemplateInput = { name: string; description: string; schema: FieldSchemaDefinition };

export type FormPage = {
  items: FormSummary[];
  page: { limit: number; offset: number; total: number };
};

export type CreateFormInput = {
  command_key: string;
  name: string;
  template_key?: string;
};

export type UpdateFormInput = {
  opens_at: string | null;
  closes_at: string | null;
  response_limit: number | null;
  retention_days?: number | null;
  save_and_continue?: boolean;
  name: string;
  status: FormStatus;
  description: string;
  submit_label: string;
  confirmation_message: string;
  confirmation?: FormConfirmation;
  confirmations?: FormConfirmationRule[];
  notifications?: FormNotification[];
  webhooks?: FormWebhook[];
  spam_protection?: FormSpamProtection;
  schema: FieldSchemaDefinition;
  revision: string;
};

export type FormAnswerInput = {
  field_key: string;
  occurrence_path: string[];
  value: unknown;
};

export type SubmitFormInput = {
  revision: string;
  answers: FormAnswerInput[];
  honeypot?: string;
};
export type SaveFormDraftInput = SubmitFormInput;

export type FormAttachmentInput = {
  revision: string;
  field_key: string;
  occurrence_path: string[];
  file_name: string;
  declared_type: string;
  content: Buffer;
};
export type FormAttachment = {
  id: string;
  form_id: string;
  field_key: string;
  occurrence_path: string[];
  file_name: string;
  mime_type: string;
  size_bytes: number;
  state: 'staged' | 'ready' | 'claimed' | 'purging' | 'purged';
  expires_at: string;
  content_url: string;
};

export type NormalizedFormAnswer = {
  fieldId: string;
  fieldKey: string;
  occurrencePath: string[];
  valueKind: FieldValueKind;
  valueText: string | null;
  valueInteger: string | null;
  valueDecimal: string | null;
  valueBoolean: boolean | null;
  valueTimestamp: string | null;
  valueJson: unknown | null;
};

export type FormSubmissionReceipt = {
  form_id: string;
  submission_key: string;
  submitted_at: string;
  replayed: boolean;
  confirmation: FormConfirmation;
};
export type FormDraftReceipt = {
  locked_occurrences?: Array<{ field_key: string; occurrence_path: string[] }>;
  version: string;
  form_id: string;
  draft_key: string;
  revision: string;
  expires_at: string;
  saved_at: string;
};
export type FormDraft = {
  locked_occurrences?: Array<{ field_key: string; occurrence_path: string[] }>;
  version: string;
  form_id: string;
  revision: string;
  current_revision: string;
  omitted_answer_count: number;
  answers: FormAnswerInput[];
  expires_at: string;
  updated_at: string;
};

export type FormSubmissionSummary = {
  submission_key: string;
  submitted_by_user_id: string | null;
  submitted_at: string;
  answer_count: number;
  state: 'active' | 'redacted';
};

export type FormSubmissionPage = {
  items: FormSubmissionSummary[];
  page: { limit: number; offset: number; total: number };
};
export type FormSubmissionExport = { csv: string; submission_count: number };

export type FormDraftSummary = { id: string; owner_user_id: string; revision: string; answer_count: number; expires_at: string; updated_at: string };
export type FormDraftPage = { items: FormDraftSummary[]; page: { limit: number; offset: number; total: number } };
export type FormSubmissionAnswer = {
  field_key: string;
  field_label: string;
  occurrence_path: string[];
  value_kind: FieldValueKind;
  value: unknown;
  attachment?: FormAttachment;
};
export type FormSubmissionDetailRecord = FormSubmissionSummary & {
  answers: FormSubmissionAnswer[];
};
export type FormSubmissionDetail = FormSubmissionDetailRecord & {
  can_redact: boolean;
};
export type FormSubmissionAuditEvent = {
  id: string;
  event_type: 'submitted' | 'redacted' | 'exported';
  actor_user_id: string | null;
  reason: string | null;
  metadata: Record<string, unknown>;
  event_at: string;
};
export type FormSubmissionAuditPage = {
  items: FormSubmissionAuditEvent[];
  page: { limit: number; offset: number; total: number };
};

export type FormsPageInput = { limit: number; offset: number; search?: string };
export type FormsListInput = FormsPageInput & { status?: FormStatus; search?: string };

export type FormsRequestContext = {
  transactionContext: TransactionContext;
  actor?: FormsActor;
};

export interface FormsFieldSchemaStore {
  lockForRead(client: PoolClient, rootGroupId: string): Promise<void>;
  lockForWrite(client: PoolClient, rootGroupId: string): Promise<void>;
  create(
    client: PoolClient,
    scope: { networkId: string; siteId: string },
    schemaKey: string,
    groups: readonly FieldGroupDefinition[],
  ): Promise<{ rootGroupId: string; schema: FieldSchemaDefinition }>;
  read(client: PoolClient, rootGroupId: string): Promise<FieldSchemaDefinition>;
  replace(
    client: PoolClient,
    rootGroupId: string,
    groups: readonly FieldGroupDefinition[],
  ): Promise<FieldSchemaDefinition>;
}

export type FormsFieldValidationContext = {
  tenant: TenantContext;
  actor: FormsActor;
  client: PoolClient;
  formId: string;
  draftKeyHash?: Buffer;
  operation: 'submit' | 'save' | 'read';
};

export interface FormsFieldValueValidator {
  assertSupported(schema: FieldSchemaDefinition): Promise<void>;
  validate(
    schema: FieldSchemaDefinition,
    answers: readonly FormAnswerInput[],
    audience: FieldAudienceContext,
    context?: FormsFieldValidationContext,
  ): Promise<readonly NormalizedFormAnswer[]>;
  validateDraft(
    schema: FieldSchemaDefinition,
    answers: readonly FormAnswerInput[],
    audience: FieldAudienceContext,
    context?: FormsFieldValidationContext,
  ): Promise<readonly NormalizedFormAnswer[]>;
  recoverDraft?(
    schema: FieldSchemaDefinition,
    answers: readonly FormAnswerInput[],
    audience: FieldAudienceContext,
    context?: FormsFieldValidationContext,
  ): Promise<readonly NormalizedFormAnswer[]>;
  recordDraft?(answers: readonly NormalizedFormAnswer[], context: FormsFieldValidationContext): Promise<void>;
  lockedOccurrences?(schema: FieldSchemaDefinition, context: FormsFieldValidationContext, answers?: readonly NormalizedFormAnswer[], audience?: FieldAudienceContext): Promise<Array<{ field_key: string; occurrence_path: string[] }>>;
  source?(schema: FieldSchemaDefinition, input: FieldSourceQueryInput, context: { tenant: TenantContext; actor: FormsActor; audience: FieldAudienceContext }, signal?: AbortSignal, persistedContext?: FormsFieldValidationContext): Promise<FieldSourceQueryResult>;
}

export interface FormsAudienceResolver {
  resolve(
    tenant: TenantContext,
    actor: FormsActor,
    client?: PoolClient,
  ): Promise<{ context: FieldAudienceContext; networkMember: boolean }>;
}

export interface FormsActivationGate {
  assertActive(tenant: TenantContext, client?: PoolClient): Promise<void>;
}

export type FormsCapability = 'forms.definitions' | 'forms.submissions';
export type FormsCapabilityAction = 'view' | 'create' | 'edit' | 'publish' | 'archive' | 'redact';

export interface FormsAuthorizer {
  allowed(
    actor: FormsActor,
    scope: { scopeType: 'site'; networkId: string; siteId: string },
    capability: FormsCapability,
    action: FormsCapabilityAction,
    transactionContext: TransactionContext,
    client?: PoolClient,
  ): Promise<boolean>;
}

export interface FormsRepositoryContract {
  listTemplates?(tenant: TenantContext, context: FormsRequestContext): Promise<FormTemplatePage>;
  saveTemplate?(tenant: TenantContext, context: FormsRequestContext, input: SaveFormTemplateInput): Promise<FormTemplateSummary>;
  deleteTemplate?(tenant: TenantContext, context: FormsRequestContext, key: string): Promise<boolean>;
  list(
    tenant: TenantContext,
    context: FormsRequestContext,
    input: FormsListInput,
  ): Promise<FormPage>;
  get(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
  ): Promise<FormDefinition>;
  getPublished(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
  ): Promise<FormDefinition>;
  create(
    tenant: TenantContext,
    context: FormsRequestContext,
    input: CreateFormInput,
    authorize: (client: PoolClient) => Promise<void>,
  ): Promise<FormDefinition>;
  getCreation(
    tenant: TenantContext,
    context: FormsRequestContext,
    commandKey: string,
    authorize: (client: PoolClient) => Promise<void>,
  ): Promise<FormDefinition>;
  duplicate(
    tenant: TenantContext,
    context: FormsRequestContext,
    sourceFormId: string,
    commandKey: string,
    authorize: (client: PoolClient) => Promise<void>,
  ): Promise<FormDefinition>;
  replace(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
    input: UpdateFormInput,
  ): Promise<FormDefinition>;
  submit(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
    submissionKey: string,
    revision: string,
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
  ): Promise<FormSubmissionReceipt>;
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
  ): Promise<{ version: string; revision: string; expiresAt: Date; savedAt: Date }>;
  getDraft(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
    draftKeyHash: Buffer,
    verify: (schema: FieldSchemaDefinition, answers: FormAnswerInput[], client: PoolClient, stale: boolean) => Promise<readonly FormAnswerInput[] | void>,
    assertActive: (client: PoolClient) => Promise<void>,
  ): Promise<{ version: string; revision: string; currentRevision: string; omittedAnswerCount: number; answers: FormAnswerInput[]; expiresAt: Date; updatedAt: Date }>;
  getReceipt(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
    submissionKey: string,
    assertActive: (client: PoolClient) => Promise<void>,
  ): Promise<FormSubmissionReceipt>;
  exportSubmissions(tenant: TenantContext, context: FormsRequestContext, formId: string, search: string | undefined, authorize: (client: PoolClient) => Promise<void>): Promise<FormSubmissionExport>;
  listSubmissions(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
    page: FormsPageInput,
  ): Promise<FormSubmissionPage>;
  listDrafts(tenant: TenantContext, context: FormsRequestContext, formId: string, page: FormsPageInput): Promise<FormDraftPage>;
  deleteDraft(tenant: TenantContext, context: FormsRequestContext, formId: string, draftId: string): Promise<boolean>;
  deleteOwnDraft(tenant: TenantContext, context: FormsRequestContext, formId: string, draftKeyHash: Buffer, version: string, authorize: (client: PoolClient) => Promise<void>): Promise<void>;
  getSubmission(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
    submissionKey: string,
  ): Promise<FormSubmissionDetailRecord>;
  redactSubmission(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
    submissionKey: string,
    reason: 'manual' | 'retention',
  ): Promise<'redacted' | 'not_found'>;
  listSubmissionAudit(
    tenant: TenantContext,
    context: FormsRequestContext,
    formId: string,
    submissionKey: string,
    page: FormsPageInput,
  ): Promise<FormSubmissionAuditPage>;
}

export type FormsTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;
