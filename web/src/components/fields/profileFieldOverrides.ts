import type { FieldDefinition, FieldSchemaDefinition } from '@alumnicommons/field-engine';
import { flattenFields } from './fieldBuilderModel.ts';

export type MutableProfileFieldOverride = Partial<Pick<
  FieldDefinition,
  'general' | 'input' | 'options' | 'default' | 'suggestions' | 'conditions' | 'visibility'
>>;

export type ProfileFieldOverridesDraft = {
  fields: Record<string, MutableProfileFieldOverride>;
};

const mutableKeys = [
  'general', 'input', 'options', 'default', 'suggestions', 'conditions', 'visibility',
] as const;

export function profileFieldOverrides(
  platform: FieldSchemaDefinition,
  effectiveDraft: FieldSchemaDefinition,
): ProfileFieldOverridesDraft {
  const platformFields = new Map(flattenFields(platform.groups).map((field) => [field.key, field]));
  const fields: ProfileFieldOverridesDraft['fields'] = {};
  for (const field of flattenFields(effectiveDraft.groups)) {
    const source = platformFields.get(field.key);
    if (!source) continue;
    const override: MutableProfileFieldOverride = {};
    for (const key of mutableKeys) {
      if (!same(source[key], field[key])) {
        assignOverride(override, key, field[key]);
      }
    }
    if (Object.keys(override).length > 0) fields[field.key] = override;
  }
  return { fields };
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
