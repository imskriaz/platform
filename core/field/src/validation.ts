import {
  conditionOperators,
  fieldRenderTypes,
  fieldSettingPaths,
  fieldTypes,
  fieldValueKinds,
  type ConditionGroup,
  type ConditionRule,
  type FieldCondition,
  type FieldDefinition,
  type FieldDefinitionOverride,
  type FieldGeneralSettings,
  type FieldGroupDefinition,
  type FieldInputSettings,
  type FieldRepeatDefinition,
  type FieldSchemaDefinition,
  type FieldSchemaOverrides,
  type FieldSettingPath,
  type FieldSource,
  type FieldSuggestionSettings,
  type FieldValue,
  type FieldVisibilityRule,
} from './types.ts';
import { flattenFields, isFieldContractCompatible } from './schema.ts';
import { validMonthDefault } from './month.ts';
import { fieldSourceLimits } from './sources.ts';

const limits = Object.freeze({
  bytes: 1_000_000,
  groups: 100,
  fields: 500,
  depth: 4,
  conditions: 20,
  rules: 20,
  impacts: 20,
  entries: fieldSourceLimits.staticResults,
  filters: 20,
  mappings: 50,
  visibility: 50,
});

export const fieldSchemaLimits = limits;

const keyPattern = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const revisionPattern = /^[A-Za-z0-9_-]{43}$/u;

export class InvalidFieldSchemaError extends Error {}

/** Intrinsic field validation; owning schemas validate cross-field references. */
export function validateRuntimeFieldDefinition(value: unknown): FieldDefinition {
  assertPayloadSize(value);
  return validateField(value, new Set());
}

export function validateFieldSchemaDefinition(
  value: unknown,
  expected?: { contextKey?: string; schemaKey?: string },
): FieldSchemaDefinition {
  assertPayloadSize(value);
  const schema = object(value, 'schema');
  exactKeys(schema, ['context_key', 'schema_key', 'revision', 'groups'], 'schema');
  const contextKey = key(schema.context_key, 'context_key');
  const schemaKey = key(schema.schema_key, 'schema_key');
  if (expected?.contextKey !== undefined && contextKey !== expected.contextKey) fail('context_key');
  if (expected?.schemaKey !== undefined && schemaKey !== expected.schemaKey) fail('schema_key');
  const revision = string(schema.revision, 'revision', 43);
  if (!revisionPattern.test(revision)) fail('revision');
  const groupKeys = new Set<string>();
  const fieldKeys = new Set<string>();
  const counters = { groups: 0, fields: 0 };
  const groups = array(schema.groups, 'groups', limits.groups).map((group) =>
    validateGroup(group, 1, groupKeys, fieldKeys, counters));
  validateReferences(groups, fieldKeys);
  return { context_key: contextKey, schema_key: schemaKey, revision, groups };
}

export function validateFieldSchemaOverrides(
  value: unknown,
  allowedFieldIdentities?: ReadonlySet<string>,
  allowedReferenceKeys: ReadonlySet<string> | undefined = allowedFieldIdentities,
): FieldSchemaOverrides {
  assertPayloadSize(value);
  const root = object(value, 'overrides');
  exactKeys(root, ['fields'], 'overrides');
  const fields = object(root.fields, 'overrides.fields');
  if (Object.keys(fields).length > limits.fields) fail('overrides.fields');
  const result: Record<string, FieldDefinitionOverride> = {};
  for (const [fieldIdentity, override] of Object.entries(fields)) {
    if (allowedFieldIdentities) {
      if (!allowedFieldIdentities.has(fieldIdentity)) fail('overrides.fields key');
    } else {
      key(fieldIdentity, 'overrides.fields key');
    }
    result[fieldIdentity] = validateOverride(override);
  }
  if (allowedReferenceKeys) validateOverrideReferences(result, allowedReferenceKeys);
  return { fields: result };
}

