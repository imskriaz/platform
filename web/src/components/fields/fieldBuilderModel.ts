import type {
  FieldDefinition,
  FieldGroupDefinition,
  FieldSchemaDefinition,
  FieldType,
  FieldValueKind,
} from '@alumnicommons/field-engine';

export type FieldSelection =
  | { kind: 'group'; key: string }
  | { kind: 'field'; key: string };

export function createField(key: string, label = 'Untitled field'): FieldDefinition {
  return {
    key,
    field_type: 'text',
    value_kind: 'text',
    sort_order: 0,
    general: {
      label,
      render_type: 'text_input',
      description: '',
      placeholder: '',
      description_placement: 'after',
      size: 'medium',
      label_visibility: 'visible',
      width: 12,
      break_before: false,
    },
    input: {
      required: false,
      mask: '',
      read_only: false,
      password: false,
      edit_lock: 'none',
      redact: false,
      moderation: false,
      remove_field: false,
    },
    conditions: [],
    visibility: [],
  };
}

export function createGroup(key: string, label = 'Untitled section'): FieldGroupDefinition {
  return { key, label, description: '', sort_order: 0, groups: [], fields: [] };
}

export function addGroup(schema: FieldSchemaDefinition): FieldSchemaDefinition {
  const key = nextKey('section', new Set(flattenGroups(schema.groups).map((group) => group.key)));
  return { ...schema, groups: reindex([...schema.groups, createGroup(key)]) };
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

export function addField(
  schema: FieldSchemaDefinition,
  groupKey: string,
): { schema: FieldSchemaDefinition; fieldKey: string } {
  const keys = new Set(flattenFields(schema.groups).map((field) => field.key));
  const fieldKey = nextKey('field', keys);
  return {
    fieldKey,
    schema: {
      ...schema,
      groups: mapGroups(schema.groups, (group) => group.key === groupKey
        ? { ...group, fields: reindex([...group.fields, createField(fieldKey)]) }
        : group),
    },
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

export function removeSelection(
  schema: FieldSchemaDefinition,
  selection: FieldSelection,
): FieldSchemaDefinition {
  if (selection.kind === 'field') {
    return {
      ...schema,
      groups: mapGroups(schema.groups, (group) => ({
        ...group,
        fields: reindex(group.fields.filter((field) => field.key !== selection.key)),
      })),
    };
  }
  return { ...schema, groups: removeGroup(schema.groups, selection.key) };
}

export function moveSelection(
  schema: FieldSchemaDefinition,
  selection: FieldSelection,
  direction: -1 | 1,
): FieldSchemaDefinition {
  if (selection.kind === 'group') {
    return { ...schema, groups: moveItem(schema.groups, selection.key, direction) };
  }
  return {
    ...schema,
    groups: mapGroups(schema.groups, (group) => ({
      ...group,
      fields: moveItem(group.fields, selection.key, direction),
    })),
  };
}

export function findGroup(schema: FieldSchemaDefinition, key: string): FieldGroupDefinition | undefined {
  return flattenGroups(schema.groups).find((group) => group.key === key);
}

export function findField(schema: FieldSchemaDefinition, key: string): FieldDefinition | undefined {
  return flattenFields(schema.groups).find((field) => field.key === key);
}

export function flattenGroups(groups: readonly FieldGroupDefinition[]): FieldGroupDefinition[] {
  return groups.flatMap((group) => [group, ...flattenGroups(group.groups)]);
}

export function flattenFields(groups: readonly FieldGroupDefinition[]): FieldDefinition[] {
  return flattenGroups(groups).flatMap((group) => group.fields);
}

export function storageKindForFieldType(fieldType: FieldType): FieldValueKind {
  if (fieldType === 'number') return 'decimal';
  if (fieldType === 'checkbox') return 'json';
  if (fieldType === 'toggle') return 'boolean';
  if (fieldType === 'date' || fieldType === 'datetime') return 'timestamp';
  if (fieldType === 'file') return 'json';
  return 'text';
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

function nextKey(prefix: string, keys: ReadonlySet<string>): string {
  let index = 1;
  while (keys.has(`${prefix}_${index}`)) index += 1;
  return `${prefix}_${index}`;
}
