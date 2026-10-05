import type {
  FieldDefinition,
  FieldGroupDefinition,
  FieldSchemaDefinition,
  FieldType,
  FieldValueKind,
} from './types.ts';
import {
  createFieldDefinition,
  createFieldGroupDefinition,
  defaultRenderTypeForFieldType,
  defaultValueKindForFieldType,
  flattenFields,
  flattenFieldGroups,
} from './schema.ts';
import { fieldSchemaLimits } from './validation.ts';

export type FieldSelection =
  | { kind: 'group'; key: string }
  | { kind: 'field'; key: string };

export type FieldPreset =
  | 'default'
  | 'name'
  | 'address'
  | 'decimal'
  | 'currency'
  | 'percentage'
  | 'calculated'
  | 'rating'
  | 'opinion_scale'
  | 'consent'
  | 'time'
  | 'month'
  | 'searchable_multiselect'
  | 'image'
  | 'signature';

export function createField(
  key: string,
  label = 'Untitled field',
  fieldType: FieldType = 'text',
): FieldDefinition {
  return createFieldDefinition({
    key,
    label,
    field_type: fieldType,
  });
}

export function createGroup(key: string, label = 'Untitled section'): FieldGroupDefinition {
  return createFieldGroupDefinition({ key, label });
}

export function addGroup(schema: FieldSchemaDefinition): FieldSchemaDefinition {
  const key = nextKey('section', new Set(flattenGroups(schema.groups).map((group) => group.key)));
  return { ...schema, groups: reindex([...schema.groups, createGroup(key)]) };
}

export function addPage(
  schema: FieldSchemaDefinition,
): { schema: FieldSchemaDefinition; groupKey: string } {
  const groupKeys = new Set(flattenGroups(schema.groups).map((group) => group.key));
  const groupKey = nextKey('page', groupKeys);
  const existingPages = schema.groups.map((group, index) => ({
    ...group,
    step: group.step ?? { key: `${group.key}_step`, label: group.label, sort_order: index },
  }));
  const pageNumber = existingPages.length + 1;
  const label = `Page ${pageNumber}`;
  const group = {
    ...createGroup(groupKey, label),
    step: { key: `${groupKey}_step`, label, sort_order: schema.groups.length },
  };
  return { groupKey, schema: { ...schema, groups: reindexRootGroups([...existingPages, group]) } };
}

export function addChildGroup(
  schema: FieldSchemaDefinition,
  parentKey: string,
): { schema: FieldSchemaDefinition; groupKey: string } {
  const keys = new Set(flattenGroups(schema.groups).map((group) => group.key));
  const groupKey = nextKey('group', keys);
  return {
    groupKey,
    schema: updateGroup(schema, parentKey, (group) => ({
      ...group,
      groups: reindex([...group.groups, createGroup(groupKey, 'Untitled group')]),
    })),
  };
}

export function addContainer(
  schema: FieldSchemaDefinition,
  parentKey: string,
): { schema: FieldSchemaDefinition; groupKey: string } {
  const result = addChildGroup(schema, parentKey);
  return {
    ...result,
    schema: updateGroup(result.schema, result.groupKey, (group) => ({
      ...group,
      label: 'Container',
    })),
  };
}

export function addField(
  schema: FieldSchemaDefinition,
  groupKey: string,
  fieldType: FieldType = 'text',
  label = fieldLabel(fieldType),
): { schema: FieldSchemaDefinition; fieldKey: string } {
  const keys = new Set(flattenFields(schema.groups).map((field) => field.key));
  const fieldKey = nextKey('field', keys);
  return {
    fieldKey,
    schema: {
      ...schema,
      groups: mapGroups(schema.groups, (group) => group.key === groupKey
        ? { ...group, fields: reindex([...group.fields, createField(fieldKey, label, fieldType)]) }
        : group),
    },
  };
}

export function addFieldPreset(
  schema: FieldSchemaDefinition,
  groupKey: string,
  fieldType: FieldType,
  label: string,
  preset: FieldPreset = 'default',
): { schema: FieldSchemaDefinition; fieldKey: string } {
  const result = addField(schema, groupKey, fieldType, label);
  return {
    ...result,
    schema: updateField(result.schema, result.fieldKey, (field) => fieldForPreset(field, preset)),
  };
}

