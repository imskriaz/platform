import { notificationDelivery } from './channels/service.ts';
import {
  assertFieldSubmissionSchemaSupported,
  InvalidFieldSubmissionError,
  flattenFields,
  fieldSubmissionProvenance,
  type FieldSchemaDefinition,
  type FieldAudienceContext,
  type FieldSubmissionAnswer,
  type NormalizedFieldSubmissionAnswer,
} from '@platform/field';
import { SiteFieldSchemaRepository } from './field/schema-repository.ts';
import { PostgreSQLPluginActivationRepository } from './plugins/activation.ts';
import type { RoleAuthorizationService } from './roles/service.ts';
import type { CoreHooks } from './extensions/core-hooks.ts';
import type { PluginManifest } from './plugins/types.ts';
import { FieldRuntime } from './field/runtime.ts';
import { PostgreSQLFieldValueLocks, fieldValueLockedOccurrences, type FieldValueLockOwner } from './field/value-locks.ts';
import type { FieldSourceService } from './field/source-service.ts';
import { FieldAudienceResolver } from './field/audience.ts';
import { FormsInactiveError } from '@platform/forms/server/errors';
import { PostgreSQLFormsRepository } from '@platform/forms/server/repository';
import { registerForms } from '@platform/forms/server/register';
import { createFormsHooks } from '@platform/forms/server/hooks';
import { formsManifest } from '@platform/forms/server/manifest';
import { FormsService } from '@platform/forms/server/service';
import type {
  FormsActor,
  FormsFieldValueValidator,
  NormalizedFormAnswer,
  FormsFieldValidationContext,
} from '@platform/forms/server/types';

export function createFormsRegistration(
  authorization: RoleAuthorizationService,
  coreHooks: CoreHooks,
  manifests: readonly PluginManifest[],
  sharedField?: FieldRuntime,
  sources?: FieldSourceService,
) {
  const activationRepository = new PostgreSQLPluginActivationRepository(manifests);
  const activation = {
    assertActive: async (tenant: { network_id: string; site_id: string }, client?: Parameters<typeof activationRepository.enabled>[2]) => {
      if (!await activationRepository.enabled({
        scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id,
      }, formsManifest, client)) {
        throw new FormsInactiveError();
      }
    },
  };
  const authorizer = {
    allowed: (
      actor: FormsActor,
      scope: { scopeType: 'site'; networkId: string; siteId: string },
      capability: 'forms.definitions' | 'forms.submissions',
      action: 'view' | 'create' | 'edit' | 'publish' | 'archive' | 'redact',
      transactionContext: Parameters<RoleAuthorizationService['allowed']>[4],
      client?: Parameters<RoleAuthorizationService['allowed']>[5],
    ) => authorization.allowed(
      { ...actor, networkId: scope.networkId },
      scope,
      capability,
      action,
      transactionContext,
      client,
    ),
  };
  const field = sharedField ?? new FieldRuntime(coreHooks);
  const locks = new PostgreSQLFieldValueLocks();
  const owner = (context: FormsFieldValidationContext): FieldValueLockOwner => ({
    context: 'form_draft', resourceKey: context.draftKeyHash!.toString('hex'), userId: context.actor.userId,
    networkId: context.tenant.network_id, siteId: context.tenant.site_id,
  });
  async function history(schema: FieldSchemaDefinition, context: FormsFieldValidationContext) {
    if (!context.draftKeyHash) return { now: Date.now(), first_saved: {}, answers: [] };
    const scope = owner(context);
    await locks.serialize(context.client, scope);
    const stored = await context.client.query<{ draft_answers: FieldSubmissionAnswer[]; draft_provenance: Record<string, string> }>(`SELECT draft_answers, draft_provenance FROM form_draft
      WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND form_id=$3::BIGINT AND draft_key_hash=$4::BYTEA
        AND owner_user_id=$5::BIGINT AND expires_at > clock_timestamp() LIMIT 1`,
    [context.tenant.network_id, context.tenant.site_id, context.formId, context.draftKeyHash, context.actor.userId]);
    const fields = new Map(flattenFields(schema.groups).map(field => [field.key, field]));
    const provenance = fieldSubmissionProvenance(schema);
    const previous = stored.rows[0]?.draft_provenance;
    const answers = (stored.rows[0]?.draft_answers ?? []).flatMap(answer => {
      const definition = fields.get(answer.field_key);
      if (!definition?.id || !previous || previous[answer.field_key] !== provenance[answer.field_key]) return [];
      if (!(typeof answer.value === 'string' || typeof answer.value === 'boolean' || (Array.isArray(answer.value) && answer.value.every(value => typeof value === 'string')))) return [];
      return [{ field_id: definition.id, field_key: definition.key, occurrence_path: answer.occurrence_path, value_kind: definition.value_kind, value: answer.value }];
    });
    return locks.snapshot(context.client, scope, answers);
  }
  async function validate(schema: FieldSchemaDefinition, answers: readonly FieldSubmissionAnswer[], audience: FieldAudienceContext, context: FormsFieldValidationContext | undefined, partial: boolean, recover = false) {
    if (!context) throw new TypeError('The trusted Forms value context is unavailable.');
    const persisted = await history(schema, context);
    const runtimeContext = { operation: `forms.${context.operation}`, contextKey: schema.context_key, schemaKey: schema.schema_key, tenant: context.tenant, actor: context.actor, audience };
    const options = { audience, partial, capabilities: { files: true as const, edit_locks: true as const }, persisted };
    const normalized = await (recover ? field.recoverSubmission(schema, answers, runtimeContext, options) : field.processSubmission(schema, answers, runtimeContext, options));
    return normalized.map(storedAnswer);
  }
  const values: FormsFieldValueValidator = {
    async assertSupported(schema) {
      sources?.assertSupported(schema);
      assertFieldSubmissionSchemaSupported(schema, { capabilities: { files: true, edit_locks: true, ...(sources ? { dynamic_sources: true, suggestions: true } : {}) } });
    },
    async validate(schema, answers, audience, context) {
      return validate(schema, answers, audience, context, false);
    },
    async validateDraft(schema, answers, audience, context) {
      return validate(schema, answers, audience, context, true);
    },
    async recoverDraft(schema, answers, audience, context) {
      return validate(schema, answers, audience, context, true, true);
    },
    async recordDraft(answers, context) {
      if (context.operation !== 'save' || !context.draftKeyHash) throw new TypeError('The trusted Forms draft save context is unavailable.');
      await locks.record(context.client, owner(context), answers.map(fieldAnswer));
    },
    async lockedOccurrences(schema, context, answers, audience) {
      const persisted = await history(schema, context);
      if (answers) persisted.answers = answers.map(fieldAnswer);
      return fieldValueLockedOccurrences(schema, persisted, audience);
    },
    async source(schema, input, context, signal, persistedContext) {
      if (!sources) throw new FormsInactiveError();
      return field.querySource(schema, input, { ...context, operation: 'forms.source', contextKey: schema.context_key, schemaKey: schema.schema_key }, { signal, ...(persistedContext ? { persisted: await history(schema, persistedContext) } : {}) });
    },
  };
  const hooks = createFormsHooks();
  const repository = new PostgreSQLFormsRepository(new SiteFieldSchemaRepository('form', 'Form'));
  const service = new FormsService(
    repository,
    activation,
    authorizer,
    values,
    new FieldAudienceResolver(authorization),
    hooks,
    repository.attachments,
    { available: (tenant, type, sensitive) => notificationDelivery().available(tenant, type, sensitive) },
  );
  return registerForms(service, { hooks, coreHooks });
}

