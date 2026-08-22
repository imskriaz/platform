import * as React from 'react';
import type { FieldDefinition, FieldValue } from '@alumnicommons/field-engine';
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
      inputMode={inputMode(field)}
      name={name}
      placeholder={resolved.general.placeholder || undefined}
      readOnly={resolved.readOnly}
      required={resolved.required}
      type={type}
      value={inputValue(resolved.value)}
      onChange={(event) => onChange(readInputValue(event.currentTarget, field))}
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
      <option value="">{resolved.general.placeholder || 'Select an option'}</option>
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
      {options.map((option) => (
        <label className={adapter.choiceClassName} key={option.value}>
          <input
            checked={selected.includes(option.value)}
            disabled={disabled || resolved.readOnly}
            name={name}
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
      {resolved.value === true ? 'On' : 'Off'}
    </button>
  );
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
  datetime_picker: ScalarInputControl,
  textarea: TextareaControl,
  select: SelectControl,
  radio_group: RadioControl,
  checkbox_group: CheckboxControl,
  toggle: ToggleControl,
  file_upload: FileControl,
  hidden: HiddenControl,
});

export function fieldOptions(field: FieldDefinition): readonly FormOption[] {
  return field.options?.entries ?? [];
}

function inputType(field: FieldDefinition, resolved: ResolvedFormField): React.HTMLInputTypeAttribute {
  if (resolved.input.password || field.field_type === 'password') return 'password';
  if (field.field_type === 'phone') return 'tel';
  if (field.field_type === 'datetime') return 'datetime-local';
  if (['text', 'email', 'url', 'number', 'date'].includes(field.field_type)) return field.field_type;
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
  return Number.isFinite(value) ? value : null;
}
