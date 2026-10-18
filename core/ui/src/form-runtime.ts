import {
  resolveEffectiveFieldState,
  type EffectiveFieldAccess,
  type FieldAudienceContext,
  type FieldDefinition,
  type FieldGeneralSettings,
  type FieldInputSettings,
  type FieldValue,
  type FieldValueMap,
  type FieldConditionValueKinds,
} from '@platform/field';

export type FormMode = 'edit' | 'read';
export type FormPlacement = 'page' | 'dialog' | 'sidebar' | 'inline';

export type FormAudience = FieldAudienceContext;

export const emptyFormAudience: FormAudience = Object.freeze({
  roles: [],
  member_types: [],
  user_memberships: [],
});

export type FormFieldError = string | readonly string[];
export type FormFieldErrors = Readonly<Record<string, FormFieldError | undefined>>;

export type ResolvedFormField = {
  general: FieldGeneralSettings;
  input: FieldInputSettings;
  value: FieldValue | undefined;
  access: EffectiveFieldAccess;
  hidden: boolean;
  readOnly: boolean;
  redacted: boolean;
  required: boolean;
};

export function resolveFormField(
  field: FieldDefinition,
  values: FieldValueMap,
  mode: FormMode,
  audience: FormAudience = emptyFormAudience,
  kinds?: FieldConditionValueKinds,
): ResolvedFormField {
  const effective = resolveEffectiveFieldState(field, values, audience, kinds);
  const readOnly = mode === 'read' || effective.access !== 'editable';

  return {
    general: effective.field.general,
    input: effective.field.input,
    value: effective.value,
    access: effective.access,
    hidden: !effective.visible,
    readOnly,
    redacted: effective.access === 'redacted',
    required: mode === 'edit' && effective.field.input.required && !readOnly,
  };
}

export function errorMessages(error: FormFieldError | undefined): readonly string[] {
  if (error === undefined) return [];
  return typeof error === 'string' ? [error] : error;
}

export function displayFieldValue(value: FieldValue | undefined): string {
  if (value === undefined || value === null || value === '') return 'Not provided';
  if (Array.isArray(value)) return value.length === 0 ? 'Not provided' : value.map(displayScalar).join(', ');
  return displayScalar(value);
}

function displayScalar(value: Exclude<FieldValue, readonly unknown[]>): string {
  if (value === null || value === '') return 'Not provided';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}
