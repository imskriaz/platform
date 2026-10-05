import type { FormsService } from './service.ts';
import { formsManifest, formsRoleContribution } from './manifest.ts';
import type { FormsHooks } from './hooks.ts';
import type { CoreHooks } from '../../core/extensions/core-hooks.ts';

export const formsOperationIds = Object.freeze({
  public: Object.freeze(['getPublishedForm', 'submitForm', 'saveFormDraft', 'getFormDraft', 'getFormReceipt'] as const),
  admin: Object.freeze([
    'listAdminForms',
    'listAdminFormTemplates',
    'createAdminFormTemplate',
    'deleteAdminFormTemplate',
    'createAdminForm',
    'getAdminFormCreation',
    'duplicateAdminForm',
    'getAdminForm',
    'updateAdminForm',
    'listAdminFormSubmissions',
    'listAdminFormDrafts',
    'deleteAdminFormDraft',
    'getAdminFormSubmission',
    'deleteAdminFormSubmission',
    'getAdminFormSubmissionAudit',
  ] as const),
});

export type FormsRegistration = {
  manifest: typeof formsManifest;
  roleContribution: typeof formsRoleContribution;
  operationIds: typeof formsOperationIds;
  service: FormsService;
  hooks: FormsHooks;
  coreHooks: CoreHooks;
};

export function registerForms(
  service: FormsService,
  context: { hooks: FormsHooks; coreHooks: CoreHooks },
): FormsRegistration {
  return Object.freeze({
    manifest: formsManifest,
    roleContribution: formsRoleContribution,
    operationIds: formsOperationIds,
    service,
    hooks: context.hooks,
    coreHooks: context.coreHooks,
  });
}