export function updateGroup(
  schema: FieldSchemaDefinition,
  groupKey: string,
  update: (group: FieldGroupDefinition) => FieldGroupDefinition,
): FieldSchemaDefinition {
  return { ...schema, groups: mapGroups(schema.groups, (group) => group.key === groupKey ? update(group) : group) };
}

export function updateField(
  schema: FieldSchemaDefinition,
  fieldKey: string,
  update: (field: FieldDefinition) => FieldDefinition,
): FieldSchemaDefinition {
  return {
    ...schema,
    groups: mapGroups(schema.groups, (group) => ({
      ...group,
      fields: group.fields.map((field) => field.key === fieldKey ? update(field) : field),
    })),
  };
}

export function duplicateField(
  schema: FieldSchemaDefinition,
  fieldKey: string,
): { schema: FieldSchemaDefinition; fieldKey: string } {
  const keys = new Set(flattenFields(schema.groups).map((field) => field.key));
  const nextFieldKey = nextKey('field', keys);
  return {
    fieldKey: nextFieldKey,
    schema: {
      ...schema,
      groups: mapGroups(schema.groups, (group) => {
        const index = group.fields.findIndex((field) => field.key === fieldKey);
        if (index < 0) return group;
        const fields = [...group.fields];
        const copy = structuredClone(group.fields[index]!);
        delete copy.id;
        copy.conditions = copy.conditions.map((condition) => ({ ...condition, rules: condition.rules.map((rule) => rule.field_key === fieldKey ? { ...rule, field_key: nextFieldKey } : rule) }));
        fields.splice(index + 1, 0, { ...copy, key: nextFieldKey });
        return { ...group, fields: reindex(fields) };
      }),
    },
  };
}

export function removeSelection(
  schema: FieldSchemaDefinition,
  selection: FieldSelection,
): FieldSchemaDefinition {
  if (selection.kind === 'field') {
    return cleanRemovedReferences({
      ...schema,
      groups: mapGroups(schema.groups, (group) => ({
        ...group,
        fields: reindex(group.fields.filter((field) => field.key !== selection.key)),
      })),
    });
  }
  if (schema.groups.length === 1 && schema.groups[0]?.key === selection.key) return schema;
  return cleanRemovedReferences({ ...schema, groups: reindexRootGroups(removeGroup(schema.groups, selection.key)) });
}

function cleanRemovedReferences(schema: FieldSchemaDefinition): FieldSchemaDefinition {
  const keys = new Set(flattenFields(schema.groups).map((field) => field.key));
  return { ...schema, groups: mapGroups(schema.groups, (group) => ({ ...group, fields: group.fields.map((field) => {
    const next = { ...field, conditions: field.conditions.filter((condition) => condition.rules.every((rule) => keys.has(rule.field_key))) };
    if (next.options?.type === 'delegate' && !keys.has(next.options.delegate_field_key!)) next.options = { type: 'entries', entries: [] };
    if (next.default?.type === 'delegate' && !keys.has(next.default.delegate_field_key!)) delete next.default;
    if (next.suggestions) {
      const mappings = next.suggestions.mappings.filter((mapping) => keys.has(mapping.target_field_key));
      if (next.suggestions.source.type === 'delegate' && !keys.has(next.suggestions.source.delegate_field_key!)) delete next.suggestions;
      else next.suggestions = { ...next.suggestions, mappings, enabled: next.suggestions.enabled && (next.suggestions.mode !== 'auto_fill' || mappings.length > 0) };
    }
    return next;
  }) })) };
}

export function moveSelection(
  schema: FieldSchemaDefinition,
  selection: FieldSelection,
  direction: -1 | 1,
): FieldSchemaDefinition {
  if (selection.kind === 'group') {
    return { ...schema, groups: reindexRootGroups(moveItem(schema.groups, selection.key, direction)) };
  }
  return {
    ...schema,
    groups: mapGroups(schema.groups, (group) => ({
      ...group,
      fields: moveItem(group.fields, selection.key, direction),
    })),
  };
}