function validateGroup(
  value: unknown,
  depth: number,
  groupKeys: Set<string>,
  fieldKeys: Set<string>,
  counters: { groups: number; fields: number },
): FieldGroupDefinition {
  if (depth > limits.depth || ++counters.groups > limits.groups) fail('groups');
  const group = object(value, 'group');
  exactKeys(group, ['id', 'key', 'label', 'description', 'sort_order', 'step', 'repeat', 'groups', 'fields'], 'group');
  const groupKey = uniqueKey(group.key, groupKeys, 'group.key');
  const nestedGroups = array(group.groups, 'group.groups', limits.groups).map((nested) =>
    validateGroup(nested, depth + 1, groupKeys, fieldKeys, counters));
  const fields = array(group.fields, 'group.fields', limits.fields).map((field) => {
    if (++counters.fields > limits.fields) fail('fields');
    return validateField(field, fieldKeys);
  });
  const result: FieldGroupDefinition = {
    ...(group.id === undefined ? {} : { id: identifier(group.id, 'group.id') }),
    key: groupKey,
    label: string(group.label, 'group.label', 160, 1),
    description: string(group.description, 'group.description', 4_000),
    sort_order: integer(group.sort_order, 'group.sort_order', 0, 100_000),
    groups: nestedGroups,
    fields,
  };
  if (group.step !== undefined) {
    const step = object(group.step, 'group.step');
    exactKeys(step, ['key', 'label', 'sort_order'], 'group.step');
    result.step = {
      key: key(step.key, 'group.step.key'),
      label: string(step.label, 'group.step.label', 160, 1),
      sort_order: integer(step.sort_order, 'group.step.sort_order', 0, 100_000),
    };
  }
  if (group.repeat !== undefined) {
    if (depth === 1 || group.step !== undefined) fail('group.repeat');
    result.repeat = validateRepeat(group.repeat, 'group.repeat');
  }
  return result;
}

function validateField(value: unknown, fieldKeys: Set<string>): FieldDefinition {
  const field = object(value, 'field');
  exactKeys(field, ['id', 'key', 'field_type', 'value_kind', 'sort_order', 'general', 'input', 'options', 'default', 'suggestions', 'conditions', 'conditions_enabled', 'visibility', 'repeat'], 'field');
  const fieldType = oneOf(field.field_type, fieldTypes, 'field.field_type');
  const valueKind = oneOf(field.value_kind, fieldValueKinds, 'field.value_kind');
  const general = validateGeneral(field.general, false) as FieldGeneralSettings;
  const result: FieldDefinition = {
    ...(field.id === undefined ? {} : { id: identifier(field.id, 'field.id') }),
    key: uniqueKey(field.key, fieldKeys, 'field.key'),
    field_type: fieldType,
    value_kind: valueKind,
    sort_order: integer(field.sort_order, 'field.sort_order', 0, 100_000),
    general,
    input: validateInput(field.input, false) as FieldInputSettings,
    conditions: validateConditions(field.conditions),
    visibility: validateVisibility(field.visibility),
  };
  if (!isFieldContractCompatible(fieldType, valueKind, general.render_type)) fail('field contract');
  if (field.options !== undefined) result.options = validateSource(field.options);
  if (field.default !== undefined) result.default = validateDefault(field.default);
  if (!validMonthDefault(result)) fail('default.value');
  if (field.suggestions !== undefined) result.suggestions = validateSuggestions(field.suggestions);
  if (field.conditions_enabled !== undefined) result.conditions_enabled = boolean(field.conditions_enabled, 'field.conditions_enabled');
  if (field.repeat !== undefined) result.repeat = validateRepeat(field.repeat, 'field.repeat');
  if (result.options !== undefined && !['select', 'radio', 'checkbox'].includes(fieldType)) {
    fail('field.options');
  }
  if (result.input.password !== (fieldType === 'password')) fail('input.password');
  return result;
}

function validateRepeat(value: unknown, name: string): FieldRepeatDefinition {
  const repeat = object(value, name);
  exactKeys(repeat, ['minimum_items', 'initial_items', 'maximum_items'], name);
  const minimumItems = integer(repeat.minimum_items, `${name}.minimum_items`, 0, 100);
  const initialItems = integer(repeat.initial_items, `${name}.initial_items`, 0, 100);
  const maximumItems = integer(repeat.maximum_items, `${name}.maximum_items`, 0, 100);
  if (minimumItems > initialItems || initialItems > maximumItems) fail(name);
  return {
    minimum_items: minimumItems,
    initial_items: initialItems,
    maximum_items: maximumItems,
  };
}

