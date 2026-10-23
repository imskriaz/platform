import type {
  FieldDefinition,
  FieldGroupDefinition,
  FieldRenderType,
  FieldSchemaDocument,
  FieldType,
  FieldValueKind,
} from './types.ts';

type FieldContract = {
  valueKinds: readonly FieldValueKind[];
  renderTypes: readonly FieldRenderType[];
  defaultValueKind: FieldValueKind;
  defaultRenderType: FieldRenderType;
};

const fieldContracts: Readonly<Record<FieldType, FieldContract>> = Object.freeze({
  text: contract(['text'], ['text_input'], 'text', 'text_input'),
  textarea: contract(['text'], ['textarea'], 'text', 'textarea'),
  email: contract(['text'], ['email_input'], 'text', 'email_input'),
  phone: contract(['text'], ['phone_input'], 'text', 'phone_input'),
  url: contract(['text'], ['url_input'], 'text', 'url_input'),
  password: contract(['text'], ['password_input'], 'text', 'password_input'),
  number: contract(['integer', 'decimal'], ['number_input'], 'decimal', 'number_input'),
  date: contract(['text'], ['date_picker'], 'text', 'date_picker'),
  month: contract(['text'], ['month_picker'], 'text', 'month_picker'),
  datetime: contract(['timestamp'], ['datetime_picker'], 'timestamp', 'datetime_picker'),
  select: contract(['text', 'integer', 'decimal'], ['select'], 'text', 'select'),
  radio: contract(['text', 'integer', 'decimal'], ['radio_group'], 'text', 'radio_group'),
  checkbox: contract(['json'], ['checkbox_group', 'searchable_multiselect'], 'json', 'checkbox_group'),
  toggle: contract(['boolean'], ['toggle'], 'boolean', 'toggle'),
  file: contract(['json'], ['file_upload'], 'json', 'file_upload'),
  hidden: contract(['text', 'integer', 'decimal', 'boolean', 'timestamp', 'json'], ['hidden'], 'text', 'hidden'),
});

export type CreateFieldDefinitionInput = {
  key: string;
  label: string;
  field_type?: FieldType;
  value_kind?: FieldValueKind;
  render_type?: FieldRenderType;
  sort_order?: number;
  general?: Partial<Omit<FieldDefinition['general'], 'label' | 'render_type'>>;
  input?: Partial<FieldDefinition['input']>;
  options?: FieldDefinition['options'];
  default?: FieldDefinition['default'];
  suggestions?: FieldDefinition['suggestions'];
  conditions?: FieldDefinition['conditions'];
  conditions_enabled?: boolean;
  visibility?: FieldDefinition['visibility'];
  repeat?: FieldDefinition['repeat'];
};

export type CreateFieldGroupDefinitionInput = {
  key: string;
  label: string;
  description?: string;
  sort_order?: number;
  step?: FieldGroupDefinition['step'];
  repeat?: FieldGroupDefinition['repeat'];
  groups?: readonly FieldGroupDefinition[];
  fields?: readonly FieldDefinition[];
};

export function createFieldDefinition(input: CreateFieldDefinitionInput): FieldDefinition {
  const fieldType = input.field_type ?? 'text';
  const contract = fieldContracts[fieldType];
  return {
    key: input.key,
    field_type: fieldType,
    value_kind: input.value_kind ?? contract.defaultValueKind,
    sort_order: input.sort_order ?? 0,
    general: {
      label: input.label,
      render_type: input.render_type ?? contract.defaultRenderType,
      description: '',
      placeholder: '',
      description_placement: 'after',
      size: 'medium',
      label_visibility: 'visible',
      width: 12,
      break_before: false,
      ...input.general,
    },
    input: {
      required: false,
      mask: '',
      read_only: false,
      password: fieldType === 'password',
      edit_lock: 'none',
      redact: false,
      moderation: false,
      remove_field: false,
      ...input.input,
    },
    conditions: input.conditions ? structuredClone(input.conditions) : [],
    ...(input.conditions_enabled === undefined ? {} : { conditions_enabled: input.conditions_enabled }),
    visibility: input.visibility ? structuredClone(input.visibility) : [],
    ...(input.options === undefined ? {} : { options: structuredClone(input.options) }),
    ...(input.default === undefined ? {} : { default: structuredClone(input.default) }),
    ...(input.suggestions === undefined ? {} : { suggestions: structuredClone(input.suggestions) }),
    ...(input.repeat === undefined ? {} : { repeat: structuredClone(input.repeat) }),
  };
}

export function createFieldGroupDefinition(
  input: CreateFieldGroupDefinitionInput,
): FieldGroupDefinition {
  return {
    key: input.key,
    label: input.label,
    description: input.description ?? '',
    sort_order: input.sort_order ?? 0,
    groups: input.groups ? structuredClone([...input.groups]) : [],
    fields: input.fields ? structuredClone([...input.fields]) : [],
    ...(input.step === undefined ? {} : { step: structuredClone(input.step) }),
    ...(input.repeat === undefined ? {} : { repeat: structuredClone(input.repeat) }),
  };
}

export function createFieldSchemaDocument(input: {
  context_key: string;
  schema_key: string;
  groups?: readonly FieldGroupDefinition[];
}): FieldSchemaDocument {
  return {
    context_key: input.context_key,
    schema_key: input.schema_key,
    groups: input.groups ? structuredClone([...input.groups]) : [],
  };
}

export function flattenFieldGroups(
  groups: readonly FieldGroupDefinition[],
): FieldGroupDefinition[] {
  return groups.flatMap((group) => [group, ...flattenFieldGroups(group.groups)]);
}

export function flattenFields(
  groups: readonly FieldGroupDefinition[],
): FieldDefinition[] {
  return flattenFieldGroups(groups).flatMap((group) => group.fields);
}

export function defaultValueKindForFieldType(fieldType: FieldType): FieldValueKind {
  return fieldContracts[fieldType].defaultValueKind;
}

export function defaultRenderTypeForFieldType(fieldType: FieldType): FieldRenderType {
  return fieldContracts[fieldType].defaultRenderType;
}

export function renderTypesForFieldType(fieldType: FieldType): readonly FieldRenderType[] {
  return [...fieldContracts[fieldType].renderTypes];
}

export function isFieldContractCompatible(
  fieldType: FieldType,
  valueKind: FieldValueKind,
  renderType: FieldRenderType,
): boolean {
  const contract = fieldContracts[fieldType];
  return contract.valueKinds.includes(valueKind) && contract.renderTypes.includes(renderType);
}

function contract(
  valueKinds: readonly FieldValueKind[],
  renderTypes: readonly FieldRenderType[],
  defaultValueKind: FieldValueKind,
  defaultRenderType: FieldRenderType,
): FieldContract {
  return Object.freeze({ valueKinds, renderTypes, defaultValueKind, defaultRenderType });
}