/** targetIndex is an insertion boundary in the destination's original raw field list. */
export function moveFieldToGroup(
  schema: FieldSchemaDefinition,
  fieldKey: string,
  targetGroupKey: string,
  targetIndex: number,
): FieldSchemaDefinition {
  if (!Number.isSafeInteger(targetIndex)) return schema;
  const field = findField(schema, fieldKey);
  const target = findGroup(schema, targetGroupKey);
  if (!field || !target) return schema;
  const sourceIndex = target.fields.findIndex((candidate) => candidate.key === fieldKey);
  const boundary = Math.max(0, Math.min(targetIndex, target.fields.length));
  const insertionIndex = boundary - (sourceIndex >= 0 && sourceIndex < boundary ? 1 : 0);
  if (sourceIndex === insertionIndex) return schema;
  const withoutField = mapGroups(schema.groups, (group) => ({
    ...group,
    fields: group.fields.filter((candidate) => candidate.key !== fieldKey),
  }));
  return {
    ...schema,
    groups: mapGroups(withoutField, (group) => {
      if (group.key !== targetGroupKey) return { ...group, fields: reindex(group.fields) };
      const fields = [...group.fields];
      fields.splice(insertionIndex, 0, field);
      return { ...group, fields: reindex(fields) };
    }),
  };
}

/** Moves a group before an original raw sibling boundary; null parent means the page root. */
export function moveGroupToParent(
  schema: FieldSchemaDefinition,
  groupKey: string,
  targetParentKey: string | null,
  targetIndex: number,
): FieldSchemaDefinition {
  if (!Number.isSafeInteger(targetIndex)) return schema;
  const source = findGroup(schema, groupKey);
  if (!source || groupKey === targetParentKey) return schema;
  if (targetParentKey && flattenGroups(source.groups).some((group) => group.key === targetParentKey)) return schema;
  const target = targetParentKey ? findGroup(schema, targetParentKey) : undefined;
  if (targetParentKey && !target) return schema;
  // Core prohibits root repeaters and bounds nesting for every schema consumer.
  if ((!targetParentKey || source.step) && source.repeat) return schema;
  const depthOf = (groups: readonly FieldGroupDefinition[], key: string, depth = 1): number => {
    for (const group of groups) {
      if (group.key === key) return depth;
      const found = depthOf(group.groups, key, depth + 1);
      if (found) return found;
    }
    return 0;
  };
  const subtreeDepth = (group: FieldGroupDefinition): number => 1 + Math.max(0, ...group.groups.map(subtreeDepth));
  const parentDepth = targetParentKey ? depthOf(schema.groups, targetParentKey) : 0;
  if (parentDepth + subtreeDepth(source) > fieldSchemaLimits.depth) return schema;
  const siblings = target?.groups ?? schema.groups;
  const sourceIndex = siblings.findIndex((group) => group.key === groupKey);
  const boundary = Math.max(0, Math.min(targetIndex, siblings.length));
  const insertionIndex = boundary - (sourceIndex >= 0 && sourceIndex < boundary ? 1 : 0);
  if (sourceIndex === insertionIndex) return schema;
  const removeNested = (groups: readonly FieldGroupDefinition[]): FieldGroupDefinition[] => groups
    .filter((group) => group.key !== groupKey)
    .map((group, index) => ({ ...group, sort_order: index, groups: removeNested(group.groups) }));
  const cleanedRoots = removeNested(schema.groups);
  const insert = (groups: readonly FieldGroupDefinition[], item: FieldGroupDefinition, index: number): FieldGroupDefinition[] => {
    const next = [...groups];
    next.splice(Math.max(0, Math.min(index, next.length)), 0, item);
    return reindex(next);
  };
  if (!targetParentKey) return { ...schema, groups: reindexRootGroups(insert(cleanedRoots, source, insertionIndex)) };
  const next = mapGroups(cleanedRoots, (group) => group.key === targetParentKey
    ? { ...group, groups: insert(group.groups, source, insertionIndex) }
    : group);
  return { ...schema, groups: reindexRootGroups(next) };
}

