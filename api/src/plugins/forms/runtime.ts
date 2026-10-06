import {
  assertFieldSubmissionSchemaSupported,
  InvalidFieldSubmissionError,
  type NormalizedFieldSubmissionAnswer,
} from '@platform/field';
import { SiteFieldSchemaRepository } from '../../core/field/schema-repository.ts';
import { PostgreSQLPluginActivationRepository } from '../../core/plugins/activation.ts';
import type { RoleAuthorizationService } from '../../core/roles/service.ts';
import type { CoreHooks } from '../../core/extensions/core-hooks.ts';
import type { PluginManifest } from '../../core/plugins/types.ts';
import { FieldRuntime } from '../../core/field/runtime.ts';
import { FieldAudienceResolver } from '../../core/field/audience.ts';
import { FormsInactiveError } from './errors.ts';
import { PostgreSQLFormsRepository } from './repository.ts';
import { registerForms } from './register.ts';
import { createFormsHooks } from './hooks.ts';
import { formsManifest } from './manifest.ts';
import { FormsService } from './service.ts';
import type {
  FormsActor,
  FormsFieldValueValidator,
  NormalizedFormAnswer,
} from './types.ts';

export function createFormsRegistration(
  authorization: RoleAuthorizationService,
  coreHooks: CoreHooks,
  manifests: readonly PluginManifest[],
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
  const field = new FieldRuntime(coreHooks);
  const values: FormsFieldValueValidator = {
    async assertSupported(schema) {
      assertFieldSubmissionSchemaSupported(schema, { capabilities: { files: true } });
    },
    async validate(schema, answers, audience) {
      return (await field.processSubmission(schema, answers, {
        operation: 'forms.submit',
        contextKey: schema.context_key,
        schemaKey: schema.schema_key,
      }, { audience, capabilities: { files: true } })).map(storedAnswer);
    },
    async validateDraft(schema, answers, audience) {
      return (await field.processSubmission(schema, answers, {
        operation: 'forms.draft',
        contextKey: schema.context_key,
        schemaKey: schema.schema_key,
      }, { audience, partial: true, capabilities: { files: true } })).map(storedAnswer);
    },
    async recoverDraft(schema, answers, audience) {
      return (await field.recoverSubmission(schema, answers, {
        operation: 'forms.draft',
        contextKey: schema.context_key,
        schemaKey: schema.schema_key,
      }, { audience, partial: true, capabilities: { files: true } })).map(storedAnswer);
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
  );
  return registerForms(service, { hooks, coreHooks });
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