function validateOverride(value: unknown): FieldDefinitionOverride {
  const override = object(value, 'field override');
  exactKeys(override, ['general', 'input', 'options', 'default', 'suggestions', 'conditions', 'conditions_enabled', 'visibility'], 'field override');
  const result: FieldDefinitionOverride = {};
  if (override.general !== undefined) result.general = validateGeneral(override.general, true);
  if (override.input !== undefined) result.input = validateInput(override.input, true);
  if (override.options !== undefined) result.options = override.options === null ? null : validateSource(override.options);
  if (override.default !== undefined) result.default = override.default === null ? null : validateDefault(override.default);
  if (override.suggestions !== undefined) result.suggestions = override.suggestions === null ? null : validateSuggestions(override.suggestions);
  if (override.conditions !== undefined) result.conditions = validateConditions(override.conditions);
  if (override.conditions_enabled !== undefined) result.conditions_enabled = boolean(override.conditions_enabled, 'field override.conditions_enabled');
  if (override.visibility !== undefined) result.visibility = validateVisibility(override.visibility);
  if (Object.keys(result).length === 0) fail('field override');
  return result;
}

function validateGeneral(value: unknown, partial: boolean): Partial<FieldGeneralSettings> {
  const input = object(value, 'general');
  const keys = ['label', 'render_type', 'description', 'placeholder', 'description_placement', 'size', 'label_visibility', 'width', 'break_before'] as const;
  exactKeys(input, keys, 'general');
  const result: Partial<FieldGeneralSettings> = {};
  set(input, result, 'label', (item) => string(item, 'general.label', 160, 1));
  set(input, result, 'render_type', (item) => oneOf(item, fieldRenderTypes, 'general.render_type'));
  set(input, result, 'description', (item) => string(item, 'general.description', 4_000));
  set(input, result, 'placeholder', (item) => string(item, 'general.placeholder', 500));
  set(input, result, 'description_placement', (item) => oneOf(item, ['before', 'after'] as const, 'general.description_placement'));
  set(input, result, 'size', (item) => oneOf(item, ['small', 'medium', 'large'] as const, 'general.size'));
  set(input, result, 'label_visibility', (item) => oneOf(item, ['visible', 'hidden'] as const, 'general.label_visibility'));
  set(input, result, 'width', (item) => oneOf(item, [3, 4, 6, 8, 9, 12] as const, 'general.width'));
  set(input, result, 'break_before', (item) => boolean(item, 'general.break_before'));
  if (!partial && Object.keys(result).length !== keys.length) fail('general');
  return result;
}

function validateInput(value: unknown, partial: false): FieldInputSettings;
function validateInput(value: unknown, partial: true): FieldDefinitionOverride['input'];
function validateInput(value: unknown, partial: boolean): FieldInputSettings | NonNullable<FieldDefinitionOverride['input']> {
  const input = object(value, 'input');
  const keys = ['required', 'mask', 'read_only', 'password', 'edit_lock', 'edit_lock_seconds', 'redact', 'moderation', 'remove_field'] as const;
  exactKeys(input, keys, 'input');
  const result: Record<string, unknown> = {};
  set(input, result, 'required', (item) => boolean(item, 'input.required'));
  set(input, result, 'mask', (item) => string(item, 'input.mask', 500));
  set(input, result, 'read_only', (item) => boolean(item, 'input.read_only'));
  set(input, result, 'password', (item) => boolean(item, 'input.password'));
  set(input, result, 'edit_lock', (item) => oneOf(item, ['none', 'after_first_save', 'timed'] as const, 'input.edit_lock'));
  if (input.edit_lock_seconds !== undefined) {
    result.edit_lock_seconds = partial && input.edit_lock_seconds === null
      ? null
      : integer(input.edit_lock_seconds, 'input.edit_lock_seconds', 1, 31_536_000);
  }
  set(input, result, 'redact', (item) => boolean(item, 'input.redact'));
  set(input, result, 'moderation', (item) => boolean(item, 'input.moderation'));
  set(input, result, 'remove_field', (item) => boolean(item, 'input.remove_field'));
  const requiredCount = keys.length - (input.edit_lock_seconds === undefined ? 1 : 0);
  if (!partial && Object.keys(result).length !== requiredCount) fail('input');
  if (!partial && result.edit_lock === 'timed' && result.edit_lock_seconds === undefined) fail('input.edit_lock_seconds');
  if (!partial && result.edit_lock !== 'timed' && result.edit_lock_seconds !== undefined) fail('input.edit_lock_seconds');
  if (result.edit_lock === 'timed' && result.edit_lock_seconds === null) fail('input.edit_lock_seconds');
  return result as FieldInputSettings | NonNullable<FieldDefinitionOverride['input']>;
}

