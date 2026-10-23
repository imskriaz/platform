export const fieldTypes = [
  'text', 'textarea', 'email', 'phone', 'url', 'password', 'number', 'date', 'month',
  'datetime', 'select', 'radio', 'checkbox', 'toggle', 'file', 'hidden',
] as const;

export type FieldType = typeof fieldTypes[number];

export const fieldRenderTypes = [
  'text_input', 'textarea', 'email_input', 'phone_input', 'url_input',
  'password_input', 'number_input', 'date_picker', 'month_picker', 'datetime_picker',
  'select', 'radio_group', 'checkbox_group', 'searchable_multiselect', 'toggle', 'file_upload', 'hidden',
] as const;

export type FieldRenderType = typeof fieldRenderTypes[number];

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
  'general.label', 'general.render_type', 'general.description', 'general.placeholder',
  'general.description_placement', 'general.size', 'general.label_visibility',
  'general.width', 'general.break_before', 'input.required', 'input.mask',
  'input.read_only', 'input.password', 'input.edit_lock', 'input.edit_lock_seconds', 'input.redact',
  'input.moderation', 'input.remove_field', 'display.visible', 'display.value',
] as const;

export type FieldSettingPath = typeof fieldSettingPaths[number];

export type FieldSettingValueMap = {
  'general.label': string;
  'general.render_type': FieldRenderType;
  'general.description': string;
  'general.placeholder': string;
  'general.description_placement': FieldGeneralSettings['description_placement'];
  'general.size': FieldGeneralSettings['size'];
  'general.label_visibility': FieldGeneralSettings['label_visibility'];
  'general.width': FieldGeneralSettings['width'];
  'general.break_before': boolean;
  'input.required': boolean;
  'input.mask': string;
  'input.read_only': boolean;
  'input.password': boolean;
  'input.edit_lock': FieldInputSettings['edit_lock'];
  'input.edit_lock_seconds': number | null;
  'input.redact': boolean;
  'input.moderation': boolean;
  'input.remove_field': boolean;
  'display.visible': boolean;
  'display.value': FieldValue;
};

export type ConditionRule = {
  field_key: string;
  operator: ConditionOperator;
  value?: FieldValue;
};

export type ConditionGroup = {
  match: ConditionMatch;
  rules: ConditionRule[];
};

export type FieldConditionImpact = {
  [Setting in FieldSettingPath]: {
    setting: Setting;
    value: FieldSettingValueMap[Setting];
  }
}[FieldSettingPath];

export type FieldCondition = ConditionGroup & {
  key: string;
  enabled?: boolean;
  impacts: FieldConditionImpact[];
};

export type FieldSourceKind = 'custom' | 'entries' | 'query' | 'database' | 'delegate';

export type FieldSource = {
  type: FieldSourceKind;
  enabled?: boolean;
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
  render_type: FieldRenderType;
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
  mappings: Array<{ source_field: string; target_field_key: string; enabled?: boolean }>;
};

export type FieldVisibilityRule = {
  audience: 'role' | 'member_type' | 'user_membership';
  values: string[];
  access: 'editable' | 'read_only' | 'redacted' | 'hidden';
};

/** Bounded cardinality for a repeatable field or layout group. */
export type FieldRepeatDefinition = {
  minimum_items: number;
  initial_items: number;
  maximum_items: number;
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
  conditions_enabled?: boolean;
  visibility: FieldVisibilityRule[];
  repeat?: FieldRepeatDefinition;
};

export type FieldGroupDefinition = {
  id?: string;
  key: string;
  label: string;
  description: string;
  sort_order: number;
  step?: { key: string; label: string; sort_order: number };
  repeat?: FieldRepeatDefinition;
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
  conditions_enabled?: boolean;
  visibility?: FieldVisibilityRule[];
};

export type FieldSchemaOverrides = {
  fields: Record<string, FieldDefinitionOverride>;
};

export type FieldValueMap = Readonly<Record<string, FieldValue | undefined>>;

export type FieldSchemaDocument = Omit<FieldSchemaDefinition, 'revision'>;

export type FieldAudienceContext = {
  roles?: readonly string[];
  member_types?: readonly string[];
  user_memberships?: readonly string[];
};

/** Execution context shared by every schema-driven input surface. */
export type FieldRuntimeContext = {
  operation: string;
  contextKey: string;
  schemaKey: string;
  actor?: { userId: string };
  audience?: FieldAudienceContext;
};

export type EffectiveFieldAccess = FieldVisibilityRule['access'];

export type EffectiveFieldState = {
  field: FieldDefinition;
  visible: boolean;
  access: EffectiveFieldAccess;
  value: FieldValue | undefined;
};

export type FieldSourceRecord = Readonly<Record<string, FieldScalarValue>>;

export type FieldSourceRequest = {
  resource: string;
  search?: string;
  filters: NonNullable<NonNullable<FieldSource['query']>['filters']>;
  order?: NonNullable<FieldSource['query']>['order'];
  limit: number;
};

export type FieldSourceProvider = {
  key: string;
  resolve(request: FieldSourceRequest, signal?: AbortSignal): Promise<readonly FieldSourceRecord[]>;
};
