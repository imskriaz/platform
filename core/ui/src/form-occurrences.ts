import type {
  FieldGroupDefinition,
  FieldSchemaDefinition,
  FieldValue,
  FieldValueMap,
} from '@platform/field';

const OCCURRENCE_SEPARATOR = '::occurrence::';

export type FieldValueIdentity = {
  fieldKey: string;
  occurrencePath: string[];
};

export type FormOccurrenceState = Readonly<Record<string, readonly string[]>>;

export function encodeFieldValueKey(fieldKey: string, occurrencePath: readonly string[]): string {
  return occurrencePath.length === 0
    ? fieldKey
    : `${fieldKey}${OCCURRENCE_SEPARATOR}${occurrencePath.join('.')}`;
}

export function decodeFieldValueKey(valueKey: string): FieldValueIdentity {
  const separatorIndex = valueKey.indexOf(OCCURRENCE_SEPARATOR);
  if (separatorIndex < 0) return { fieldKey: valueKey, occurrencePath: [] };
  const occurrencePath = valueKey.slice(separatorIndex + OCCURRENCE_SEPARATOR.length).split('.');
  return { fieldKey: valueKey.slice(0, separatorIndex), occurrencePath };
}

export function fieldValueAnswers(values: FieldValueMap): { field_key: string; occurrence_path: string[]; value: FieldValue }[] {
  return Object.entries(values)
    .filter((entry): entry is [string, NonNullable<typeof entry[1]>] => entry[1] !== undefined)
    .map(([valueKey, value]) => {
      const identity = decodeFieldValueKey(valueKey);
      return { field_key: identity.fieldKey, occurrence_path: identity.occurrencePath, value };
    });
}

export function valuesForOccurrence(values: FieldValueMap, occurrencePath: readonly string[]): FieldValueMap {
  const result: Record<string, FieldValue | undefined> = {};
  for (const [valueKey, value] of Object.entries(values)) {
    const identity = decodeFieldValueKey(valueKey);
    if (identity.occurrencePath.every((part, index) => occurrencePath[index] === part)) result[identity.fieldKey] = value;
  }
  return result;
}

export function reconcileFormOccurrences(
  schema: FieldSchemaDefinition,
  previous: FormOccurrenceState,
  values: FieldValueMap,
  createId?: () => string,
  initializeItems = true,
): FormOccurrenceState {
  let sequence = 0;
  const used = new Set([...Object.values(previous).flat(), ...Object.keys(values).flatMap((key) => decodeFieldValueKey(key).occurrencePath)]);
  const nextId = createId ?? (() => {
    let id: string;
    do { id = `00000000-0000-4000-8000-${(++sequence).toString(16).padStart(12, '0')}`; } while (used.has(id));
    used.add(id);
    return id;
  });
  const next: Record<string, readonly string[]> = {};
  for (const group of ordered(schema.groups)) {
    reconcileGroup(group, [group.key], [], previous, values, next, nextId, initializeItems);
  }
  return occurrenceStatesEqual(previous, next) ? previous : next;
}

export function removeOccurrenceValues(values: FieldValueMap, occurrenceId: string): FieldValueMap {
  const next: Record<string, FieldValue | undefined> = {};
  for (const [valueKey, value] of Object.entries(values)) {
    if (!decodeFieldValueKey(valueKey).occurrencePath.includes(occurrenceId)) next[valueKey] = value;
  }
  return next;
}

export function removeOccurrenceScopes(state: FormOccurrenceState, occurrenceId: string): FormOccurrenceState {
  return Object.fromEntries(Object.entries(state).filter(([scopeKey]) => {
    const occurrencePath = scopeKey.slice(scopeKey.lastIndexOf('@') + 1).split('.').filter(Boolean);
    return !occurrencePath.includes(occurrenceId);
  }));
}

export function groupOccurrenceScope(
  structurePath: readonly string[],
  parentOccurrencePath: readonly string[],
): string {
  return `group:${structurePath.join('/')}@${parentOccurrencePath.join('.')}`;
}

export function fieldOccurrenceScope(
  structurePath: readonly string[],
  parentOccurrencePath: readonly string[],
): string {
  return `field:${structurePath.join('/')}@${parentOccurrencePath.join('.')}`;
}

