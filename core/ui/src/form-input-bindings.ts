import { flattenFields, type FieldSchemaDefinition, type FieldGroupDefinition } from '@platform/field';
import { BLOCK_CLIENT_ID_PATTERN } from '@platform/extensions';

export type FormInputBinding = Readonly<{ client_id: string; field_key: string }>;

/** Reorder presentation only; the complete canonical schema remains the submit authority. */
export function projectFormInputBindings(schema: FieldSchemaDefinition, bindings: readonly FormInputBinding[]): { groups: FieldGroupDefinition[]; byField: ReadonlyMap<string, string>; valid: boolean } {
  const fields = new Set(flattenFields(schema.groups).map(({ key }) => key));
  const byField = new Map<string, string>(); const ids = new Set<string>();
  let valid = bindings.length <= 500;
  for (const binding of valid ? bindings : []) {
    if (!binding || !fields.has(binding.field_key) || byField.has(binding.field_key) || ids.has(binding.client_id) || !BLOCK_CLIENT_ID_PATTERN.test(binding.client_id)) { valid = false; continue; }
    byField.set(binding.field_key, binding.client_id); ids.add(binding.client_id);
  }
  const rank = new Map([...byField.keys()].map((field_key, index) => [field_key, index]));
  const groups = (items: readonly FieldGroupDefinition[]): FieldGroupDefinition[] => items.map((group) => ({ ...group,
    fields: [...group.fields].sort((a, b) => (rank.get(a.key) ?? 500) - (rank.get(b.key) ?? 500) || a.sort_order - b.sort_order).map((field, index) => ({ ...field, sort_order: index })),
    groups: groups(group.groups),
  }));
  return { groups: groups(schema.groups), byField: new Map([...fields].filter(key => byField.has(key)).map(key => [key, byField.get(key)!])), valid };
}
