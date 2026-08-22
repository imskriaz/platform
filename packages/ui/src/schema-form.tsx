'use client';

import * as React from 'react';
import type {
  FieldDefinition,
  FieldGroupDefinition,
  FieldSchemaDefinition,
  FieldValue,
  FieldValueMap,
} from '@alumnicommons/field-engine';
import {
  adminFormAdapter,
  coreFormAdapter,
  publicFormAdapter,
  type FormThemeAdapter,
} from './form-adapters';
import {
  coreFormControlRegistry,
  fieldOptions,
  type FormControlRegistry,
  type FormControlRenderer,
  type FormOption,
} from './form-controls';
import {
  displayFieldValue,
  emptyFormAudience,
  errorMessages,
  resolveFormField,
  type FormAudience,
  type FormFieldErrors,
  type FormMode,
  type FormPlacement,
  type ResolvedFormField,
} from './form-runtime';

type SiteFormThemeContextValue = {
  adapter: FormThemeAdapter;
  controls: FormControlRegistry;
};

const SiteFormThemeContext = React.createContext<SiteFormThemeContextValue>({
  adapter: publicFormAdapter,
  controls: coreFormControlRegistry,
});

export function SiteFormThemeProvider({
  adapter,
  children,
  controls = {},
}: {
  adapter: FormThemeAdapter;
  children: React.ReactNode;
  controls?: FormControlRegistry;
}) {
  const parent = React.useContext(SiteFormThemeContext);
  const value = React.useMemo<SiteFormThemeContextValue>(() => ({
    adapter,
    controls: Object.freeze({ ...parent.controls, ...controls }),
  }), [adapter, controls, parent.controls]);
  return <SiteFormThemeContext.Provider value={value}>{children}</SiteFormThemeContext.Provider>;
}

export type SchemaFormProps = {
  schema: FieldSchemaDefinition;
  values: FieldValueMap;
  actions?: React.ReactNode;
  audience?: FormAudience;
  controls?: FormControlRegistry;
  disabled?: boolean;
  errors?: FormFieldErrors;
  mode?: FormMode;
  options?: Readonly<Record<string, readonly FormOption[] | undefined>>;
  pending?: boolean;
  placement?: FormPlacement;
  onFilesChange?: (fieldKey: string, files: FileList | null) => void;
  onSubmit?: (values: FieldValueMap, event: React.FormEvent<HTMLFormElement>) => void;
  onValuesChange?: (values: FieldValueMap, changedFieldKey: string) => void;
};

export function SchemaForm(properties: SchemaFormProps) {
  const theme = React.useContext(SiteFormThemeContext);
  return <SchemaFormWithAdapter {...properties} adapter={theme.adapter} inheritedControls={theme.controls} />;
}

export function CoreSchemaForm(properties: SchemaFormProps) {
  return <SchemaFormWithAdapter {...properties} adapter={coreFormAdapter} inheritedControls={coreFormControlRegistry} />;
}

export function AdminSchemaForm(properties: SchemaFormProps) {
  return <SchemaFormWithAdapter {...properties} adapter={adminFormAdapter} inheritedControls={coreFormControlRegistry} />;
}

export type FormControlProps = {
  field: FieldDefinition;
  value: FieldValue | undefined;
  audience?: FormAudience;
  controls?: FormControlRegistry;
  disabled?: boolean;
  error?: FormFieldErrors[string];
  mode?: FormMode;
  name?: string;
  options?: readonly FormOption[];
  values?: FieldValueMap;
  onChange: (value: FieldValue) => void;
  onFilesChange?: (files: FileList | null) => void;
};

export function FormControl(properties: FormControlProps) {
  const theme = React.useContext(SiteFormThemeContext);
  return <FormControlWithAdapter {...properties} adapter={theme.adapter} inheritedControls={theme.controls} />;
}

export function CoreFormControl(properties: FormControlProps) {
  return <FormControlWithAdapter {...properties} adapter={coreFormAdapter} inheritedControls={coreFormControlRegistry} />;
}

export function AdminFormControl(properties: FormControlProps) {
  return <FormControlWithAdapter {...properties} adapter={adminFormAdapter} inheritedControls={coreFormControlRegistry} />;
}