export function groupParentKey(schema: FieldSchemaDefinition, groupKey: string): string | null | undefined {
  if (schema.groups.some((group) => group.key === groupKey)) return null;
  return flattenGroups(schema.groups).find((group) => group.groups.some((child) => child.key === groupKey))?.key;
}

export const fieldWidths: FieldDefinition['general']['width'][] = [3, 4, 6, 8, 9, 12];

export function fieldWidthAfterDrag(start: FieldDefinition['general']['width'], delta: number, gridWidth: number): FieldDefinition['general']['width'] {
  if (!Number.isFinite(delta) || !Number.isFinite(gridWidth) || gridWidth <= 0) return start;
  const target = start + delta * 12 / gridWidth;
  return fieldWidths.reduce((nearest, width) => Math.abs(width - target) < Math.abs(nearest - target) ? width : nearest, start);
}

export function resizeField(
  schema: FieldSchemaDefinition,
  fieldKey: string,
  direction: -1 | 1,
): FieldSchemaDefinition {
  const widths = fieldWidths;
  return updateField(schema, fieldKey, (field) => {
    const index = widths.indexOf(field.general.width);
    const width = widths[Math.max(0, Math.min(widths.length - 1, index + direction))] ?? field.general.width;
    return { ...field, general: { ...field.general, width } };
  });
}

export function applyColumnLayout(
  schema: FieldSchemaDefinition,
  groupKey: string,
  columns: 1 | 2 | 3,
): FieldSchemaDefinition {
  const width: FieldDefinition['general']['width'] = columns === 1 ? 12 : columns === 2 ? 6 : 4;
  return updateGroup(schema, groupKey, (group) => ({
    ...group,
    fields: group.fields.map((field) => ({
      ...field,
      general: { ...field.general, width, break_before: false },
    })),
  }));
}

export function findGroup(schema: FieldSchemaDefinition, key: string): FieldGroupDefinition | undefined {
  return flattenGroups(schema.groups).find((group) => group.key === key);
}

export function findField(schema: FieldSchemaDefinition, key: string): FieldDefinition | undefined {
  return flattenFields(schema.groups).find((field) => field.key === key);
}

export const flattenGroups = flattenFieldGroups;

export function storageKindForFieldType(fieldType: FieldType): FieldValueKind {
  return defaultValueKindForFieldType(fieldType);
}

export function renderTypeForFieldType(fieldType: FieldType): FieldDefinition['general']['render_type'] {
  return defaultRenderTypeForFieldType(fieldType);
}

export function fieldWithType(field: FieldDefinition, fieldType: FieldType): FieldDefinition {
  const { options, ...fieldWithoutOptions } = field;
  const acceptsOptions = ['select', 'radio', 'checkbox'].includes(fieldType);
  return {
    ...fieldWithoutOptions,
    field_type: fieldType,
    value_kind: defaultValueKindForFieldType(fieldType),
    general: { ...field.general, render_type: defaultRenderTypeForFieldType(fieldType) },
    input: { ...field.input, password: fieldType === 'password' },
    ...(acceptsOptions ? { options: options ?? { type: 'entries', entries: [] } } : {}),
  };
}

