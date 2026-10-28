import { fieldConditionValueKinds, fieldSourceLimits, flattenFields, resolveEffectiveFieldState, validateFieldAutoFillValues, validateFieldSourceRecords,
  type ConditionOperator, type FieldAudienceContext, type FieldDefinition, type FieldGroupDefinition, type FieldSchemaDefinition, type FieldSource, type FieldSourcePurpose, type FieldSourceQueryResult, type FieldValue, type FieldValueMap } from '@platform/field';
import { encodeFieldValueKey, valuesForOccurrence } from './form-occurrences.ts';

export function dynamicFieldSource(source?: FieldSource): boolean {
  return Boolean(source && source.enabled !== false && ['query', 'database', 'delegate'].includes(source.type));
}

export function parseFieldSourceFilterValue(operator: ConditionOperator, value: string): string | string[] {
  return operator === 'in' || operator === 'not_in' ? value.split(',').map(item => item.trim()).filter(Boolean) : value;
}

export function hasRuntimeFieldSources(schema: FieldSchemaDefinition): boolean {
  return flattenFields(schema.groups).some((field) => dynamicFieldSource(field.options) || dynamicFieldSource(field.default)
    || Boolean(field.suggestions?.enabled && field.suggestions.source.enabled !== false));
}

export function checkedFieldSourceResult(value: FieldSourceQueryResult, revision: string, field: FieldDefinition, purpose: FieldSourcePurpose): FieldSourceQueryResult {
  const source = purpose === 'suggestions' ? field.suggestions?.source : field[purpose];
  const limit = source && ['query', 'database'].includes(source.type)
    ? Math.min(source.query?.limit ?? 50, fieldSourceLimits.results) : fieldSourceLimits.staticResults;
  if (!value || value.revision !== revision || !Array.isArray(value.choices) || value.choices.length > limit
    || new Set(value.choices.map((choice) => choice?.value)).size !== value.choices.length
    || value.choices.some((choice) => !choice || typeof choice.value !== 'string' || !choice.value || choice.value.length > 4_000 || typeof choice.label !== 'string' || choice.label.length > 500)
    || new TextEncoder().encode(JSON.stringify(value)).byteLength > fieldSourceLimits.bytes) throw new Error('Invalid field source reply.');
  validateFieldSourceRecords(value.records, limit);
  const allowed = new Set([field.key, ...(purpose === 'suggestions' && field.suggestions?.mode === 'auto_fill'
    ? field.suggestions.mappings.filter((mapping) => mapping.enabled !== false).map((mapping) => mapping.target_field_key) : [])]);
  validateFieldAutoFillValues(value.values, allowed);
  return value;
}

export function sourceChoices(choices: readonly { value: string; label: string }[], current: FieldValue | undefined) {
  const selected = (Array.isArray(current) ? current : [current]).filter((value): value is string => typeof value === 'string' && value !== '');
  return [...choices, ...selected.filter((value) => !choices.some((choice) => choice.value === value)).map((value) => ({ value, label: value }))];
}

/** Apply approved projections atomically and retain an explicit edit made during a lookup. */
export function applyFieldSourceValues(schema: FieldSchemaDefinition, field: FieldDefinition, occurrencePath: readonly string[], values: FieldValueMap,
  result: FieldSourceQueryResult, purpose: FieldSourcePurpose, audience: FieldAudienceContext, readOnlyValues: readonly string[], confirmOverwrite: () => boolean): FieldValueMap | undefined {
  checkedFieldSourceResult(result, result.revision, field, purpose);
  const depths = repeatDepths(schema.groups);
  const fields = new Map(flattenFields(schema.groups).map((candidate) => [candidate.key, candidate]));
  const kinds = fieldConditionValueKinds([...fields.values()]);
  const next: Record<string, FieldValue | undefined> = { ...values };
  const initiatingKey = encodeFieldValueKey(field.key, occurrencePath);
  if (purpose === 'default' && values[initiatingKey] !== undefined) return undefined;
  if (Object.hasOwn(result.values, field.key)) next[initiatingKey] = result.values[field.key];
  let overwrite = false;
  for (const [key, value] of Object.entries(result.values)) {
    const target = fields.get(key); const depth = depths.get(key);
    if (!target || depth === undefined || depth > occurrencePath.length) return undefined;
    const path = occurrencePath.slice(0, depth); const valueKey = encodeFieldValueKey(key, path);
    const state = resolveEffectiveFieldState(target, valuesForOccurrence(next, path), audience, kinds);
    if (!state.visible || state.access !== 'editable' || state.field.input.read_only || readOnlyValues.includes(valueKey)) return undefined;
    const previous = values[valueKey];
    if (key !== field.key && previous !== undefined && previous !== null && previous !== '' && JSON.stringify(previous) !== JSON.stringify(value)) overwrite = true;
    next[valueKey] = value;
  }
  if (overwrite && !confirmOverwrite()) return undefined;
  return Object.keys(result.values).length ? next : undefined;
}

function repeatDepths(groups: readonly FieldGroupDefinition[], depth = 0, result = new Map<string, number>()) {
  for (const group of groups) {
    const current = depth + (group.repeat ? 1 : 0);
    for (const field of group.fields) result.set(field.key, current + (field.repeat ? 1 : 0));
    repeatDepths(group.groups, current, result);
  }
  return result;
}
