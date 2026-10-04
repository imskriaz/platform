'use client';

import {
  type ConditionOperator,
  type ConditionRule,
  type FieldValue,
} from '@platform/field';
import { Button, Input } from '@platform/ui';
import { useAdminTranslations } from '../../components/admin-v2/adminLocalization';
import type { EligibilityField, MembershipEligibility } from './types';

export function MembershipEligibilityEditor({
  value,
  fields,
  disabled = false,
  onChange,
}: {
  value: MembershipEligibility;
  fields: EligibilityField[];
  disabled?: boolean;
  onChange: (value: MembershipEligibility) => void;
}) {
  const __ = useAdminTranslations();
  function addRule() {
    const field = fields[0];
    if (!field) return;
    onChange({
      ...value,
      rules: [...value.rules, newRule(field)],
    });
  }

  return (
    <div className="p-3 sm:p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">{__('Who can take this membership?')}</h3>
          <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
            {__('These rules use the same Profile field condition contract as schema-driven forms.')}
          </p>
        </div>
        {value.rules.length > 1 && (
          <label className="grid min-w-0 gap-1 text-xs font-semibold" htmlFor="membership-condition-match">
            {__('Matching')}
            <select
              id="membership-condition-match"
              className="h-11 rounded-none border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-normal sm:h-9"
              disabled={disabled}
              value={value.match}
              onChange={(event) => onChange({ ...value, match: event.target.value as MembershipEligibility['match'] })}
            >
              <option value="all">{__('Match all rules')}</option>
              <option value="any">{__('Match any rule')}</option>
            </select>
          </label>
        )}
      </div>

      {fields.length === 0 ? (
        <p className="mt-4 border border-dashed border-[var(--border-strong)] bg-[var(--surface)] p-3 text-sm text-[var(--text-secondary)]">
          {__('No eligible facts are available. Publish a supported Profile field or Member Type before adding conditions.')}
        </p>
      ) : value.rules.length === 0 ? (
        <div className="mt-4 border border-dashed border-[var(--border-strong)] bg-[var(--surface)] p-4 text-center">
          <p className="text-sm font-semibold">{__('Available to every Network member')}</p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">{__('Add a condition to limit who can take this membership.')}</p>
          <Button className="mt-3 h-11 rounded-none sm:h-9" size="sm" variant="outline" disabled={disabled} onClick={addRule}>{__('Add condition')}</Button>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {value.rules.map((rule, index) => (
            <EligibilityRule
              key={`${rule.field_key}:${index}`}
              rule={rule}
              fields={fields}
              disabled={disabled}
              onChange={(next) => onChange({
                ...value,
                rules: value.rules.map((item, ruleIndex) => ruleIndex === index ? next : item),
              })}
              onRemove={() => onChange({
                ...value,
                rules: value.rules.filter((_, ruleIndex) => ruleIndex !== index),
              })}
            />
          ))}
          <Button className="h-11 rounded-none sm:h-9" size="sm" variant="outline" disabled={disabled} onClick={addRule}>{__('Add another condition')}</Button>
        </div>
      )}
    </div>
  );
}

function EligibilityRule({ rule, fields, disabled, onChange, onRemove }: {
  rule: ConditionRule;
  fields: EligibilityField[];
  disabled: boolean;
  onChange: (rule: ConditionRule) => void;
  onRemove: () => void;
}) {
  const __ = useAdminTranslations();
  const field = fields.find((candidate) => candidate.key === rule.field_key) ?? fields[0];
  if (!field) return null;
  const operators: readonly ConditionOperator[] = field.operators.length ? field.operators : ['equals'];
  const operator: ConditionOperator = operators.includes(rule.operator) ? rule.operator : (operators[0] ?? 'equals');
  const expectsValue = !['is_empty', 'is_not_empty'].includes(operator);
  return (
    <div className="grid min-w-0 gap-2 border border-[var(--border)] bg-[var(--surface-2)] p-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
      <label className="grid min-w-0 gap-1 text-xs font-semibold">
        {__('Eligibility fact')}
        <select className="h-11 min-w-0 rounded-none border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-normal sm:h-9" disabled={disabled} value={field.key} onChange={(event) => {
          const nextField = fields.find((candidate) => candidate.key === event.target.value);
          if (nextField) onChange(newRule(nextField));
        }}>
          {fields.map((field) => <option key={field.key} value={field.key}>{__(eligibilitySourceLabel(field.source))} · {field.label}</option>)}
        </select>
      </label>
      <label className="grid min-w-0 gap-1 text-xs font-semibold">
        {__('Comparison')}
        <select className="h-11 min-w-0 rounded-none border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-normal sm:h-9" disabled={disabled} value={operator} onChange={(event) => onChange(ruleWithOperator(field, event.target.value as ConditionOperator))}>
          {operators.map((candidate) => <option key={candidate} value={candidate}>{__(operatorLabel(candidate))}</option>)}
        </select>
      </label>
      {expectsValue ? (
        <label className="grid min-w-0 gap-1 text-xs font-semibold">
          {__('Value')}
          <EligibilityValueInput field={field} operator={operator} value={rule.value} disabled={disabled} onChange={(nextValue) => onChange({ field_key: field.key, operator, value: nextValue })} />
        </label>
      ) : <span className="hidden md:block" />}
      <Button className="h-11 rounded-none text-[var(--danger)] md:px-2 sm:h-9" size="sm" variant="ghost" disabled={disabled} onClick={onRemove}>{__('Remove')}</Button>
    </div>
  );
}

