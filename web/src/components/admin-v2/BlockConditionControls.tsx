'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Block, BlockCondition, BlockConditionRule, BlockTypeDefinition } from '@platform/api-client';
import { conditionOperators, flattenFields, normalizedDecimal, normalizedInteger, type ConditionOperator, type FieldDefinition, type FieldValue } from '@platform/field';
import { Button, Input, NativeSelect } from '@platform/ui';
import { useSitePostFields } from '@platform/api-client';
import { useAdminTranslations } from './adminLocalization';

type ConditionIdentity = { key: string; rules: string[] };

export function BlockConditionControls({
  postType = 'page',
  definition,
  block,
  disabled = false,
  onChange,
  onValidityChange,
}: Readonly<{
  postType?: string;
  definition: BlockTypeDefinition;
  block: Block;
  disabled?: boolean;
  onChange: (block: Block) => void;
  onValidityChange?: (valid: boolean) => void;
}>) {
  const __ = useAdminTranslations();
  const fieldsQuery = useSitePostFields(postType, { retry: false, enabled: definition.supports.includes('conditions') });
  const fields = useMemo(() => fieldsQuery.data ? flattenFields(fieldsQuery.data.groups).filter(field => !field.input.remove_field) : [], [fieldsQuery.data]);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const current = useRef({ block, definition, disabled });
  current.current = { block, definition, disabled };
  const invalidInputs = useRef(new Set<string>());
  const validity = useRef(onValidityChange); validity.current = onValidityChange;
  useEffect(() => () => validity.current?.(true), []);
  const inputValidity = (key: string, valid: boolean) => {
    if (!alive.current || current.current.block.client_id !== block.client_id) return;
    if (valid) invalidInputs.current.delete(key); else invalidInputs.current.add(key);
    validity.current?.(invalidInputs.current.size === 0);
  };
  const conditions = Array.isArray(block.content.conditions) ? block.content.conditions as BlockCondition[] : [];
  const malformed = block.content.conditions !== undefined && (!Array.isArray(block.content.conditions) || conditions.length > 20 || conditions.some(group => !group || !['all', 'any'].includes(group.match) || typeof group.visible !== 'boolean' || !Array.isArray(group.rules) || !group.rules.length || group.rules.length > 20 || group.rules.some(rule => !rule || typeof rule.field_key !== 'string' || !conditionOperators.includes(rule.operator))));
  const sequence = useRef(0);
  const nextKey = () => `condition-${++sequence.current}`;
  const conditionSignature = JSON.stringify(conditions);
  const identities = useRef<{ owner: string; signature: string; keys: ConditionIdentity[]; pending?: { signature: string; keys: ConditionIdentity[] } }>({ owner: '', signature: '', keys: [] });
  if (identities.current.owner !== block.client_id || identities.current.signature !== conditionSignature) {
    const pending = identities.current.owner === block.client_id ? identities.current.pending : undefined;
    const keys = pending?.signature === conditionSignature ? pending.keys : malformed ? [] : conditions.map(group => ({ key: nextKey(), rules: group.rules.map(nextKey) }));
    identities.current = { owner: block.client_id, signature: conditionSignature, keys };
  }
  const keys = identities.current.keys;
  if (!definition.supports.includes('conditions')) return null;
  const edit = (next: BlockCondition[]) => {
    if (!alive.current || current.current.disabled || current.current.block !== block || current.current.definition !== definition || next.length > 20 || next.some(group => !group.rules.length || group.rules.length > 20)) return;
    // Local identities survive our commands even when Core clones the accepted tree.
    identities.current.pending = { signature: JSON.stringify(next), keys: next.map((group, index) => {
      const existing = conditions.indexOf(group);
      const oldIndex = existing >= 0 ? existing : next.length === conditions.length ? index : -1;
      const previous = oldIndex >= 0 ? conditions[oldIndex] : undefined;
      const identity = oldIndex >= 0 ? keys[oldIndex] : undefined;
      return { key: identity?.key ?? nextKey(), rules: group.rules.map((rule, ruleIndex) => {
        const existing = previous?.rules.indexOf(rule) ?? -1;
        const oldRuleIndex = existing >= 0 ? existing : group.rules.length === previous?.rules.length ? ruleIndex : -1;
        return oldRuleIndex >= 0 ? identity?.rules[oldRuleIndex] ?? nextKey() : nextKey();
      }) };
    }) };
    onChange({ ...block, content: { ...block.content, conditions: next } });
  };
  const addGroup = () => {
    const field = fields[0];
    if (!field || conditions.length >= 20) return;
    edit([...conditions, { match: 'all', visible: false, rules: [newRule(field)] }]);
  };

  if (malformed) return <div role="alert" className="grid gap-2"><p>{__('Display conditions are invalid. Remove them or correct the document code.')}</p><Button type="button" variant="outline" className="min-h-11" disabled={disabled} onClick={() => edit([])}>{__('Remove invalid conditions')}</Button></div>;

  return (
    <fieldset disabled={disabled} className="mt-4 space-y-3 border-t border-[var(--border)] pt-3">
      <legend className="text-sm font-semibold text-[var(--text-primary)]">{__('Display conditions')}</legend>
      <p className="text-xs leading-5 text-[var(--text-secondary)]">{__('Show or hide this block when post fields match. Conditions are evaluated on the server for public pages.')}</p>
      {conditions.length === 0 && <p className="border border-dashed border-[var(--border-strong)] p-3 text-xs text-[var(--text-secondary)]">{__('Always visible')}</p>}
      <div className="space-y-3">
        {conditions.map((condition, index) => (
          <ConditionGroup
            key={keys[index]!.key}
            condition={condition}
            ruleKeys={keys[index]!.rules}
            fields={fields}
            disabled={disabled}
            translate={__}
            onValidityChange={inputValidity}
            onChange={(next) => edit(next.rules.length ? conditions.map((item, itemIndex) => itemIndex === index ? next : item) : conditions.filter((_, itemIndex) => itemIndex !== index))}
            onRemove={() => edit(conditions.filter((_, itemIndex) => itemIndex !== index))}
          />
        ))}
      </div>
      {fieldsQuery.isLoading && <p className="text-xs text-[var(--text-secondary)]">{__('Loading post fields…')}</p>}
      {fieldsQuery.error && <p className="text-xs text-[var(--danger)]">{__('Post fields are unavailable. Existing conditions are preserved.')}</p>}
      {!fieldsQuery.isLoading && fields.length === 0 && <p className="text-xs text-[var(--text-secondary)]">{__('Publish a post field before adding a condition.')}</p>}
      <Button type="button" size="sm" variant="outline" className="min-h-11" disabled={disabled || !fields.length || conditions.length >= 20} onClick={addGroup}>
        {__('Add condition group')}
      </Button>
    </fieldset>
  );
}