function reconcileGroup(
  group: FieldGroupDefinition,
  structurePath: readonly string[],
  parentOccurrencePath: readonly string[],
  previous: FormOccurrenceState,
  values: FieldValueMap,
  next: Record<string, readonly string[]>,
  createId: () => string,
  initializeItems: boolean,
) {
  if (group.repeat) {
    const scopeKey = groupOccurrenceScope(structurePath, parentOccurrencePath);
    const valueIds = occurrenceIdsForGroup(group, parentOccurrencePath, values);
    const occurrenceIds = reconcileIds(previous[scopeKey], valueIds, group.repeat, createId, initializeItems);
    next[scopeKey] = occurrenceIds;
    for (const occurrenceId of occurrenceIds) {
      reconcileGroupContents(
        group,
        structurePath,
        [...parentOccurrencePath, occurrenceId],
        previous,
        values,
        next,
        createId,
        initializeItems,
      );
    }
    return;
  }
  reconcileGroupContents(group, structurePath, parentOccurrencePath, previous, values, next, createId, initializeItems);
}

function reconcileGroupContents(
  group: FieldGroupDefinition,
  structurePath: readonly string[],
  occurrencePath: readonly string[],
  previous: FormOccurrenceState,
  values: FieldValueMap,
  next: Record<string, readonly string[]>,
  createId: () => string,
  initializeItems: boolean,
) {
  for (const field of ordered(group.fields)) {
    if (!field.repeat) continue;
    const scopeKey = fieldOccurrenceScope([...structurePath, field.key], occurrencePath);
    const valueIds = occurrenceIdsForField(field.key, occurrencePath, values);
    next[scopeKey] = reconcileIds(previous[scopeKey], valueIds, field.repeat, createId, initializeItems);
  }
  for (const nestedGroup of ordered(group.groups)) {
    reconcileGroup(
      nestedGroup,
      [...structurePath, nestedGroup.key],
      occurrencePath,
      previous,
      values,
      next,
      createId,
      initializeItems,
    );
  }
}

function reconcileIds(
  previous: readonly string[] | undefined,
  valueIds: readonly string[],
  repeat: { minimum_items: number; initial_items: number; maximum_items: number },
  createId: () => string,
  initializeItems: boolean,
): readonly string[] {
  const ids = unique(previous === undefined ? valueIds : [...previous, ...valueIds]).slice(0, repeat.maximum_items);
  const target = !initializeItems
    ? 0
    : previous === undefined && valueIds.length === 0 ? repeat.initial_items : repeat.minimum_items;
  while (ids.length < target) ids.push(createId());
  return ids;
}

function occurrenceIdsForGroup(
  group: FieldGroupDefinition,
  parentOccurrencePath: readonly string[],
  values: FieldValueMap,
): string[] {
  const fieldKeys = new Set(descendantFieldKeys(group));
  const ids: string[] = [];
  for (const valueKey of Object.keys(values)) {
    const identity = decodeFieldValueKey(valueKey);
    if (!fieldKeys.has(identity.fieldKey) || !startsWith(identity.occurrencePath, parentOccurrencePath)) continue;
    const occurrenceId = identity.occurrencePath[parentOccurrencePath.length];
    if (occurrenceId) ids.push(occurrenceId);
  }
  return unique(ids);
}

function occurrenceIdsForField(
  fieldKey: string,
  parentOccurrencePath: readonly string[],
  values: FieldValueMap,
): string[] {
  const ids: string[] = [];
  for (const valueKey of Object.keys(values)) {
    const identity = decodeFieldValueKey(valueKey);
    if (identity.fieldKey !== fieldKey || !startsWith(identity.occurrencePath, parentOccurrencePath)) continue;
    const occurrenceId = identity.occurrencePath[parentOccurrencePath.length];
    if (occurrenceId) ids.push(occurrenceId);
  }
  return unique(ids);
}

function descendantFieldKeys(group: FieldGroupDefinition): string[] {
  return [
    ...group.fields.map((field) => field.key),
    ...group.groups.flatMap(descendantFieldKeys),
  ];
}

function startsWith(values: readonly string[], prefix: readonly string[]): boolean {
  return prefix.every((value, index) => values[index] === value);
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function occurrenceStatesEqual(left: FormOccurrenceState, right: FormOccurrenceState): boolean {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  return leftKeys.length === rightKeys.length && leftKeys.every((key) => {
    const leftIds = left[key] ?? [];
    const rightIds = right[key] ?? [];
    return leftIds.length === rightIds.length && leftIds.every((id, index) => id === rightIds[index]);
  });
}

function ordered<T extends { sort_order: number }>(values: readonly T[]): T[] {
  return [...values].sort((left, right) => left.sort_order - right.sort_order);
}