function fieldForPreset(field: FieldDefinition, preset: FieldPreset): FieldDefinition {
  switch (preset) {
    case 'name':
      return { ...field, general: { ...field.general, placeholder: 'Full name' } };
    case 'address':
      return { ...field, general: { ...field.general, placeholder: 'Street, city, region, postal code' } };
    case 'decimal':
      return { ...field, value_kind: 'decimal', general: { ...field.general, placeholder: '0.00' } };
    case 'currency':
      return { ...field, value_kind: 'decimal', general: { ...field.general, placeholder: '0.00' }, input: { ...field.input, mask: 'currency' } };
    case 'percentage':
      return { ...field, value_kind: 'decimal', general: { ...field.general, placeholder: '0–100' }, input: { ...field.input, mask: 'percentage' } };
    case 'calculated':
      return { ...field, value_kind: 'decimal', general: { ...field.general, placeholder: 'Calculated value' }, input: { ...field.input, read_only: true } };
    case 'rating':
      return { ...field, options: optionSource(['1', '2', '3', '4', '5']) };
    case 'opinion_scale':
      return { ...field, options: optionSource(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']) };
    case 'consent':
      return { ...field, input: { ...field.input, required: true } };
    case 'time':
      return { ...field, general: { ...field.general, placeholder: 'HH:MM' }, input: { ...field.input, mask: 'time' } };
    case 'month':
      return { ...fieldWithType(field, 'month'), general: { ...field.general, render_type: 'month_picker', placeholder: 'YYYY-MM' } };
    case 'searchable_multiselect': {
      const checkbox = fieldWithType(field, 'checkbox');
      return { ...checkbox, general: { ...checkbox.general, render_type: 'searchable_multiselect' } };
    }
    case 'image':
      return { ...field, general: { ...field.general, description: 'Accept an image from the respondent.' } };
    case 'signature':
      return { ...field, general: { ...field.general, description: 'Collect a signature image.' } };
    case 'default':
      return field;
  }
}

function optionSource(values: readonly string[]): NonNullable<FieldDefinition['options']> {
  return { type: 'entries', entries: values.map((value) => ({ value, label: value })) };
}

export function insertionGroupKey(
  schema: FieldSchemaDefinition,
  selection?: FieldSelection,
  activePageKey?: string,
): string | undefined {
  const page = schema.groups.find((group) => group.key === activePageKey);
  if (page) return insertionGroupKey({ ...schema, groups: [page] }, selection);
  if (selection?.kind === 'group' && findGroup(schema, selection.key)) return selection.key;
  if (selection?.kind === 'field') {
    const owner = flattenGroups(schema.groups).find((group) =>
      group.fields.some((field) => field.key === selection.key));
    if (owner) return owner.key;
  }
  return flattenGroups(schema.groups)[0]?.key;
}

function fieldLabel(fieldType: FieldType): string {
  const labels: Record<FieldType, string> = {
    text: 'Single line text',
    textarea: 'Paragraph text',
    email: 'Email',
    phone: 'Phone',
    url: 'Website',
    password: 'Password',
    number: 'Number',
    date: 'Date',
    month: 'Month',
    datetime: 'Date and time',
    select: 'Dropdown',
    radio: 'Multiple choice',
    checkbox: 'Checkboxes',
    toggle: 'Toggle',
    file: 'File upload',
    hidden: 'Hidden value',
  };
  return labels[fieldType];
}

function mapGroups(
  groups: readonly FieldGroupDefinition[],
  update: (group: FieldGroupDefinition) => FieldGroupDefinition,
): FieldGroupDefinition[] {
  return groups.map((group) => {
    const nested = { ...group, groups: mapGroups(group.groups, update) };
    return update(nested);
  });
}

function removeGroup(groups: readonly FieldGroupDefinition[], key: string): FieldGroupDefinition[] {
  return reindex(groups
    .filter((group) => group.key !== key)
    .map((group) => ({ ...group, groups: removeGroup(group.groups, key) })));
}

function moveItem<T extends { key: string; sort_order: number }>(items: readonly T[], key: string, direction: -1 | 1): T[] {
  const index = items.findIndex((item) => item.key === key);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= items.length) return [...items];
  const next = [...items];
  const [item] = next.splice(index, 1);
  if (item) next.splice(target, 0, item);
  return reindex(next);
}

function reindex<T extends { sort_order: number }>(items: readonly T[]): T[] {
  return items.map((item, index) => ({ ...item, sort_order: index }));
}

function reindexRootGroups(groups: readonly FieldGroupDefinition[]): FieldGroupDefinition[] {
  return groups.map((group, index) => ({
    ...group,
    sort_order: index,
    ...(group.step ? { step: { ...group.step, sort_order: index } } : {}),
  }));
}

function nextKey(prefix: string, keys: ReadonlySet<string>): string {
  let index = 1;
  while (keys.has(`${prefix}_${index}`)) index += 1;
  return `${prefix}_${index}`;
}