function SchemaFormWithAdapter({
  actions,
  adapter,
  audience = emptyFormAudience,
  controls = {},
  disabled = false,
  errors = {},
  inheritedControls,
  mode = 'edit',
  onFilesChange,
  onSubmit,
  onValuesChange,
  options = {},
  pending = false,
  placement = 'page',
  schema,
  values,
}: SchemaFormProps & { adapter: FormThemeAdapter; inheritedControls: FormControlRegistry }) {
  const instanceId = sanitizeId(React.useId());
  const registry = React.useMemo<FormControlRegistry>(
    () => Object.freeze({ ...coreFormControlRegistry, ...inheritedControls, ...controls }),
    [controls, inheritedControls],
  );
  const unsupported = containsUnsupportedField(schema.groups, values, mode, audience, registry);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || pending || unsupported) return;
    onSubmit?.(values, event);
  }

  return (
    <adapter.Root mode={mode} pending={pending} placement={placement} onSubmit={submit}>
      {ordered(schema.groups).map((group) => (
        <FormGroup
          adapter={adapter}
          audience={audience}
          controls={registry}
          depth={0}
          disabled={disabled || pending}
          errors={errors}
          group={group}
          instanceId={instanceId}
          key={group.key}
          mode={mode}
          options={options}
          values={values}
          onFilesChange={onFilesChange}
          onValueChange={(fieldKey, value) => {
            onValuesChange?.({ ...values, [fieldKey]: value }, fieldKey);
          }}
        />
      ))}
      {actions && <adapter.Actions>{actions}</adapter.Actions>}
    </adapter.Root>
  );
}

function FormGroup({
  adapter,
  audience,
  controls,
  depth,
  disabled,
  errors,
  group,
  instanceId,
  mode,
  onFilesChange,
  onValueChange,
  options,
  values,
}: {
  adapter: FormThemeAdapter;
  audience: FormAudience;
  controls: FormControlRegistry;
  depth: number;
  disabled: boolean;
  errors: FormFieldErrors;
  group: FieldGroupDefinition;
  instanceId: string;
  mode: FormMode;
  options: Readonly<Record<string, readonly FormOption[] | undefined>>;
  values: FieldValueMap;
  onFilesChange?: (fieldKey: string, files: FileList | null) => void;
  onValueChange: (fieldKey: string, value: FieldValue) => void;
}) {
  if (!groupHasVisibleField(group, values, mode, audience)) return null;
  const groupHeadingId = `${instanceId}-group-${group.key}`;
  const stepHeadingId = `${instanceId}-step-${group.step?.key ?? group.key}`;
  const content = (
    <adapter.Group
      depth={depth}
      group={group}
      headingId={groupHeadingId}
      labelledBy={group.step ? stepHeadingId : undefined}
    >
      {ordered(group.fields).map((field) => (
        <RenderedFormControl
          adapter={adapter}
          audience={audience}
          controls={controls}
          disabled={disabled}
          error={errors[field.key]}
          field={field}
          instanceId={instanceId}
          key={field.key}
          mode={mode}
          name={field.key}
          options={options[field.key] ?? fieldOptions(field)}
          values={values}
          onChange={(value) => onValueChange(field.key, value)}
          onFilesChange={onFilesChange ? (files) => onFilesChange(field.key, files) : undefined}
        />
      ))}
      {ordered(group.groups).map((nested) => (
        <FormGroup
          adapter={adapter}
          audience={audience}
          controls={controls}
          depth={depth + 1}
          disabled={disabled}
          errors={errors}
          group={nested}
          instanceId={instanceId}
          key={nested.key}
          mode={mode}
          options={options}
          values={values}
          onFilesChange={onFilesChange}
          onValueChange={onValueChange}
        />
      ))}
    </adapter.Group>
  );

  return group.step
    ? <adapter.Step group={group} headingId={stepHeadingId}>{content}</adapter.Step>
    : content;
}

function FormControlWithAdapter({
  adapter,
  audience = emptyFormAudience,
  controls = {},
  disabled = false,
  error,
  field,
  inheritedControls,
  mode = 'edit',
  name = field.key,
  onChange,
  onFilesChange,
  options = fieldOptions(field),
  value,
  values = { [field.key]: value },
}: FormControlProps & { adapter: FormThemeAdapter; inheritedControls: FormControlRegistry }) {
  const instanceId = sanitizeId(React.useId());
  const registry = React.useMemo<FormControlRegistry>(
    () => Object.freeze({ ...coreFormControlRegistry, ...inheritedControls, ...controls }),
    [controls, inheritedControls],
  );
  return (
    <RenderedFormControl
      adapter={adapter}
      audience={audience}
      controls={registry}
      disabled={disabled}
      error={error}
      field={field}
      instanceId={instanceId}
      mode={mode}
      name={name}
      options={options}
      values={{ ...values, [field.key]: value }}
      onChange={onChange}
      onFilesChange={onFilesChange}
    />
  );
}