function EligibilityValueInput({ field, operator, value, disabled, onChange }: {
  field: EligibilityField;
  operator: ConditionOperator;
  value: FieldValue | undefined;
  disabled: boolean;
  onChange: (value: FieldValue) => void;
}) {
  const __ = useAdminTranslations();
  if (field.choices.length && (operator === 'in' || operator === 'not_in')) {
    const selected = Array.isArray(value) ? value.map(String) : [];
    return (
      <select
        multiple
        className="min-h-24 min-w-0 rounded-none border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1 font-normal"
        disabled={disabled}
        value={selected}
        onChange={(event) => onChange([...event.currentTarget.selectedOptions].map((option) => option.value))}
      >
        {field.choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
      </select>
    );
  }
  if (field.choices.length) {
    return (
      <select className="h-11 min-w-0 rounded-none border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-normal sm:h-9" disabled={disabled} value={conditionValue(value)} onChange={(event) => onChange(event.target.value)}>
        <option value="">{__('Select a value')}</option>
        {field.choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
      </select>
    );
  }
  if (field.valueKind === 'boolean') {
    return (
      <select className="h-11 min-w-0 rounded-none border border-[var(--border-strong)] bg-[var(--surface)] px-2 font-normal sm:h-9" disabled={disabled} value={String(value ?? false)} onChange={(event) => onChange(event.target.value === 'true')}>
        <option value="true">{__('True')}</option>
        <option value="false">{__('False')}</option>
      </select>
    );
  }
  if (field.valueKind === 'integer' || field.valueKind === 'decimal') {
    return (
      <Input
        className="h-11 min-w-0 rounded-none bg-[var(--surface)] font-normal sm:h-9"
        disabled={disabled}
        inputMode={field.valueKind === 'integer' ? 'numeric' : 'decimal'}
        step={field.valueKind === 'integer' ? 1 : 'any'}
        type="number"
        value={conditionValue(value)}
        onChange={(event) => onChange(event.target.value === '' ? '' : Number(event.target.value))}
      />
    );
  }
  if (field.valueKind === 'timestamp') {
    return (
      <Input
        className="h-11 min-w-0 rounded-none bg-[var(--surface)] font-normal sm:h-9"
        disabled={disabled}
        type="datetime-local"
        value={timestampInputValue(value)}
        onChange={(event) => onChange(event.target.value ? new Date(event.target.value).toISOString() : '')}
      />
    );
  }
  return (
    <Input
      className="h-11 min-w-0 rounded-none bg-[var(--surface)] font-normal sm:h-9"
      disabled={disabled}
      value={conditionValue(value)}
      onChange={(event) => onChange(parseTextValue(operator, event.target.value))}
    />
  );
}

function operatorLabel(operator: ConditionOperator): string {
  return operator.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase());
}

function conditionValue(value: FieldValue | undefined): string {
  return Array.isArray(value) ? value.join(', ') : String(value ?? '');
}

function parseTextValue(operator: ConditionOperator, value: string): FieldValue {
  if (operator === 'in' || operator === 'not_in') {
    return value.split(',').map((item) => item.trim()).filter(Boolean);
  }
  return value;
}

function newRule(field: EligibilityField): ConditionRule {
  return ruleWithOperator(field, field.operators[0] ?? 'equals');
}

function ruleWithOperator(field: EligibilityField, operator: ConditionOperator): ConditionRule {
  if (operator === 'is_empty' || operator === 'is_not_empty') {
    return { field_key: field.key, operator };
  }
  const value: FieldValue = operator === 'in' || operator === 'not_in'
    ? []
    : field.choices[0]?.value ?? (field.valueKind === 'boolean' ? false : '');
  return { field_key: field.key, operator, value };
}

function timestampInputValue(value: FieldValue | undefined): string {
  if (typeof value !== 'string' || !value) return '';
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return '';
  const offset = parsed.getTimezoneOffset() * 60_000;
  return new Date(parsed.getTime() - offset).toISOString().slice(0, 16);
}

function eligibilitySourceLabel(source: EligibilityField['source']): string {
  return {
    profile: 'Profile',
    member_type: 'Member Type',
    base_role: 'Base Role',
  }[source];
}