function fieldAnswer(answer: NormalizedFormAnswer): NormalizedFieldSubmissionAnswer {
  return { field_id: answer.fieldId, field_key: answer.fieldKey, occurrence_path: answer.occurrencePath, value_kind: answer.valueKind,
    value: answer.valueText ?? answer.valueInteger ?? answer.valueDecimal ?? answer.valueBoolean ?? answer.valueTimestamp ?? answer.valueJson as string[],
  };
}

function storedAnswer(answer: NormalizedFieldSubmissionAnswer): NormalizedFormAnswer {
  if (!answer.field_id) {
    throw new InvalidFieldSubmissionError([
      { code: 'unsupported_field', field_key: answer.field_key },
    ]);
  }
  const stored: NormalizedFormAnswer = {
    fieldId: answer.field_id,
    fieldKey: answer.field_key,
    occurrencePath: [...answer.occurrence_path],
    valueKind: answer.value_kind,
    valueText: null,
    valueInteger: null,
    valueDecimal: null,
    valueBoolean: null,
    valueTimestamp: null,
    valueJson: null,
  };
  switch (answer.value_kind) {
    case 'text':
      stored.valueText = scalarString(answer);
      break;
    case 'integer':
      stored.valueInteger = scalarString(answer);
      break;
    case 'decimal':
      stored.valueDecimal = scalarString(answer);
      break;
    case 'boolean':
      if (typeof answer.value !== 'boolean') invalidNormalized(answer);
      stored.valueBoolean = answer.value as boolean;
      break;
    case 'timestamp':
      stored.valueTimestamp = scalarString(answer);
      break;
    case 'json':
      if (!Array.isArray(answer.value)) invalidNormalized(answer);
      stored.valueJson = answer.value;
      break;
  }
  return stored;
}

function scalarString(answer: NormalizedFieldSubmissionAnswer): string {
  if (typeof answer.value !== 'string') invalidNormalized(answer);
  return answer.value as string;
}

function invalidNormalized(answer: NormalizedFieldSubmissionAnswer): never {
  throw new InvalidFieldSubmissionError([
    { code: 'invalid_value', field_key: answer.field_key },
  ]);
}
