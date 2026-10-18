import {
  findField, findGroup, flattenGroups, groupParentKey, moveFieldToGroup, moveGroupToParent,
  type FieldSchemaDefinition, type FieldSelection,
} from '@platform/field';

export type FieldMoveTarget = {
  parentKey: string | null;
  index: number;
  position: number;
  count: number;
  pageKey?: string;
};

/** Positions use the sibling list after removing the selected item. */
export function moveSelectionToPosition(schema: FieldSchemaDefinition, selection: FieldSelection, parentKey: string | null, index: number): FieldSchemaDefinition {
  if (!Number.isSafeInteger(index) || index < 0) return schema;
  if (selection.kind === 'field') {
    if (!parentKey) return schema;
    const source = findGroup(schema, parentKey)?.fields.findIndex((field) => field.key === selection.key) ?? -1;
    return moveFieldToGroup(schema, selection.key, parentKey, source >= 0 && source < index ? index + 1 : index);
  }
  const siblings = parentKey ? findGroup(schema, parentKey)?.groups ?? [] : schema.groups;
  const source = siblings.findIndex((group) => group.key === selection.key);
  return moveGroupToParent(schema, selection.key, parentKey, source >= 0 && source < index ? index + 1 : index);
}

export function fieldMoveTargets(schema: FieldSchemaDefinition, selection: FieldSelection): FieldMoveTarget[] {
  if (selection.kind === 'field' ? !findField(schema, selection.key) : !findGroup(schema, selection.key)) return [];
  const groups = flattenGroups(schema.groups);
  const originalParent = selection.kind === 'group' ? groupParentKey(schema, selection.key) ?? null : groups.find((group) => group.fields.some((field) => field.key === selection.key))?.key;
  const parents = selection.kind === 'field' ? groups.map((group) => group.key) : [null, ...groups.map((group) => group.key)];
  return parents.flatMap((parentKey) => {
    const parent = parentKey ? findGroup(schema, parentKey) : undefined;
    const siblings = selection.kind === 'field' ? parent?.fields ?? [] : parent?.groups ?? schema.groups;
    if (selection.kind === 'group' && parentKey !== originalParent && moveGroupToParent(schema, selection.key, parentKey, siblings.length) === schema) return [];
    const remaining = siblings.filter((item) => item.key !== selection.key);
    const indexes = selection.kind === 'field'
      ? [...remaining.flatMap((field, index) => 'input' in field && field.input.remove_field ? [] : [index]), remaining.length]
      : Array.from({ length: remaining.length + 1 }, (_, index) => index);
    const pageKey = parentKey ? schema.groups.find((page) => flattenGroups([page]).some((group) => group.key === parentKey))?.key : selection.kind === 'group' ? selection.key : undefined;
    return indexes.map((index, position) => ({ parentKey, index, position: position + 1, count: indexes.length, pageKey }));
  });
}

export function initialFieldMoveTarget(schema: FieldSchemaDefinition, selection: FieldSelection, targets: readonly FieldMoveTarget[]): number {
  const parentKey = selection.kind === 'field'
    ? flattenGroups(schema.groups).find((group) => group.fields.some((field) => field.key === selection.key))?.key
    : groupParentKey(schema, selection.key) ?? null;
  const siblings = selection.kind === 'field' ? findGroup(schema, parentKey ?? '')?.fields ?? [] : parentKey ? findGroup(schema, parentKey)?.groups ?? [] : schema.groups;
  const index = siblings.findIndex((item) => item.key === selection.key);
  return Math.max(0, targets.findIndex((target) => target.parentKey === parentKey && target.index === index));
}

export function nextFieldMoveTarget(index: number, key: string, count: number): number {
  const direction = key === 'ArrowDown' || key === 'ArrowRight' ? 1 : key === 'ArrowUp' || key === 'ArrowLeft' ? -1 : 0;
  return key === 'Home' ? 0 : key === 'End' ? Math.max(0, count - 1) : Math.max(0, Math.min(count - 1, index + direction));
}