function ConditionGroup({ condition, ruleKeys, fields, disabled, translate: __, onChange, onRemove, onValidityChange }: Readonly<{
  condition: BlockCondition;
  ruleKeys: string[];
  fields: FieldDefinition[];
  disabled: boolean;
  translate: (message: string, values?: Record<string, string | number>) => string;
  onChange: (condition: BlockCondition) => void;
  onRemove: () => void;
  onValidityChange: (ruleKey: string, valid: boolean) => void;
}>) {
  const addRule = () => {
    const field = fields[0];
    if (!field || condition.rules.length >= 20) return;
    onChange({ ...condition, rules: [...condition.rules, newRule(field)] });
  };
  return (
    <div className="space-y-2 border border-[var(--border)] bg-[var(--surface-2)] p-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <label className="grid gap-1 text-xs font-semibold">
          {__('Match')}
          <NativeSelect className="min-h-11" disabled={disabled} value={condition.match} onChange={(event) => onChange({ ...condition, match: event.target.value as 'all' | 'any' })}>
            <option value="all">{__('All rules')}</option>
            <option value="any">{__('Any rule')}</option>
          </NativeSelect>
        </label>
        <label className="flex min-h-11 items-center gap-2 text-xs font-semibold">
          <input type="checkbox" disabled={disabled} checked={!condition.visible} onChange={(event) => onChange({ ...condition, visible: !event.target.checked })} />
          {__('Hide when matched')}
        </label>
        <Button type="button" size="sm" variant="ghost" className="min-h-11 text-[var(--danger)]" disabled={disabled} onClick={onRemove}>{__('Remove group')}</Button>
      </div>
      <div className="space-y-2">
        {condition.rules.map((rule, index) => (
          <ConditionRuleEditor key={ruleKeys[index]} rule={rule} fields={fields} disabled={disabled} translate={__} onValidityChange={valid => onValidityChange(ruleKeys[index]!, valid)} onChange={(next) => onChange({ ...condition, rules: condition.rules.map((item, itemIndex) => itemIndex === index ? next : item) })} onRemove={() => onChange({ ...condition, rules: condition.rules.filter((_, itemIndex) => itemIndex !== index) })} />
        ))}
      </div>
      <Button type="button" size="sm" variant="outline" className="min-h-11" disabled={disabled || !fields.length || condition.rules.length >= 20} onClick={addRule}>{__('Add rule')}</Button>
    </div>
  );
}

