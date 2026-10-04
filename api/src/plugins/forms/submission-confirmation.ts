import { flattenFields, matchesTextConditionGroup } from '@platform/field';
import { InvalidStoredFormError } from './errors.ts';
import { confirmationInput, confirmationSnapshotInput, confirmationsInput } from './validation.ts';
import { renderFormText } from './text-templates.ts';
import { submissionValues } from './submission-values.ts';
import type { FormConfirmation, FormDefinition, NormalizedFormAnswer } from './types.ts';

export function submissionConfirmation(form: FormDefinition, answers: readonly NormalizedFormAnswer[]): FormConfirmation {
  const fields = new Set(flattenFields(form.schema.groups).filter((field) => !field.input.remove_field).map((field) => field.key));
  const values = submissionValues(answers);
  try {
    const rules = confirmationsInput(form.confirmations ?? []);
    if (rules.some((rule) => rule.conditions.some((condition) => !fields.has(condition.field_key)))) throw new InvalidStoredFormError();
    const selected = rules.find((rule) => matchesTextConditionGroup(rule.match, rule.conditions, values))?.confirmation
      ?? confirmationInput(form.confirmation ?? { type: 'message', message: form.confirmation_message });
    return confirmationSnapshotInput({ ...selected, message: renderFormText(selected.message, form, fields, values, 4_000) });
  } catch { throw new InvalidStoredFormError(); }
}
