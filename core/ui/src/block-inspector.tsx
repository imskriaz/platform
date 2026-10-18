'use client';

import * as React from 'react';
import type { Block, BlockTypeDefinition } from '@platform/api-client';
import { BLOCK_STYLE_OPTIONS, validateBlockStyleSupports, type BlockStyle, type BlockStyleValues } from '@platform/extensions/block-style';
import { Button, NativeSelect } from './primitives.tsx';
import type { FieldValue, FieldValueMap } from '@platform/field';
import { SchemaForm } from './schema-form.tsx';
import { blockEditorFieldSchema } from './block-editor.ts';
import { useFieldTranslation } from './field-translation.tsx';

export type BlockInspectorProps = Readonly<{
  definition: BlockTypeDefinition;
  block: Block;
  disabled?: boolean;
  onChange: (block: Block) => void;
}>;

export function BlockInspector({ definition, block, disabled = false, onChange }: BlockInspectorProps) {
  const __ = useFieldTranslation();
  const schema = blockEditorFieldSchema(definition);
  if (!schema) return <p className="text-sm text-[var(--text-secondary)]">{__('This block has no editable settings.')}</p>;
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


/** Catalog capabilities expose only typed presentation choices and the three canonical devices. */
export function BlockPresentationControls({ definition, block, disabled = false, onChange }: Readonly<{ definition: BlockTypeDefinition; block: Block; disabled?: boolean; onChange: (style: BlockStyle | null) => void }>) {
  const __ = useFieldTranslation();
  const [device, setDevice] = React.useState<'base' | 'mobile' | 'tablet' | 'desktop'>('base');
  const current = React.useRef({ definition, block, disabled }); current.current = { definition, block, disabled };
  const style = block.metadata.style ?? {};
  const row: BlockStyleValues = device === 'base' ? style : style.responsive?.[device] ?? {};
  const keys = (Object.keys(BLOCK_STYLE_OPTIONS) as Array<keyof BlockStyleValues>).filter((key) => definition.supports.includes(key === 'align' ? 'align' : ['padding', 'margin', 'gap'].includes(key) ? 'spacing' : 'style'));
  if (!keys.length) return null;
  const labels: Record<keyof BlockStyleValues, string> = { align: 'Alignment', padding: 'Padding', margin: 'Margin', gap: 'Block gap', typography: 'Typography', color: 'Text color', background: 'Background', border: 'Border', radius: 'Corner radius', shadow: 'Shadow' };
  const choices: Record<string, string> = { start: 'Start', center: 'Center', end: 'End', wide: 'Wide', full: 'Full width', none: 'None', component: 'Component gap', section: 'Section gap', gutter: 'Page gutter', card: 'Card', body: 'Body', heading: 'Heading', mono: 'Monospace', text: 'Text', muted: 'Muted text', primary: 'Primary', secondary: 'Secondary', accent: 'Accent', background: 'Background', surface: 'Surface', standard: 'Standard', control: 'Control' };
  const edit = (key: keyof BlockStyleValues, value: string) => {
    if (disabled || current.current.disabled || current.current.block !== block || current.current.definition !== definition) return;
    const next = structuredClone(style);
    const target = device === 'base' ? next : ((next.responsive ??= {})[device] ??= {});
    if (value === '') delete target[key]; else Object.assign(target, { [key]: value });
    if (device !== 'base' && Object.keys(target).length === 0) delete next.responsive?.[device];
    if (next.responsive && Object.keys(next.responsive).length === 0) delete next.responsive;
    onChange(Object.keys(next).length ? validateBlockStyleSupports(next, definition.supports) : null);
  };
  return <fieldset disabled={disabled} className="platform-page-builder-presentation-controls"><legend>{__('Styles')}</legend>
    {definition.supports.includes('responsive') && <label><span>{__('Device')}</span><NativeSelect value={device} onChange={(event) => setDevice(event.currentTarget.value as typeof device)}><option value="base">{__('All devices')}</option><option value="mobile">{__('Mobile')}</option><option value="tablet">{__('Tablet')}</option><option value="desktop">{__('Desktop')}</option></NativeSelect></label>}
    {keys.map((key) => <label key={key}><span>{__(labels[key])}</span><NativeSelect value={row[key] ?? ''} onChange={(event) => edit(key, event.currentTarget.value)}><option value="">{__('Inherit')}</option>{BLOCK_STYLE_OPTIONS[key].map((value) => <option key={value} value={value}>{__(choices[value] ?? value)}</option>)}</NativeSelect></label>)}
    <Button type="button" variant="outline" disabled={disabled || !block.metadata.style} onClick={() => { if (!disabled && !current.current.disabled && current.current.block === block) onChange(null); }}>{__('Reset styles')}</Button>
  </fieldset>;
}