function ConditionRuleEditor({ rule, fields, disabled, translate: __, onChange, onRemove, onValidityChange }: Readonly<{
  rule: BlockConditionRule;
  fields: FieldDefinition[];
  disabled: boolean;
  translate: (message: string, values?: Record<string, string | number>) => string;
  onChange: (rule: BlockConditionRule) => void;
  onRemove: () => void;
  onValidityChange: (valid: boolean) => void;
}>) {
  const field = fields.find((item) => item.key === rule.field_key);
  const operator = rule.operator as ConditionOperator;
  const operators = conditionOperators;
  const labels: Record<ConditionOperator, string> = {
    equals: __('Equals'), not_equals: __('Does not equal'), contains: __('Contains'), not_contains: __('Does not contain'),
    starts_with: __('Starts with'), ends_with: __('Ends with'), is_empty: __('Is empty'), is_not_empty: __('Is not empty'),
    greater_than: __('Greater than'), greater_than_or_equal: __('Greater than or equal'), less_than: __('Less than'),
    less_than_or_equal: __('Less than or equal'), in: __('Is one of'), not_in: __('Is not one of'),
  };
  const expectsValue = operator !== 'is_empty' && operator !== 'is_not_empty';
  const changeField = (key: string) => {
    const next = fields.find((item) => item.key === key);
    if (next) onChange(newRule(next));
  };
  return (
    <div className="grid min-w-0 gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
      <label className="grid min-w-0 gap-1 text-xs font-semibold">{__('Field')}
        <NativeSelect className="min-h-11" disabled={disabled || !fields.length} value={rule.field_key} onChange={(event) => changeField(event.target.value)}>{!field && <option value={rule.field_key}>{rule.field_key}</option>}{fields.map((item) => <option key={item.key} value={item.key}>{item.general.label || item.key}</option>)}</NativeSelect>
      </label>
      <label className="grid min-w-0 gap-1 text-xs font-semibold">{__('Comparison')}
        <NativeSelect className="min-h-11" disabled={disabled} value={operators.includes(operator) ? operator : 'equals'} onChange={(event) => {
          const nextOperator = event.target.value as BlockConditionRule['operator'];
          if (!operators.includes(nextOperator)) return;
          const { value, ...base } = rule;
          if (nextOperator === 'is_empty' || nextOperator === 'is_not_empty') { onChange({ ...base, operator: nextOperator }); return; }
          const fallback = field?.value_kind === 'boolean' ? false : field?.value_kind === 'integer' || field?.value_kind === 'decimal' ? '0' : field?.options?.entries?.[0]?.value ?? '';
          const scalar = Array.isArray(value) ? value[0] ?? fallback : value ?? fallback;
          onChange({ ...base, operator: nextOperator, value: nextOperator === 'in' || nextOperator === 'not_in' ? (Array.isArray(value) ? value : [scalar]) : scalar });
        }}>{operators.map((item) => <option key={item} value={item}>{labels[item]}</option>)}</NativeSelect>
      </label>
      {expectsValue ? <label className="grid min-w-0 gap-1 text-xs font-semibold">{__('Value')}<ConditionValueInput key={`${rule.field_key}:${operator}`} field={field} value={rule.value as FieldValue | undefined} operator={operator} disabled={disabled} onValidityChange={onValidityChange} onChange={(value) => onChange({ ...rule, value })} /></label> : <span className="hidden md:block" />}
      <Button type="button" size="sm" variant="ghost" className="min-h-11 text-[var(--danger)]" disabled={disabled} onClick={onRemove}>{__('Remove')}</Button>
    </div>
  );
}

function ConditionValueInput({ field, value, operator, disabled, onChange, onValidityChange }: Readonly<{ field?: FieldDefinition; value?: FieldValue; operator: ConditionOperator; disabled: boolean; onChange: (value: FieldValue) => void; onValidityChange: (valid: boolean) => void }>) {
  const __ = useAdminTranslations();
  if (field?.value_kind === 'integer' || field?.value_kind === 'decimal') return <ConditionDraftInput kind={field.value_kind} value={value} multiple={operator === 'in' || operator === 'not_in'} disabled={disabled} onChange={onChange} onValidityChange={onValidityChange} />;
  if (operator === 'in' || operator === 'not_in') return <ConditionDraftInput kind={field?.value_kind === 'boolean' ? 'boolean' : 'text'} value={value} multiple disabled={disabled} onChange={onChange} onValidityChange={onValidityChange} />;
  const entries = field?.options?.entries ?? [];
  if (entries.length) return <NativeSelect className="min-h-11" disabled={disabled} value={String(value ?? '')} onChange={(event) => onChange(event.target.value)}><option value="">—</option>{entries.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}</NativeSelect>;
  if (field?.value_kind === 'boolean') return <NativeSelect className="min-h-11" disabled={disabled} value={String(value ?? false)} onChange={(event) => onChange(event.target.value === 'true')}><option value="true">{__('True')}</option><option value="false">{__('False')}</option></NativeSelect>;
  return <Input maxLength={4000} className="min-h-11 min-w-0 bg-[var(--surface)] font-normal" disabled={disabled} value={Array.isArray(value) ? value.join(', ') : String(value ?? '')} onChange={(event) => onChange(event.target.value)} />;
}