function RenderedFormControl({
  adapter,
  audience,
  controls,
  disabled,
  error,
  field,
  instanceId,
  mode,
  name,
  onChange,
  onFilesChange,
  options,
  values,
}: {
  adapter: FormThemeAdapter;
  audience: FormAudience;
  controls: FormControlRegistry;
  disabled: boolean;
  error: FormFieldErrors[string];
  field: FieldDefinition;
  instanceId: string;
  mode: FormMode;
  name: string;
  options: readonly FormOption[];
  values: FieldValueMap;
  onChange: (value: FieldValue) => void;
  onFilesChange?: (files: FileList | null) => void;
}) {
  const resolved = resolveFormField(field, values, mode, audience);
  if (resolved.hidden) return null;
  const Renderer = controls[resolved.general.render_type];
  const controlId = `${instanceId}-field-${field.key}`;
  if (field.field_type === 'hidden' && Renderer) {
    return (
      <Renderer
        adapter={adapter}
        controlId={controlId}
        disabled={disabled}
        field={field}
        invalid={false}
        labelledBy={`${controlId}-label`}
        name={name}
        options={options}
        resolved={resolved}
        onChange={onChange}
        onFilesChange={onFilesChange}
      />
    );
  }
  const messages = errorMessages(error);
  const descriptionId = resolved.general.description ? `${controlId}-description` : undefined;
  const errorIds = messages.map((_, index) => `${controlId}-error-${index}`);
  const describedBy = [descriptionId, ...errorIds].filter(Boolean).join(' ') || undefined;
  const labelId = `${controlId}-label`;

  return (
    <adapter.Field controlId={controlId} field={field} resolved={resolved}>
      <adapter.Label
        controlId={controlId}
        hidden={resolved.general.label_visibility === 'hidden'}
        id={labelId}
        required={resolved.required}
      >
        {resolved.general.label}
      </adapter.Label>
      {descriptionId && resolved.general.description_placement === 'before' && (
        <adapter.Description id={descriptionId}>{resolved.general.description}</adapter.Description>
      )}
      {!Renderer ? (
        <adapter.Unsupported fieldLabel={resolved.general.label} renderType={resolved.general.render_type} />
      ) : mode === 'read' || resolved.redacted ? (
        <adapter.ReadValue redacted={resolved.redacted}>
          {resolved.redacted ? 'Redacted' : displayFieldValue(resolved.value)}
        </adapter.ReadValue>
      ) : (
        <Renderer
          adapter={adapter}
          controlId={controlId}
          describedBy={describedBy}
          disabled={disabled}
          field={field}
          invalid={messages.length > 0}
          labelledBy={labelId}
          name={name}
          options={options}
          resolved={resolved}
          onChange={onChange}
          onFilesChange={onFilesChange}
        />
      )}
      {descriptionId && resolved.general.description_placement === 'after' && (
        <adapter.Description id={descriptionId}>{resolved.general.description}</adapter.Description>
      )}
      {messages.map((message, index) => (
        <adapter.Error id={errorIds[index] ?? `${controlId}-error`} key={`${message}-${index}`}>
          {message}
        </adapter.Error>
      ))}
    </adapter.Field>
  );
}

function containsUnsupportedField(
  groups: readonly FieldGroupDefinition[],
  values: FieldValueMap,
  mode: FormMode,
  audience: FormAudience,
  controls: FormControlRegistry,
): boolean {
  return groups.some((group) => group.fields.some((field) => {
    const resolved = resolveFormField(field, values, mode, audience);
    return !resolved.hidden && controls[resolved.general.render_type] === undefined;
  }) || containsUnsupportedField(group.groups, values, mode, audience, controls));
}

function groupHasVisibleField(
  group: FieldGroupDefinition,
  values: FieldValueMap,
  mode: FormMode,
  audience: FormAudience,
): boolean {
  return group.fields.some((field) => !resolveFormField(field, values, mode, audience).hidden)
    || group.groups.some((nested) => groupHasVisibleField(nested, values, mode, audience));
}

function ordered<T extends { sort_order: number }>(values: readonly T[]): T[] {
  return [...values].sort((left, right) => left.sort_order - right.sort_order);
}

function sanitizeId(value: string): string {
  return `form-${value.replace(/[^A-Za-z0-9_-]/gu, '')}`;
}
