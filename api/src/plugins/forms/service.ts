import { projectFieldSchemaForAudience } from '@platform/field';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import {
  FormsForbiddenError,
} from './errors.ts';
import type {
  FormDefinition,
  FormPage,
  FormSubmissionPage,
  FormSubmissionDetail,
  FormSubmissionReceipt,
  FormsActivationGate,
  FormsActor,
  FormsAudienceResolver,
  FormsAuthorizer,
  FormsFieldValueValidator,
  FormsListInput,
  FormsPageInput,
  FormsRepositoryContract,
} from './types.ts';
import {
  createFormInput,
  formId,
  formsListInput,
  formsPageInput,
  submissionKey,
  submitFormInput,
  updateFormInput,
} from './validation.ts';
import { createFormsHooks, type FormsHooks } from './hooks.ts';

const noHooks = createFormsHooks();

export class FormsService {
  readonly #repository: FormsRepositoryContract;
  readonly #activation: FormsActivationGate;
  readonly #authorization: FormsAuthorizer;
  readonly #values: FormsFieldValueValidator;
  readonly #audience: FormsAudienceResolver;
  readonly #hooks: FormsHooks;

  constructor(
    repository: FormsRepositoryContract,
    activation: FormsActivationGate,
    authorization: FormsAuthorizer,
    values: FormsFieldValueValidator,
    audience: FormsAudienceResolver,
    hooks: FormsHooks = noHooks,
  ) {
    this.#repository = repository;
    this.#activation = activation;
    this.#authorization = authorization;
    this.#values = values;
    this.#audience = audience;
    this.#hooks = hooks;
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
    return this.#repository.create(tenant, adminRequestContext(tenant, actor), createFormInput(rawInput));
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
    const { notifications: _notifications, ...published } = form;
    return { ...published, schema: projectFieldSchemaForAudience(form.schema, audience.context) };
  }

  async submit(
    tenant: TenantContext,
    actor: FormsActor,
    rawFormId: string,
    rawSubmissionKey: unknown,
    rawInput: unknown,
  ): Promise<FormSubmissionReceipt> {
    await this.#activation.assertActive(tenant);
    requireMember(actor);
    const id = formId(rawFormId);
    const input = await this.#hooks.applyFilters(
      'forms.submission.beforeValidate',
      submitFormInput(rawInput),
      { tenant, actor, formId: id },
    );
    const receipt = await this.#repository.submit(
      tenant,
      publicRequestContext(tenant, actor),
      id,
      submissionKey(rawSubmissionKey),
      input.revision,
      (client) => this.#activation.assertActive(tenant, client),
      async (schema, client) => {
        const audience = await this.#audience.resolve(tenant, actor, client);
        if (!audience.networkMember) throw new FormsForbiddenError();
        return this.#values.validate(schema, input.answers, audience.context);
      },
    );
    if (!receipt.replayed) await this.#notifySubmission(tenant, actor, receipt);
    return receipt;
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

  async getSubmission(
    tenant: TenantContext,
    actor: FormsActor,
    rawFormId: string,
    rawSubmissionKey: unknown,
  ): Promise<FormSubmissionDetail> {
    await this.#activation.assertActive(tenant);
    await this.#require(tenant, actor, 'forms.submissions', 'view');
    return this.#repository.getSubmission(
      tenant,
      adminRequestContext(tenant, actor),
      formId(rawFormId),
      submissionKey(rawSubmissionKey),
    );
  }

  async #require(
    tenant: TenantContext,
    actor: FormsActor,
    capability: 'forms.definitions' | 'forms.submissions',
    action: 'view' | 'create' | 'edit' | 'publish' | 'archive',
  ): Promise<void> {
    if (!await this.#authorization.allowed(
      actor,
      { scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id },
      capability,
      action,
      transactionContext(tenant, actor),
    )) throw new FormsForbiddenError();
  }

  async #notifySubmission(
    tenant: TenantContext,
    actor: FormsActor,
    receipt: FormSubmissionReceipt,
  ): Promise<void> {
    try {
      await this.#hooks.doAction('forms.submission.created', {
        tenant,
        formId: receipt.form_id,
        submissionKey: receipt.submission_key,
        submittedByUserId: actor.userId,
      });
    } catch (error) {
      console.error('Forms submission hook failed after the immutable submission was stored.', error);
    }
  }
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