function validateSource(value: unknown, allowValue = false): FieldSource {
  const source = object(value, 'source');
  exactKeys(source, allowValue
    ? ['type', 'enabled', 'provider_key', 'entries', 'query', 'delegate_field_key', 'value']
    : ['type', 'enabled', 'provider_key', 'entries', 'query', 'delegate_field_key'], 'source');
  const type = oneOf(source.type, ['custom', 'entries', 'query', 'database', 'delegate'] as const, 'source.type');
  const result: FieldSource = { type };
  if (source.enabled !== undefined) result.enabled = boolean(source.enabled, 'source.enabled');
  if (source.provider_key !== undefined) result.provider_key = key(source.provider_key, 'source.provider_key');
  if (source.delegate_field_key !== undefined) result.delegate_field_key = key(source.delegate_field_key, 'source.delegate_field_key');
  if (source.entries !== undefined) {
    const values = new Set<string>();
    result.entries = array(source.entries, 'source.entries', limits.entries).map((item) => {
      const entry = object(item, 'source entry');
      exactKeys(entry, ['value', 'label'], 'source entry');
      const entryValue = string(entry.value, 'source entry value', 500, 1);
      if (entryValue !== entryValue.normalize('NFC').trim() || values.has(entryValue)) fail('source entry value');
      values.add(entryValue);
      return { value: entryValue, label: string(entry.label, 'source entry label', 500) };
    });
  }
  if (source.query !== undefined) {
    const query = object(source.query, 'source.query');
    exactKeys(query, ['resource', 'search_field', 'label_field', 'value_field', 'filters', 'order', 'limit'], 'source.query');
    const normalized: NonNullable<FieldSource['query']> = {
      resource: key(query.resource, 'source.query.resource'),
      label_field: key(query.label_field, 'source.query.label_field'),
      value_field: key(query.value_field, 'source.query.value_field'),
    };
    if (query.search_field !== undefined) normalized.search_field = key(query.search_field, 'source.query.search_field');
    if (query.limit !== undefined) normalized.limit = integer(query.limit, 'source.query.limit', 1, 200);
    if (query.filters !== undefined) normalized.filters = array(query.filters, 'source.query.filters', limits.filters).map(validateFilter);
    if (query.order !== undefined) {
      const order = object(query.order, 'source.query.order');
      exactKeys(order, ['field', 'direction'], 'source.query.order');
      normalized.order = { field: key(order.field, 'source.query.order.field'), direction: oneOf(order.direction, ['asc', 'desc'] as const, 'source.query.order.direction') };
    }
    result.query = normalized;
  }
  if ((type === 'custom' || type === 'entries') && result.entries === undefined && !allowValue) fail('source.entries');
  if (type === 'entries' && result.entries === undefined) fail('source.entries');
  if ((type === 'query' || type === 'database')
    && (result.query === undefined || result.provider_key === undefined)) fail('source.query');
  if (type === 'delegate' && result.delegate_field_key === undefined) fail('source.delegate_field_key');
  return result;
}

