import type { FormsService } from './service.ts';
import { formsManifest, formsRoleContribution } from './manifest.ts';
import type { FormsHooks } from './hooks.ts';
import type { CoreHooks } from '@platform/api/core-hooks';

export type FormsRegistration = {
  manifest: typeof formsManifest;
  roleContribution: typeof formsRoleContribution;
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
    service,
    hooks: context.hooks,
    coreHooks: context.coreHooks,
  });
}
