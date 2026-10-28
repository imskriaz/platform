import * as React from 'react';
import { compareNumericValues, fieldSubmissionLimits, fieldMaskInputMode, normalizeFieldMaskValue, type FieldDefinition, type FieldValue } from '@platform/field';
import { useFieldTranslation } from './field-translation';
import type { FormThemeAdapter } from './form-adapters';
import type { ResolvedFormField } from './form-runtime';

export type FormOption = Readonly<{ label: string; value: string }>;

export type FormControlRendererProps = {
  adapter: FormThemeAdapter;
  controlId: string;
  describedBy?: string;
  disabled: boolean;
  field: FieldDefinition;
  invalid: boolean;
  labelledBy: string;
  name: string;
  options: readonly FormOption[];
  resolved: ResolvedFormField;
  onChange: (value: FieldValue) => void;
  onFilesChange?: (files: FileList | null) => void;
};

export type FormControlRenderer = React.ComponentType<FormControlRendererProps>;
export type FormControlRegistry = Readonly<Record<string, FormControlRenderer>>;

function ScalarInputControl({
  adapter,
  controlId,
  describedBy,
  disabled,
  field,
  invalid,
  labelledBy,
  name,
  resolved,
  onChange,
}: FormControlRendererProps) {
  const type = inputType(field, resolved);
  return (
    <input
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      aria-labelledby={labelledBy}
      className={adapter.controlClassName}
      data-input-mask={resolved.input.mask || undefined}
      disabled={disabled}
      id={controlId}
      inputMode={fieldMaskInputMode(resolved.input.mask) ?? inputMode(field)}
      name={name}
      min={field.field_type === 'month' ? fieldSubmissionLimits.monthMinimum : undefined}
      max={field.field_type === 'month' ? fieldSubmissionLimits.monthMaximum : undefined}
      step={field.field_type === 'number' && field.value_kind === 'decimal' ? 'any' : undefined}
      placeholder={resolved.general.placeholder || undefined}
      readOnly={resolved.readOnly}
      required={resolved.required}
      type={type}
      value={inputValue(resolved.value)}
      onChange={(event) => {
        const value = readInputValue(event.currentTarget, field);
        if (resolved.input.mask && !['currency', 'percentage'].includes(resolved.input.mask) && typeof value === 'string' && value) {
          try { onChange(normalizeFieldMaskValue(resolved.input.mask, value, false)); return; } catch { /* Preserve invalid input for correction and server validation. */ }
        }
        onChange(value);
      }}
    />
  );
}

function TextareaControl({
  adapter,
  controlId,
  describedBy,
  disabled,
  invalid,
  labelledBy,
  name,
  resolved,
  onChange,
}: FormControlRendererProps) {
  return (
    <textarea
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      aria-labelledby={labelledBy}
      className={adapter.controlClassName}
      disabled={disabled}
      id={controlId}
      name={name}
      placeholder={resolved.general.placeholder || undefined}
      readOnly={resolved.readOnly}
      required={resolved.required}
      rows={resolved.general.size === 'large' ? 8 : resolved.general.size === 'small' ? 3 : 5}
      value={inputValue(resolved.value)}
      onChange={(event) => onChange(event.currentTarget.value)}
    />
  );
}

function SelectControl({
  adapter,
  controlId,
  describedBy,
  disabled,
  invalid,
  labelledBy,
  name,
  options,
  resolved,
  onChange,
}: FormControlRendererProps) {
  const translate = useFieldTranslation();
  return (
    <select
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      aria-labelledby={labelledBy}
      className={adapter.controlClassName}
      disabled={disabled || resolved.readOnly}
      id={controlId}
      name={name}
      required={resolved.required}
      value={inputValue(resolved.value)}
      onChange={(event) => onChange(event.currentTarget.value)}
    >
      <option value="">{resolved.general.placeholder || translate('Select an option')}</option>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  );
}

