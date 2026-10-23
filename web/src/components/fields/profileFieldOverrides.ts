import type { FieldDefinition, FieldGroupDefinition, FieldSchemaDefinition } from '@platform/field';
import { flattenFields, flattenGroups } from '@platform/field';

export type MutableProfileFieldOverride = Partial<Pick<
  FieldDefinition,
  'general' | 'input' | 'options' | 'default' | 'suggestions' | 'conditions' | 'conditions_enabled' | 'visibility'
>>;

export type ProfileFieldOverridesDraft = {
  fields: Record<string, MutableProfileFieldOverride>;
  groups: Record<string, Partial<Pick<FieldGroupDefinition, 'label' | 'description' | 'sort_order' | 'step'>>>;
};

const mutableKeys = [
  'general', 'input', 'options', 'default', 'suggestions', 'conditions', 'conditions_enabled', 'visibility',
] as const;

export function inheritedProfileDraft(effective: FieldSchemaDefinition, inherited: FieldSchemaDefinition): FieldSchemaDefinition {
  const keys = new Set(inherited.groups.map((group) => group.key));
  return { ...effective, groups: effective.groups.filter((group) => keys.has(group.key)) };
}

export function mergeInheritedProfileDraft(effective: FieldSchemaDefinition, inherited: FieldSchemaDefinition, edited: FieldSchemaDefinition): FieldSchemaDefinition {
  const updates = new Map(inheritedProfileDraft(edited, inherited).groups.map((group) => [group.key, group]));
  return { ...effective, groups: effective.groups.map((group) => updates.get(group.key) ?? group) };
}

export function profileFieldOverrides(
  platform: FieldSchemaDefinition,
  effectiveDraft: FieldSchemaDefinition,
): ProfileFieldOverridesDraft {
  const platformFields = new Map(flattenFields(platform.groups).map((field) => [field.id ?? field.key, field]));
  const fields: ProfileFieldOverridesDraft['fields'] = {};
  for (const field of flattenFields(effectiveDraft.groups)) {
    const identity = field.id ?? field.key;
    const source = platformFields.get(identity);
    if (!source) continue;
    const override: MutableProfileFieldOverride = {};
    for (const key of mutableKeys) {
      if (!same(source[key], field[key])) {
        assignOverride(override, key, field[key]);
      }
    }
    if (Object.keys(override).length > 0) fields[identity] = override;
  }
  const inheritedGroups = new Map(flattenGroups(platform.groups).map((group) => [group.id ?? group.key, group]));
  const groups: ProfileFieldOverridesDraft['groups'] = {};
  for (const group of flattenGroups(effectiveDraft.groups)) {
    const identity = group.id ?? group.key;
    const source = inheritedGroups.get(identity);
    if (!source) continue;
    const override: ProfileFieldOverridesDraft['groups'][string] = {};
    for (const key of ['label', 'description', 'sort_order', 'step'] as const) {
      if (!same(source[key], group[key])) Object.assign(override, { [key]: group[key] ?? null });
    }
    if (Object.keys(override).length > 0) groups[identity] = override;
  }
  return { fields, groups };
}

function assignOverride<K extends keyof MutableProfileFieldOverride>(
  override: MutableProfileFieldOverride,
  key: K,
  value: MutableProfileFieldOverride[K],
): void {
  override[key] = value;
}

function same(left: unknown, right: unknown): boolean {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}