function validateDefault(value: unknown): FieldSource & { value?: FieldValue } {
  const source = validateSource(value, true);
  const raw = object(value, 'default');
  if (source.type === 'custom' && raw.value === undefined && source.entries === undefined) fail('default.value');
  return raw.value === undefined ? source : { ...source, value: fieldValue(raw.value, 'default.value') };
}

function validateSuggestions(value: unknown): FieldSuggestionSettings {
  const suggestion = object(value, 'suggestions');
  exactKeys(suggestion, ['enabled', 'mode', 'source', 'mappings'], 'suggestions');
  return {
    enabled: boolean(suggestion.enabled, 'suggestions.enabled'),
    mode: oneOf(suggestion.mode, ['suggest', 'auto_fill'] as const, 'suggestions.mode'),
    source: validateSource(suggestion.source),
    mappings: array(
      suggestion.mappings,
      'suggestions.mappings',
      limits.mappings,
      suggestion.enabled && suggestion.mode === 'auto_fill' ? 1 : 0,
    ).map((item) => {
      const mapping = object(item, 'suggestion mapping');
      exactKeys(mapping, ['source_field', 'target_field_key', 'enabled'], 'suggestion mapping');
      return {
        source_field: key(mapping.source_field, 'suggestion mapping source'), target_field_key: key(mapping.target_field_key, 'suggestion mapping target'),
        ...(mapping.enabled === undefined ? {} : { enabled: boolean(mapping.enabled, 'suggestion mapping enabled') }),
      };
    }),
  };
}

export function validateConditionGroup(
  value: unknown,
  allowedFieldKeys?: ReadonlySet<string>,
  allowEmpty = false,
): ConditionGroup {
  assertPayloadSize(value);
  const group = object(value, 'condition group');
  exactKeys(group, ['match', 'rules'], 'condition group');
  return {
    match: oneOf(group.match, ['all', 'any'] as const, 'condition group match'),
    rules: validateConditionRules(group.rules, allowedFieldKeys, allowEmpty),
  };
}

function validateConditionRules(
  value: unknown,
  allowedFieldKeys?: ReadonlySet<string>,
  allowEmpty = false,
): ConditionRule[] {
  return array(value, 'condition rules', limits.rules, allowEmpty ? 0 : 1).map((ruleValue) => {
    const rule = object(ruleValue, 'condition rule');
    exactKeys(rule, ['field_key', 'operator', 'value'], 'condition rule');
    const fieldKey = key(rule.field_key, 'condition rule field');
    if (allowedFieldKeys && !allowedFieldKeys.has(fieldKey)) fail('condition rule field');
    const operator = oneOf(rule.operator, conditionOperators, 'condition rule operator');
    return {
      field_key: fieldKey,
      operator,
      ...(rule.value === undefined ? {} : { value: fieldValue(rule.value, 'condition rule value') }),
    };
  });
}

function validateConditions(value: unknown): FieldCondition[] {
  const keys = new Set<string>();
  return array(value, 'conditions', limits.conditions).map((item) => {
    const condition = object(item, 'condition');
    exactKeys(condition, ['key', 'enabled', 'match', 'rules', 'impacts'], 'condition');
    return {
      key: uniqueKey(condition.key, keys, 'condition.key'),
      ...(condition.enabled === undefined ? {} : { enabled: boolean(condition.enabled, 'condition.enabled') }),
      match: oneOf(condition.match, ['all', 'any'] as const, 'condition.match'),
      rules: validateConditionRules(condition.rules),
      impacts: array(condition.impacts, 'condition.impacts', limits.impacts, 1).map((impactValue) => {
        const impact = object(impactValue, 'condition impact');
        exactKeys(impact, ['setting', 'value'], 'condition impact');
        const setting = oneOf(impact.setting, fieldSettingPaths, 'condition impact setting');
        return { setting, value: settingValue(setting, impact.value) } as FieldCondition['impacts'][number];
      }),
    } satisfies FieldCondition;
  });
}

