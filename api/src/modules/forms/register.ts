import type { FormsService } from './service.ts';
import { formsManifest, formsRoleContribution } from './manifest.ts';

export const formsOperationIds = Object.freeze({
  public: Object.freeze(['getPublishedForm', 'submitForm'] as const),
  admin: Object.freeze([
    'listAdminForms',
    'createAdminForm',
    'getAdminForm',
    'updateAdminForm',
    'listAdminFormSubmissions',
  ] as const),
});

export type FormsRegistration = {
  manifest: typeof formsManifest;
  roleContribution: typeof formsRoleContribution;
  operationIds: typeof formsOperationIds;
  service: FormsService;
};

export function registerForms(service: FormsService): FormsRegistration {
  return Object.freeze({
    manifest: formsManifest,
    roleContribution: formsRoleContribution,
    operationIds: formsOperationIds,
    service,
  });
}
