import type { Block, BlockTypeDefinition } from '@platform/api-client';
import type { FieldSchemaDefinition, FieldValue, FieldValueMap } from '@platform/field';

export function blockEditorFieldSchema(definition: BlockTypeDefinition): FieldSchemaDefinition | undefined {
  if (!definition.editor_schema) return undefined;
  return {
    context_key: 'block',
    schema_key: definition.key,
    revision: 'A'.repeat(43),
    groups: structuredClone(definition.editor_schema.groups) as FieldSchemaDefinition['groups'],
  };
}