function validateVisibility(value: unknown): FieldVisibilityRule[] {
  return array(value, 'visibility', limits.visibility).map((item) => {
    const rule = object(item, 'visibility rule');
    exactKeys(rule, ['audience', 'values', 'access'], 'visibility rule');
    return {
      audience: oneOf(rule.audience, ['role', 'member_type', 'user_membership'] as const, 'visibility audience'),
      values: array(rule.values, 'visibility values', 100).map((entry) => key(entry, 'visibility value')),
      access: oneOf(rule.access, ['editable', 'read_only', 'redacted', 'hidden'] as const, 'visibility access'),
    } satisfies FieldVisibilityRule;
  });
}

function validateFilter(value: unknown): NonNullable<NonNullable<FieldSource['query']>['filters']>[number] {
  const filter = object(value, 'query filter');
  exactKeys(filter, ['field', 'operator', 'value'], 'query filter');
  return { field: key(filter.field, 'query filter field'), operator: oneOf(filter.operator, conditionOperators, 'query filter operator'), value: fieldValue(filter.value, 'query filter value') };
}

function settingValue(setting: FieldSettingPath, value: unknown): FieldCondition['impacts'][number]['value'] {
  switch (setting) {
    case 'general.label': return string(value, setting, 160, 1);
    case 'general.render_type': return oneOf(value, fieldRenderTypes, setting);
    case 'general.description': return string(value, setting, 4_000);
    case 'general.placeholder': return string(value, setting, 500);
    case 'general.description_placement': return oneOf(value, ['before', 'after'] as const, setting);
    case 'general.size': return oneOf(value, ['small', 'medium', 'large'] as const, setting);
    case 'general.label_visibility': return oneOf(value, ['visible', 'hidden'] as const, setting);
    case 'general.width': return oneOf(value, [3, 4, 6, 8, 9, 12] as const, setting);
    case 'general.break_before':
    case 'input.required':
    case 'input.read_only':
    case 'input.password':
    case 'input.redact':
    case 'input.moderation':
    case 'input.remove_field':
    case 'display.visible': return boolean(value, setting);
    case 'input.mask': return string(value, setting, 500);
    case 'input.edit_lock': return oneOf(value, ['none', 'after_first_save', 'timed'] as const, setting);
    case 'input.edit_lock_seconds': return value === null ? null : integer(value, setting, 1, 31_536_000);
    case 'display.value': return fieldValue(value, setting);
  }
}

function validateReferences(
  groups: readonly FieldGroupDefinition[],
  fieldKeys: ReadonlySet<string>,
): void {
  const fields = flattenFields(groups);
  const dependencies = new Map<string, Set<string>>();
  for (const field of fields) {
    const targets = dependencies.get(field.key) ?? new Set<string>();
    for (const condition of field.conditions) {
      const changesValue = condition.impacts.some((impact) => impact.setting === 'display.value');
      for (const rule of condition.rules) {
        assertFieldReference(rule.field_key, fieldKeys);
        if (changesValue) targets.add(rule.field_key);
      }
    }
    addDelegateTarget(field.options, targets, fieldKeys);
    addDelegateTarget(field.default, targets, fieldKeys);
    if (field.suggestions) {
      addDelegateTarget(field.suggestions.source, targets, fieldKeys);
      for (const mapping of field.suggestions.mappings) {
        assertFieldReference(mapping.target_field_key, fieldKeys);
        if (field.suggestions.mode === 'auto_fill') {
          targets.add(mapping.target_field_key);
        }
      }
    }
    dependencies.set(field.key, targets);
  }
  assertAcyclic(dependencies);
}

function validateOverrideReferences(
  overrides: Readonly<Record<string, FieldDefinitionOverride>>,
  fieldKeys: ReadonlySet<string>,
): void {
  const dependencies = new Map<string, Set<string>>();
  for (const [fieldKey, override] of Object.entries(overrides)) {
    const targets = new Set<string>();
    for (const condition of override.conditions ?? []) {
      const changesValue = condition.impacts.some((impact) => impact.setting === 'display.value');
      for (const rule of condition.rules) {
        assertFieldReference(rule.field_key, fieldKeys);
        if (changesValue) targets.add(rule.field_key);
      }
    }
    addDelegateTarget(override.options, targets, fieldKeys);
    addDelegateTarget(override.default, targets, fieldKeys);
    if (override.suggestions) {
      addDelegateTarget(override.suggestions.source, targets, fieldKeys);
      for (const mapping of override.suggestions.mappings) {
        assertFieldReference(mapping.target_field_key, fieldKeys);
        if (override.suggestions.mode === 'auto_fill') {
          targets.add(mapping.target_field_key);
        }
      }
    }
    dependencies.set(fieldKey, targets);
  }
  assertAcyclic(dependencies);
}

