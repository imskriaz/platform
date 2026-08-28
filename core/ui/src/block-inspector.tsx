'use client';

import * as React from 'react';
import type { Block, BlockTypeDefinition } from '@platform/api-client';
import type { FieldValue, FieldValueMap } from '@platform/field';
import { SchemaForm } from './schema-form.tsx';
import { blockEditorFieldSchema } from './block-editor.ts';

export type BlockInspectorProps = Readonly<{
  definition: BlockTypeDefinition;
  block: Block;
  disabled?: boolean;
  onChange: (block: Block) => void;
}>;

export function BlockInspector({ definition, block, disabled = false, onChange }: BlockInspectorProps) {
  const schema = blockEditorFieldSchema(definition);
  if (!schema) return <p className="text-sm text-[var(--text-secondary,#646970)]">This block has no editable settings.</p>;
  return (
    <SchemaForm
      disabled={disabled}
      mode="edit"
      placement="sidebar"
      schema={schema}
      values={blockValues(block.content)}
      onValuesChange={(values) => onChange({ ...block, content: { ...block.content, ...values } })}
    />
  );
}

function blockValues(content: Block['content']): FieldValueMap {
  const values: Record<string, FieldValue | undefined> = {};
  for (const [key, value] of Object.entries(content)) {
    if (isFieldValue(value)) values[key] = value;
  }
  return values;
}

function isFieldValue(value: unknown): value is FieldValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  return Array.isArray(value) && value.every((item) => item === null || typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean');
}
