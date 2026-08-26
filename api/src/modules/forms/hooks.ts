import type { HookScope } from '../../core/extensions/hooks.ts';
import { Hooks } from '../../core/extensions/hooks.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import type { FormsActor, SubmitFormInput } from './types.ts';

export type FormsSubmissionCreatedEvent = {
  tenant: TenantContext;
  formId: string;
  submissionKey: string;
  submittedByUserId: string | null;
};

export type FormsHookContext = {
  tenant: TenantContext;
  actor: FormsActor;
  formId: string;
};

export type FormsFilterDefinitions = {
  'forms.submission.beforeValidate': {
    value: SubmitFormInput;
    args: readonly [context: FormsHookContext];
  };
};

export type FormsActionDefinitions = {
  'forms.submission.created': readonly [event: FormsSubmissionCreatedEvent];
};

export type FormsHooks = HookScope<FormsActionDefinitions, FormsFilterDefinitions>;
export type RegisterFormsHooks = (hooks: FormsHooks) => void;

export function createFormsHooks(
  registrations: readonly RegisterFormsHooks[] = [],
): FormsHooks {
  const registry = new Hooks<FormsActionDefinitions, FormsFilterDefinitions>();
  const hooks = registry.scope({
    owner: 'module:forms',
    prefix: 'forms.',
    names: [
      'forms.submission.beforeValidate',
      'forms.submission.created',
    ],
  });
  for (const register of registrations) register(hooks);
  registry.freeze();
  return hooks;
}
