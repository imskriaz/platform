export const fieldTypes = [
  'text', 'textarea', 'email', 'phone', 'url', 'password', 'number', 'date',
  'datetime', 'select', 'radio', 'checkbox', 'toggle', 'file', 'hidden',
] as const;

export type FieldType = typeof fieldTypes[number];

export const fieldValueKinds = [
  'text', 'integer', 'decimal', 'boolean', 'timestamp', 'json',
] as const;

export type FieldValueKind = typeof fieldValueKinds[number];

export type FieldScalarValue = string | number | boolean | null;
export type FieldValue = FieldScalarValue | FieldScalarValue[];

export const conditionOperators = [
  'equals', 'not_equals', 'contains', 'not_contains', 'starts_with', 'ends_with',
  'greater_than', 'greater_than_or_equal', 'less_than', 'less_than_or_equal',
  'is_empty', 'is_not_empty', 'in', 'not_in',
] as const;

export type ConditionOperator = typeof conditionOperators[number];
export type ConditionMatch = 'all' | 'any';

export const fieldSettingPaths = [
  'general.label', 'general.description', 'general.placeholder',
  'general.description_placement', 'general.size', 'general.label_visibility',
  'general.width', 'general.break_before', 'input.required', 'input.mask',
  'input.read_only', 'input.password', 'input.edit_lock', 'input.redact',
  'input.moderation', 'input.remove_field', 'display.visible', 'display.value',
] as const;

export type FieldSettingPath = typeof fieldSettingPaths[number];

export type FieldConditionRule = {
  field_key: string;
  operator: ConditionOperator;
  value?: FieldValue;
};

export type FieldConditionImpact = {
  setting: FieldSettingPath;
  value: FieldValue;
};

export type FieldCondition = {
  key: string;
  match: ConditionMatch;
  rules: FieldConditionRule[];
  impacts: FieldConditionImpact[];
};

export type FieldSourceKind = 'custom' | 'entries' | 'query' | 'database' | 'delegate';

export type FieldSource = {
  type: FieldSourceKind;
  provider_key?: string;
  entries?: Array<{ value: string; label: string }>;
  query?: {
    resource: string;
    search_field?: string;
    label_field: string;
    value_field: string;
    filters?: Array<{ field: string; operator: ConditionOperator; value: FieldValue }>;
    order?: { field: string; direction: 'asc' | 'desc' };
    limit?: number;
  };
  delegate_field_key?: string;
};

export type FieldGeneralSettings = {
  label: string;
  render_type: string;
  description: string;
  placeholder: string;
  description_placement: 'before' | 'after';
  size: 'small' | 'medium' | 'large';
  label_visibility: 'visible' | 'hidden';
  width: 3 | 4 | 6 | 8 | 9 | 12;
  break_before: boolean;
};

export type FieldInputSettings = {
  required: boolean;
  mask: string;
  read_only: boolean;
  password: boolean;
  edit_lock: 'none' | 'after_first_save' | 'timed';
  edit_lock_seconds?: number;
  redact: boolean;
  moderation: boolean;
  remove_field: boolean;
};

export type FieldSuggestionSettings = {
  enabled: boolean;
  mode: 'suggest' | 'auto_fill';
  source: FieldSource;
  mappings: Array<{ source_field: string; target_field_key: string }>;
};

export type FieldVisibilityRule = {
  audience: 'role' | 'membership';
  values: string[];
  access: 'editable' | 'read_only' | 'redacted' | 'hidden';
};

export type FieldDefinition = {
  id?: string;
  key: string;
  field_type: FieldType;
  value_kind: FieldValueKind;
  sort_order: number;
  general: FieldGeneralSettings;
  input: FieldInputSettings;
  options?: FieldSource;
  default?: FieldSource & { value?: FieldValue };
  suggestions?: FieldSuggestionSettings;
  conditions: FieldCondition[];
  visibility: FieldVisibilityRule[];
};

export type FieldGroupDefinition = {
  id?: string;
  key: string;
  label: string;
  description: string;
  sort_order: number;
  step?: { key: string; label: string; sort_order: number };
  groups: FieldGroupDefinition[];
  fields: FieldDefinition[];
};

export type FieldSchemaDefinition = {
  context_key: string;
  schema_key: string;
  revision: string;
  groups: FieldGroupDefinition[];
};

export type FieldGeneralSettingsOverride = Partial<FieldGeneralSettings>;
export type FieldInputSettingsOverride = Omit<Partial<FieldInputSettings>, 'edit_lock_seconds'> & {
  edit_lock_seconds?: number | null;
};

export type FieldDefinitionOverride = {
  general?: FieldGeneralSettingsOverride;
  input?: FieldInputSettingsOverride;
  options?: FieldSource | null;
  default?: (FieldSource & { value?: FieldValue }) | null;
  suggestions?: FieldSuggestionSettings | null;
  conditions?: FieldCondition[];
  visibility?: FieldVisibilityRule[];
};

export type FieldSchemaOverrides = {
  fields: Record<string, FieldDefinitionOverride>;
};

export type FieldValueMap = Readonly<Record<string, FieldValue | undefined>>;