function RadioControl(properties: FormControlRendererProps) {
  const { adapter, controlId, describedBy, disabled, invalid, labelledBy, name, options, resolved, onChange } = properties;
  return (
    <div
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      aria-labelledby={labelledBy}
      className={adapter.choiceGroupClassName}
      id={controlId}
      role="radiogroup"
    >
      {options.map((option, index) => (
        <label className={adapter.choiceClassName} key={option.value}>
          <input
            checked={resolved.value === option.value}
            disabled={disabled || resolved.readOnly}
            name={name}
            required={resolved.required && index === 0}
            type="radio"
            value={option.value}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  );
}

function CheckboxControl(properties: FormControlRendererProps) {
  const { adapter, controlId, describedBy, disabled, invalid, labelledBy, name, options, resolved, onChange } = properties;
  if (options.length === 0) {
    return (
      <label className={adapter.choiceClassName}>
        <input
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          aria-labelledby={labelledBy}
          checked={resolved.value === true}
          disabled={disabled || resolved.readOnly}
          id={controlId}
          name={name}
          required={resolved.required}
          type="checkbox"
          onChange={(event) => onChange(event.currentTarget.checked)}
        />
      </label>
    );
  }
  const selected = Array.isArray(resolved.value) ? resolved.value.map(String) : [];
  return (
    <div
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      aria-labelledby={labelledBy}
      className={adapter.choiceGroupClassName}
      id={controlId}
      role="group"
    >
      {options.map((option, index) => (
        <label className={adapter.choiceClassName} key={option.value}>
          <input
            checked={selected.includes(option.value)}
            disabled={disabled || resolved.readOnly || !selected.includes(option.value) && selected.length >= fieldSubmissionLimits.checkboxValues}
            name={name}
            required={resolved.required && selected.length === 0 && index === 0}
            type="checkbox"
            value={option.value}
            onChange={(event) => onChange(event.currentTarget.checked
              ? [...selected, option.value]
              : selected.filter((value) => value !== option.value))}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  );
}

function ToggleControl(properties: FormControlRendererProps) {
  const translate = useFieldTranslation();
  const { adapter, controlId, describedBy, disabled, invalid, labelledBy, name, resolved, onChange } = properties;
  return (
    <button
      aria-checked={resolved.value === true}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      aria-labelledby={labelledBy}
      className={adapter.controlClassName}
      disabled={disabled || resolved.readOnly}
      id={controlId}
      name={name}
      role="switch"
      type="button"
      onClick={() => onChange(resolved.value !== true)}
    >
      {translate(resolved.value === true ? 'On' : 'Off')}
    </button>
  );
}

function SearchableMultiselectControl(properties: FormControlRendererProps) {
  const { adapter, controlId, describedBy, disabled, invalid, labelledBy, name, options, resolved, onChange } = properties;
  const translate = useFieldTranslation();
  const [query, setQuery] = React.useState('');
  React.useEffect(() => setQuery(''), [properties.field.key]);
  const selected = Array.isArray(resolved.value) ? resolved.value.map(String) : [];
  const filter = query.normalize('NFC').trim().toLowerCase();
  const visible = options.filter((option) => !filter || option.label.normalize('NFC').toLowerCase().includes(filter));
  const locked = disabled || resolved.readOnly;
  return <details className={adapter.choiceGroupClassName} onKeyDown={(event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.currentTarget.open = false;
    event.currentTarget.querySelector('summary')?.focus();
  }}>
    <summary className={adapter.controlClassName} aria-describedby={describedBy} aria-invalid={invalid || undefined} aria-labelledby={labelledBy}>
      {selected.length ? translate('{count} selected').replace('{count}', String(selected.length)) : resolved.general.placeholder || translate('Select options')}
    </summary>
    <input id={controlId} className={adapter.controlClassName} type="search" aria-label={translate('Search options')} aria-controls={`${controlId}-options`} aria-describedby={describedBy} aria-invalid={invalid || undefined} disabled={locked} maxLength={160} value={query}
      ref={(input) => input?.setCustomValidity(resolved.required && selected.length === 0 ? translate('Choose at least one option') : '')}
      onInvalid={(event) => { const details = event.currentTarget.closest('details'); if (details) details.open = true; }}
      onChange={(event) => setQuery(event.currentTarget.value)} />
    <div id={`${controlId}-options`} className={adapter.choiceGroupClassName + ' overflow-y-auto'} style={{ maxHeight: 'min(50vh, calc(var(--site-control-height, 2.5rem) * 6))' }} role="group" aria-labelledby={labelledBy} aria-describedby={describedBy} aria-invalid={invalid || undefined}>
      {visible.map((option) => <label key={option.value} className={adapter.choiceClassName}>
        <input type="checkbox" name={name} value={option.value} checked={selected.includes(option.value)} disabled={locked || !selected.includes(option.value) && selected.length >= fieldSubmissionLimits.checkboxValues} onChange={(event) => onChange(event.currentTarget.checked ? [...selected, option.value] : selected.filter((value) => value !== option.value))} />
        <span>{option.label}</span>
      </label>)}
      {!visible.length && <p role="status">{translate('No matching options')}</p>}
    </div>
    {query && <button type="button" className={adapter.controlClassName} disabled={locked} onClick={() => setQuery('')}>{translate('Clear search')}</button>}
    <p className="sr-only" role="status" aria-live="polite">{translate('{count} selected').replace('{count}', String(selected.length))}</p>
  </details>;
}

function FileControl({
  adapter,
  controlId,
  describedBy,
  disabled,
  invalid,
  labelledBy,
  name,
  resolved,
  onFilesChange,
}: FormControlRendererProps) {
  return (
    <input
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      aria-labelledby={labelledBy}
      className={adapter.controlClassName}
      disabled={disabled || resolved.readOnly || onFilesChange === undefined}
      id={controlId}
      name={name}
      required={resolved.required}
      type="file"
      onChange={(event) => onFilesChange?.(event.currentTarget.files)}
    />
  );
}

function HiddenControl({ name, resolved }: FormControlRendererProps) {
  return <input name={name} type="hidden" value={inputValue(resolved.value)} readOnly />;
}

export const coreFormControlRegistry: FormControlRegistry = Object.freeze({
  text_input: ScalarInputControl,
  email_input: ScalarInputControl,
  phone_input: ScalarInputControl,
  url_input: ScalarInputControl,
  password_input: ScalarInputControl,
  number_input: ScalarInputControl,
  date_picker: ScalarInputControl,
  month_picker: ScalarInputControl,
  datetime_picker: ScalarInputControl,
  textarea: TextareaControl,
  select: SelectControl,
  radio_group: RadioControl,
  checkbox_group: CheckboxControl,
  searchable_multiselect: SearchableMultiselectControl,
  toggle: ToggleControl,
  file_upload: FileControl,
  hidden: HiddenControl,
});

export function fieldOptions(field: FieldDefinition): readonly FormOption[] {
  return field.options?.enabled === false || !['custom', 'entries'].includes(field.options?.type ?? '') ? [] : field.options?.entries ?? [];
}

function inputType(field: FieldDefinition, resolved: ResolvedFormField): React.HTMLInputTypeAttribute {
  if (resolved.input.password || field.field_type === 'password') return 'password';
  if (field.field_type === 'phone') return 'tel';
  if (field.field_type === 'datetime') return 'datetime-local';
  if (['text', 'email', 'url', 'number', 'date', 'month'].includes(field.field_type)) return field.field_type;
  return 'text';
}

function inputMode(field: FieldDefinition): React.HTMLAttributes<HTMLInputElement>['inputMode'] {
  if (field.field_type === 'email') return 'email';
  if (field.field_type === 'phone') return 'tel';
  if (field.field_type === 'url') return 'url';
  if (field.field_type === 'number') return 'decimal';
  return undefined;
}

function inputValue(value: FieldValue | undefined): string | number {
  if (value === undefined || value === null || typeof value === 'boolean') return '';
  return Array.isArray(value) ? value.map(String).join(', ') : value;
}

function readInputValue(input: HTMLInputElement, field: FieldDefinition): FieldValue {
  if (field.field_type !== 'number') return input.value;
  if (input.value === '') return null;
  const value = input.valueAsNumber;
  const lossless = Number.isFinite(value) && (field.value_kind !== 'integer' || Number.isSafeInteger(value)) && compareNumericValues(input.value, value) === 0;
  return lossless ? value : input.value;
}