function addDelegateTarget(
  source: FieldSource | null | undefined,
  targets: Set<string>,
  fieldKeys: ReadonlySet<string>,
): void {
  if (source?.type !== 'delegate' || source.delegate_field_key === undefined) return;
  assertFieldReference(source.delegate_field_key, fieldKeys);
  targets.add(source.delegate_field_key);
}

function assertFieldReference(fieldKey: string, fieldKeys: ReadonlySet<string>): void {
  if (!fieldKeys.has(fieldKey)) fail('field reference');
}

function assertAcyclic(dependencies: ReadonlyMap<string, ReadonlySet<string>>): void {
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (fieldKey: string): void => {
    if (visiting.has(fieldKey)) fail('field dependency');
    if (visited.has(fieldKey)) return;
    visiting.add(fieldKey);
    for (const dependency of dependencies.get(fieldKey) ?? []) visit(dependency);
    visiting.delete(fieldKey);
    visited.add(fieldKey);
  };
  for (const fieldKey of dependencies.keys()) visit(fieldKey);
}

function fieldValue(value: unknown, name: string, depth = 0): FieldValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value) && depth === 0 && value.length <= 100) return value.map((item) => scalarFieldValue(item, name));
  fail(name);
}

function scalarFieldValue(value: unknown, name: string): string | number | boolean | null {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  fail(name);
}

function object(value: unknown, name: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail(name);
  return value as Record<string, unknown>;
}

function array(value: unknown, name: string, maximum: number, minimum = 0): unknown[] {
  if (!Array.isArray(value) || value.length < minimum || value.length > maximum) fail(name);
  return value;
}

function exactKeys(value: Record<string, unknown>, allowed: readonly string[], name: string): void {
  if (Object.keys(value).some((key) => !allowed.includes(key))) fail(name);
}

function string(value: unknown, name: string, maximum: number, minimum = 0): string {
  if (typeof value !== 'string' || [...value].length < minimum || [...value].length > maximum) fail(name);
  return value;
}

function key(value: unknown, name: string): string {
  const result = string(value, name, 100, 1);
  if (!keyPattern.test(result)) fail(name);
  return result;
}

function uniqueKey(value: unknown, values: Set<string>, name: string): string {
  const result = key(value, name);
  if (values.has(result)) fail(name);
  values.add(result);
  return result;
}

function identifier(value: unknown, name: string): string {
  const result = string(value, name, 20, 1);
  if (!/^[1-9][0-9]*$/u.test(result)) fail(name);
  return result;
}

function integer(value: unknown, name: string, minimum: number, maximum: number): number {
  if (!Number.isSafeInteger(value) || (value as number) < minimum || (value as number) > maximum) fail(name);
  return value as number;
}

function boolean(value: unknown, name: string): boolean {
  if (typeof value !== 'boolean') fail(name);
  return value;
}

function oneOf<const T extends readonly (string | number)[]>(value: unknown, values: T, name: string): T[number] {
  if (!values.includes(value as never)) fail(name);
  return value as T[number];
}

function set<T extends object, K extends keyof T>(source: Record<string, unknown>, target: T, keyName: K, read: (value: unknown) => T[K]): void {
  const name = String(keyName);
  if (source[name] !== undefined) target[keyName] = read(source[name]);
}

function assertPayloadSize(value: unknown): void {
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    fail('payload');
  }
  if (typeof serialized !== 'string' || new TextEncoder().encode(serialized).byteLength > limits.bytes) fail('payload');
}

function fail(name: string): never {
  throw new InvalidFieldSchemaError(`${name} is invalid.`);
}