function newRule(field?: FieldDefinition): BlockConditionRule {
  const value = field?.value_kind === 'boolean' ? false : field?.options?.entries?.[0]?.value ?? (field?.value_kind === 'integer' || field?.value_kind === 'decimal' ? '0' : '');
  return { field_key: field?.key ?? '', operator: 'equals', value };
}

function ConditionDraftInput({ kind, value, multiple, disabled, onChange, onValidityChange }: Readonly<{ kind: 'integer' | 'decimal' | 'boolean' | 'text'; value?: FieldValue; multiple: boolean; disabled: boolean; onChange: (value: FieldValue) => void; onValidityChange: (valid: boolean) => void }>) {
  const __ = useAdminTranslations();
  const display = (value: FieldValue | undefined) => Array.isArray(value) ? value.join(', ') : String(value ?? '');
  const numeric = kind === 'integer' || kind === 'decimal';
  const maximumLength = numeric && multiple ? 4200 : 4000;
  const normalize = (value: unknown): string | boolean => {
    if (kind === 'integer') return normalizedInteger(value);
    if (kind === 'decimal') return normalizedDecimal(value);
    if (typeof value !== 'string' || !value) throw new TypeError('membership value');
    if (kind === 'text') return value;
    if (value !== 'true' && value !== 'false') throw new TypeError('boolean value');
    return value === 'true';
  };
  const admit = (text: string): FieldValue => {
    if (text.length > maximumLength) throw new TypeError('value bound');
    if (!multiple) return normalize(text.trim());
    if (!text.trim()) return [];
    const parts = text.split(',');
    if (parts.length > 100) throw new TypeError('value bound');
    return parts.map(part => normalize(part.trim()));
  };
  const base = JSON.stringify([kind, multiple, value]);
  const [draft, setDraft] = useState<{ base: string; text: string; valid: boolean }>();
  let valid = true;
  try {
    const initialValue = (value: unknown) => {
      if (numeric) {
        if (typeof value === 'number' && (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)) throw new TypeError('unsafe numeric value');
        return normalize(value);
      }
      if (typeof value !== (kind === 'boolean' ? 'boolean' : 'string')) throw new TypeError('membership value');
    };
    if (multiple) {
      if (!Array.isArray(value) || value.length > 100) throw new TypeError('membership value');
      value.forEach(initialValue);
    } else initialValue(value);
    admit(display(value));
  } catch { valid = false; }
  const active = draft?.base === base ? draft : { base, text: display(value), valid };
  const current = useRef({ kind, multiple, disabled, value }); current.current = { kind, multiple, disabled, value };
  const alive = useRef(true);
  const report = useRef(onValidityChange); report.current = onValidityChange;
  useEffect(() => { report.current(active.valid); }, [active.valid]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; report.current(true); }; }, []);
  return <><Input aria-label={__('Value')} maxLength={maximumLength} className="min-h-11 min-w-0 bg-[var(--surface)] font-normal" type="text" inputMode={multiple ? 'text' : 'decimal'} disabled={disabled} aria-invalid={!active.valid || undefined} value={active.text} onChange={event => {
    if (!alive.current || current.current.disabled || current.current.kind !== kind || current.current.multiple !== multiple || current.current.value !== value) return;
    const text = event.target.value;
    let accepted: FieldValue;
    try { accepted = admit(text); }
    catch { setDraft({ base, text: text.slice(0, maximumLength), valid: false }); report.current(false); return; }
    setDraft({ base: JSON.stringify([kind, multiple, accepted]), text, valid: true }); report.current(true); onChange(accepted);
  }} />{!active.valid && <span role="status" className="text-[var(--danger)]">{numeric ? __('Enter a valid number before saving. Your last valid condition is kept.') : __('Complete the comma-separated values before saving. Your last valid condition is kept.')}</span>}</>;
}
