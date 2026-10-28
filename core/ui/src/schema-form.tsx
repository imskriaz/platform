'use client';

import { FieldSourceContext, FieldSourceControl, type ResolveFieldSource } from './field-source-control.tsx';
import { applyFieldSourceValues } from './field-source-model.ts';
import { createFieldSourceQueue } from './field-source-queue.ts';

import * as React from 'react';
import { FieldTranslationContext, formatFieldMessage, useFieldTranslation } from './field-translation';
import {
  fieldConditionValueKinds,
  resolveEffectiveFieldState,
  flattenFields,
  defaultValueForField,
  type FieldDefinition,
  type FieldGroupDefinition,
  type FieldSchemaDefinition,
  type FieldValue,
  type FieldValueMap,
  type FieldConditionValueKinds,
} from '@platform/field';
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
import {
  valuesForOccurrence,
  encodeFieldValueKey,
  decodeFieldValueKey,
  fieldOccurrenceScope,
  groupOccurrenceScope,
  reconcileFormOccurrences,
  removeOccurrenceScopes,
  removeOccurrenceValues,
  type FormOccurrenceState,
} from './form-occurrences';
import { projectFormInputBindings, type FormInputBinding } from './form-input-bindings';
export { projectFormInputBindings, type FormInputBinding } from './form-input-bindings';

type SiteFormThemeContextValue = {
  adapter: FormThemeAdapter;
  controls: FormControlRegistry;
};

const SiteFormThemeContext = React.createContext<SiteFormThemeContextValue>({
  adapter: publicFormAdapter,
  controls: coreFormControlRegistry,
});
const ReadOnlyFormValuesContext = React.createContext<readonly string[]>([]);

export function SiteFormThemeProvider({
  adapter,
  children,
  controls = {},
  translate,
}: {
  adapter: FormThemeAdapter;
  children: React.ReactNode;
  controls?: FormControlRegistry;
  translate?: (message: string) => string;
}) {
  const parent = React.useContext(SiteFormThemeContext);
  const parentTranslate = useFieldTranslation();
  const value = React.useMemo<SiteFormThemeContextValue>(() => ({
    adapter,
    controls: Object.freeze({ ...parent.controls, ...controls }),
  }), [adapter, controls, parent.controls]);
  return <SiteFormThemeContext.Provider value={value}><FieldTranslationContext.Provider value={translate ?? parentTranslate}>{children}</FieldTranslationContext.Provider></SiteFormThemeContext.Provider>;
}

export type SchemaFormProps = {
  translate?: (message: string) => string;
  schema: FieldSchemaDefinition;
  inputBindings?: readonly FormInputBinding[];
  values: FieldValueMap;
  readOnlyValues?: readonly string[];
  resolveSource?: ResolveFieldSource;
  sourceRevision?: string;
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
  translate?: (message: string) => string;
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
  inputBindings = [],
  translate,
  values,
  readOnlyValues = [],
  resolveSource,
  sourceRevision = schema.revision,
}: SchemaFormProps & { adapter: FormThemeAdapter; inheritedControls: FormControlRegistry }) {
  const parentTranslate = useFieldTranslation();
  const bindingSignature = JSON.stringify(inputBindings);
  const bindingProjection = React.useMemo(() => projectFormInputBindings(schema, inputBindings), [schema, bindingSignature]);
  const conditionKinds = React.useMemo(() => fieldConditionValueKinds(flattenFields(schema.groups)), [schema]);
  const boundAdapter = React.useMemo<FormThemeAdapter>(() => ({ ...adapter, Field: function BoundField(properties) {
    const clientId = bindingProjection.byField.get(properties.field.key);
    return clientId ? <div className="contents" data-form-input-block={clientId}><adapter.Field {...properties} /></div> : <adapter.Field {...properties} />;
  } }), [adapter, bindingProjection]);
  const instanceId = sanitizeId(React.useId());
  const [currentPageKey, setCurrentPageKey] = React.useState('');
  const [occurrences, setOccurrences] = React.useState<FormOccurrenceState>(() => (
    reconcileFormOccurrences(schema, {}, values, undefined, mode === 'edit')
  ));
  const registry = React.useMemo<FormControlRegistry>(
    () => Object.freeze({ ...coreFormControlRegistry, ...inheritedControls, ...controls }),
    [controls, inheritedControls],
  );
  const effectiveValues = materializeDefaultValues(schema.groups, occurrences, values);
  const sourceState = React.useRef({ schema, sourceRevision, effectiveValues, readOnlyValues, onValuesChange, disabled: disabled || pending, audience });
  sourceState.current = { schema, sourceRevision, effectiveValues, readOnlyValues, onValuesChange, disabled: disabled || pending, audience };
  const sourceResolver = React.useRef(resolveSource); sourceResolver.current = resolveSource;
  const sourceQueue = React.useMemo(() => createFieldSourceQueue((input, signal) => {
    if (!sourceResolver.current) return Promise.reject(new Error('The source is unavailable.'));
    return sourceResolver.current(input, signal);
  }), [schema, sourceRevision]);
  const sourceContext = resolveSource ? {
    schema, revision: sourceRevision, values: effectiveValues, resolve: sourceQueue,
    apply(field: FieldDefinition, name: string, result: import('@platform/field').FieldSourceQueryResult, purpose: import('@platform/field').FieldSourcePurpose) {
      const current = sourceState.current;
      if (current.disabled || current.schema !== schema || current.sourceRevision !== result.revision || !current.onValuesChange) return false;
      let declined = false;
      const next = applyFieldSourceValues(current.schema, field, decodeFieldValueKey(name).occurrencePath, current.effectiveValues,
        result, purpose, current.audience, current.readOnlyValues,
        () => { const accepted = window.confirm((translate ?? parentTranslate)('Replace the existing values in these fields?')); declined = !accepted; return accepted; });
      if (!next) return declined;
      current.onValuesChange(next, name);
      return true;
    },
  } : undefined;
  const unsupported = containsUnsupportedOccurrence(schema.groups, occurrences, effectiveValues, mode, audience, registry, conditionKinds);
  const visibleGroups = ordered(bindingProjection.groups).filter((group) => (
    groupHasVisibleOccurrence(group, [group.key], [], occurrences, effectiveValues, mode, audience, conditionKinds)
  ));
  const pages = mode === 'edit' && visibleGroups.length > 1 && visibleGroups.every((group) => group.step)
    ? visibleGroups
    : [];
  const currentPageIndex = Math.max(0, pages.findIndex((group) => group.key === currentPageKey));
  const renderedGroups = pages.length > 0 ? [pages[currentPageIndex]!] : visibleGroups;

  React.useEffect(() => {
    if (pages.length === 0) {
      if (currentPageKey) setCurrentPageKey('');
      return;
    }
    if (!pages.some((page) => page.key === currentPageKey)) setCurrentPageKey(pages[0]!.key);
  }, [currentPageKey, pages]);

  React.useEffect(() => {
    setOccurrences((current) => reconcileFormOccurrences(
      schema,
      current,
      values,
      () => crypto.randomUUID(),
      mode === 'edit',
    ));
  }, [mode, schema, values]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || pending || unsupported || !bindingProjection.valid) return;
    if (pages.length > 0 && currentPageIndex < pages.length - 1) {
      if (validateVisiblePage(instanceId, pages[currentPageIndex]!)) {
        changePage(pages[currentPageIndex + 1]!);
      }
      return;
    }
    onSubmit?.(effectiveValues, event);
  }

  function changePage(page: FieldGroupDefinition) {
    setCurrentPageKey(page.key);
    requestAnimationFrame(() => document.getElementById(stepHeadingId(instanceId, page))?.focus());
  }

  function changeValue(valueKey: string, value: FieldValue) {
    if (readOnlyValues.includes(valueKey)) return;
    onValuesChange?.({ ...effectiveValues, [valueKey]: value }, valueKey);
  }

  function addOccurrence(scopeKey: string, maximumItems: number) {
    const occurrenceId = crypto.randomUUID();
    setOccurrences((current) => {
      const currentIds = current[scopeKey] ?? [];
      if (currentIds.length >= maximumItems) return current;
      return { ...current, [scopeKey]: [...currentIds, occurrenceId] };
    });
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-repeat-occurrence="${occurrenceId}"] input, [data-repeat-occurrence="${occurrenceId}"] select, [data-repeat-occurrence="${occurrenceId}"] textarea, [data-repeat-occurrence="${occurrenceId}"] button`)?.focus();
    });
  }

  function removeOccurrence(
    scopeKey: string,
    occurrenceId: string,
    minimumItems: number,
    changedKey: string,
    focusTargetId: string,
  ) {
    const currentIds = occurrences[scopeKey] ?? [];
    if (readOnlyValues.some((key) => decodeFieldValueKey(key).occurrencePath.includes(occurrenceId))) return;
    if (currentIds.length <= minimumItems) return;
    setOccurrences((current) => ({
      ...removeOccurrenceScopes(current, occurrenceId),
      [scopeKey]: (current[scopeKey] ?? []).filter((id) => id !== occurrenceId),
    }));
    onValuesChange?.(removeOccurrenceValues(effectiveValues, occurrenceId), changedKey);
    requestAnimationFrame(() => document.getElementById(focusTargetId)?.focus());
  }

  return (
    <FieldTranslationContext.Provider value={translate ?? parentTranslate}>
    <ReadOnlyFormValuesContext.Provider value={readOnlyValues}>
    <FieldSourceContext.Provider value={sourceContext}>
    <adapter.Root mode={mode} pending={pending} placement={placement} onSubmit={submit}>
      {!bindingProjection.valid && <p role="alert">{(translate ?? parentTranslate)('Some placed Form fields are unavailable. Update the Input blocks before submitting.')}</p>}
      {renderedGroups.map((group) => (
        <FormGroup
          adapter={boundAdapter}
          kinds={conditionKinds}
          audience={audience}
          controls={registry}
          depth={0}
          disabled={disabled || pending}
          errors={errors}
          group={group}
          structurePath={[group.key]}
          occurrencePath={[]}
          occurrences={occurrences}
          instanceId={instanceId}
          key={group.key}
          mode={mode}
          options={options}
          values={effectiveValues}
          onFilesChange={onFilesChange}
          onAddOccurrence={addOccurrence}
          onRemoveOccurrence={removeOccurrence}
          onValueChange={changeValue}
        />
      ))}
      {pages.length > 0 ? (
        <FormPageNavigation
          adapter={adapter}
          currentPageIndex={currentPageIndex}
          disabled={disabled || pending}
          instanceId={instanceId}
          pages={pages}
          submitActions={actions}
          onPageChange={changePage}
        />
      ) : actions && <adapter.Actions>{actions}</adapter.Actions>}
    </adapter.Root>
    </FieldSourceContext.Provider>
    </ReadOnlyFormValuesContext.Provider>
    </FieldTranslationContext.Provider>
  );
}

function FormPageNavigation({
  adapter,
  currentPageIndex,
  disabled,
  instanceId,
  onPageChange,
  pages,
  submitActions,
}: {
  adapter: FormThemeAdapter;
  currentPageIndex: number;
  disabled: boolean;
  instanceId: string;
  onPageChange: (page: FieldGroupDefinition) => void;
  pages: readonly FieldGroupDefinition[];
  submitActions?: React.ReactNode;
}) {
  const currentPage = pages[currentPageIndex]!;
  const translate = useFieldTranslation();
  const finalPage = currentPageIndex === pages.length - 1;

  function changePage(nextIndex: number) {
    const nextPage = pages[nextIndex];
    if (!nextPage) return;
    onPageChange(nextPage);
  }

  function nextPage() {
    if (validateVisiblePage(instanceId, currentPage)) changePage(currentPageIndex + 1);
  }

  return (
    <>
      <p className="text-sm text-[var(--form-muted,var(--text-secondary,#64748b))]" role="status">
        {formatFieldMessage(translate('Page {current} of {total}'), { current: currentPageIndex + 1, total: pages.length })}
      </p>
      <adapter.Actions>
        {currentPageIndex > 0 && (
          <button
            className="min-h-11 rounded-[var(--site-control-radius)] border border-[var(--form-border,#cbd5e1)] bg-[var(--form-surface,var(--surface,#fff))] px-4 py-2 text-sm font-medium text-[var(--form-value,var(--text-primary,#0f172a))] disabled:opacity-60"
            disabled={disabled}
            type="button"
            onClick={() => changePage(currentPageIndex - 1)}
          >{translate('Previous')}</button>
        )}
        {finalPage ? submitActions : (
          <button
            className="min-h-11 rounded-[var(--site-control-radius)] bg-[var(--form-focus,#0d9488)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            disabled={disabled}
            type="button"
            onClick={nextPage}
          >{translate('Next')}</button>
        )}
      </adapter.Actions>
    </>
  );
}

function FormGroup({
  adapter,
  audience,
  controls,
  kinds,
  depth,
  disabled,
  errors,
  group,
  instanceId,
  mode,
  occurrencePath,
  occurrences,
  onFilesChange,
  onAddOccurrence,
  onRemoveOccurrence,
  onValueChange,
  options,
  structurePath,
  values,
}: {
  adapter: FormThemeAdapter;
  audience: FormAudience;
  controls: FormControlRegistry;
  kinds: FieldConditionValueKinds;
  depth: number;
  disabled: boolean;
  errors: FormFieldErrors;
  group: FieldGroupDefinition;
  instanceId: string;
  mode: FormMode;
  occurrencePath: readonly string[];
  occurrences: FormOccurrenceState;
  options: Readonly<Record<string, readonly FormOption[] | undefined>>;
  structurePath: readonly string[];
  values: FieldValueMap;
  onFilesChange?: (fieldKey: string, files: FileList | null) => void;
  onAddOccurrence: (scopeKey: string, maximumItems: number) => void;
  onRemoveOccurrence: (
    scopeKey: string,
    occurrenceId: string,
    minimumItems: number,
    changedKey: string,
    focusTargetId: string,
  ) => void;
  onValueChange: (valueKey: string, value: FieldValue) => void;
}) {
  const translate = useFieldTranslation();
  const readOnlyValues = React.useContext(ReadOnlyFormValuesContext);
  if (group.repeat) {
    const scopeKey = groupOccurrenceScope(structurePath, occurrencePath);
    const occurrenceIds = occurrences[scopeKey] ?? [];
    const canAdd = mode === 'edit' && occurrenceIds.length < group.repeat.maximum_items;
    const canRemove = mode === 'edit' && occurrenceIds.length > group.repeat.minimum_items;
    return (
      <section className="col-span-full grid gap-3" data-repeat-group={group.key}>
        <div className="flex min-h-10 items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[var(--form-heading,var(--text-primary,#0f172a))]">{group.label}</h3>
          {canAdd && (
            <button
              id={repeatAddButtonId(instanceId, scopeKey)}
              className="min-h-11 rounded-[var(--site-control-radius)] border border-[var(--form-border,#cbd5e1)] bg-[var(--form-surface,var(--surface,#fff))] px-3 py-2 text-sm font-medium text-[var(--form-value,var(--text-primary,#0f172a))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--form-focus,#0d9488)]"
              type="button"
              onClick={() => onAddOccurrence(scopeKey, group.repeat!.maximum_items)}
            >
              {formatFieldMessage(translate('Add {label}'), { label: group.label })}
            </button>
          )}
        </div>
        {occurrenceIds.length === 0 ? (
          <p className="rounded-[var(--site-card-radius)] border border-dashed border-[var(--form-border,#cbd5e1)] px-3 py-4 text-sm text-[var(--form-muted,var(--text-secondary,#64748b))]">
            {formatFieldMessage(translate('No {label} added.'), { label: group.label })}
          </p>
        ) : occurrenceIds.map((occurrenceId, index) => (
          <div
            className="grid gap-3 rounded-[var(--site-card-radius)] border border-[var(--form-border,#e2e8f0)] bg-[var(--form-surface,var(--surface,#fff))] p-3"
            data-repeat-occurrence={occurrenceId}
            key={occurrenceId}
          >
            <div className="flex min-h-10 items-center justify-between gap-3">
              <p className="text-sm font-medium text-[var(--form-heading,var(--text-primary,#0f172a))]">
                {group.label} {index + 1}
              </p>
              {canRemove && (
                <button
                  aria-label={formatFieldMessage(translate('Remove {label} {number}'), { label: group.label, number: index + 1 })}
                  className="min-h-11 rounded-[var(--site-control-radius)] px-3 py-2 text-sm font-medium text-[var(--form-error,#b91c1c)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--form-focus,#0d9488)]"
                  type="button"
                  disabled={disabled || readOnlyValues.some((key) => decodeFieldValueKey(key).occurrencePath.includes(occurrenceId))}
                  onClick={() => onRemoveOccurrence(
                    scopeKey,
                    occurrenceId,
                    group.repeat!.minimum_items,
                    group.key,
                    repeatAddButtonId(instanceId, scopeKey),
                  )}
                >
                  {translate('Remove')}
                </button>
              )}
            </div>
            <FormGroupInstance
              adapter={adapter}
              audience={audience}
              controls={controls}
              kinds={kinds}
              depth={depth}
              disabled={disabled}
              errors={errors}
              group={{ ...group, label: `${group.label} ${index + 1}`, repeat: undefined }}
              instanceId={`${instanceId}-${occurrenceId}`}
              mode={mode}
              occurrencePath={[...occurrencePath, occurrenceId]}
              occurrences={occurrences}
              options={options}
              structurePath={structurePath}
              values={values}
              onAddOccurrence={onAddOccurrence}
              onFilesChange={onFilesChange}
              onRemoveOccurrence={onRemoveOccurrence}
              onValueChange={onValueChange}
            />
          </div>
        ))}
      </section>
    );
  }
  if (!groupHasVisibleField(group, valuesForOccurrence(values, occurrencePath), mode, audience, kinds)) return null;
  return (
    <FormGroupInstance
      adapter={adapter}
      audience={audience}
      controls={controls}
      kinds={kinds}
      depth={depth}
      disabled={disabled}
      errors={errors}
      group={group}
      instanceId={instanceId}
      mode={mode}
      occurrencePath={occurrencePath}
      occurrences={occurrences}
      options={options}
      structurePath={structurePath}
      values={values}
      onAddOccurrence={onAddOccurrence}
      onFilesChange={onFilesChange}
      onRemoveOccurrence={onRemoveOccurrence}
      onValueChange={onValueChange}
    />
  );
}

function FormGroupInstance({
  adapter,
  audience,
  controls,
  kinds,
  depth,
  disabled,
  errors,
  group,
  instanceId,
  mode,
  occurrencePath,
  occurrences,
  onFilesChange,
  onAddOccurrence,
  onRemoveOccurrence,
  onValueChange,
  options,
  structurePath,
  values,
}: Parameters<typeof FormGroup>[0]) {
  const groupHeadingId = `${instanceId}-group-${group.key}`;
  const pageHeadingId = `${instanceId}-step-${group.step?.key ?? group.key}`;
  const content = (
    <adapter.Group
      depth={depth}
      group={group}
      headingId={groupHeadingId}
      labelledBy={group.step ? pageHeadingId : undefined}
    >
      {ordered(group.fields).map((field) => {
        if (field.repeat) {
          return (
            <RepeatField
              adapter={adapter}
              audience={audience}
              controls={controls}
              kinds={kinds}
              disabled={disabled}
              errors={errors}
              field={field}
              instanceId={instanceId}
              key={field.key}
              mode={mode}
              occurrencePath={occurrencePath}
              occurrences={occurrences}
              options={options[field.key] ?? fieldOptions(field)}
              structurePath={[...structurePath, field.key]}
              values={values}
              onAddOccurrence={onAddOccurrence}
              onFilesChange={onFilesChange}
              onRemoveOccurrence={onRemoveOccurrence}
              onValueChange={onValueChange}
            />
          );
        }
        const valueKey = encodeFieldValueKey(field.key, occurrencePath);
        return (
          <RenderedFormControl
            adapter={adapter}
            audience={audience}
            controls={controls}
            kinds={kinds}
            disabled={disabled}
            error={errors[valueKey] ?? errors[field.key]}
            field={field}
            instanceId={`${instanceId}-${occurrencePath.join('-')}`}
            key={field.key}
            mode={mode}
            name={valueKey}
            options={options[field.key] ?? fieldOptions(field)}
            values={valuesForOccurrence(values, occurrencePath)}
            onChange={(value) => onValueChange(valueKey, value)}
            onFilesChange={onFilesChange ? (files) => onFilesChange(valueKey, files) : undefined}
          />
        );
      })}
      {ordered(group.groups).map((nested) => (
        <FormGroup
          adapter={adapter}
          audience={audience}
          controls={controls}
          kinds={kinds}
          depth={depth + 1}
          disabled={disabled}
          errors={errors}
          group={nested}
          instanceId={instanceId}
          key={nested.key}
          mode={mode}
          occurrencePath={occurrencePath}
          occurrences={occurrences}
          options={options}
          structurePath={[...structurePath, nested.key]}
          values={values}
          onAddOccurrence={onAddOccurrence}
          onFilesChange={onFilesChange}
          onRemoveOccurrence={onRemoveOccurrence}
          onValueChange={onValueChange}
        />
      ))}
    </adapter.Group>
  );

  return group.step
    ? <adapter.Step group={group} headingId={pageHeadingId}>{content}</adapter.Step>
    : content;
}

function RepeatField({
  adapter,
  audience,
  controls,
  kinds,
  disabled,
  errors,
  field,
  instanceId,
  mode,
  occurrencePath,
  occurrences,
  onAddOccurrence,
  onFilesChange,
  onRemoveOccurrence,
  onValueChange,
  options,
  structurePath,
  values,
}: {
  adapter: FormThemeAdapter;
  audience: FormAudience;
  controls: FormControlRegistry;
  kinds: FieldConditionValueKinds;
  disabled: boolean;
  errors: FormFieldErrors;
  field: FieldDefinition;
  instanceId: string;
  mode: FormMode;
  occurrencePath: readonly string[];
  occurrences: FormOccurrenceState;
  options: readonly FormOption[];
  structurePath: readonly string[];
  values: FieldValueMap;
  onAddOccurrence: (scopeKey: string, maximumItems: number) => void;
  onFilesChange?: (fieldKey: string, files: FileList | null) => void;
  onRemoveOccurrence: (
    scopeKey: string,
    occurrenceId: string,
    minimumItems: number,
    changedKey: string,
    focusTargetId: string,
  ) => void;
  onValueChange: (valueKey: string, value: FieldValue) => void;
}) {
  const translate = useFieldTranslation();
  const repeat = field.repeat;
  const readOnlyValues = React.useContext(ReadOnlyFormValuesContext);
  if (!repeat) return null;
  const scopeKey = fieldOccurrenceScope(structurePath, occurrencePath);
  const occurrenceIds = occurrences[scopeKey] ?? [];
  const canAdd = mode === 'edit' && occurrenceIds.length < repeat.maximum_items;
  const canRemove = mode === 'edit' && occurrenceIds.length > repeat.minimum_items;
  return (
    <section className="col-span-12 grid grid-cols-12 gap-3" data-repeat-field={field.key}>
      <div className="col-span-12 flex min-h-10 items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-[var(--form-heading,var(--text-primary,#0f172a))]">{field.general.label}</h3>
        {canAdd && (
          <button
            id={repeatAddButtonId(instanceId, scopeKey)}
            className="min-h-11 rounded-[var(--site-control-radius)] border border-[var(--form-border,#cbd5e1)] bg-[var(--form-surface,var(--surface,#fff))] px-3 py-2 text-sm font-medium text-[var(--form-value,var(--text-primary,#0f172a))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--form-focus,#0d9488)]"
            type="button"
            onClick={() => onAddOccurrence(scopeKey, repeat.maximum_items)}
          >
            {formatFieldMessage(translate('Add {label}'), { label: field.general.label })}
          </button>
        )}
      </div>
      {occurrenceIds.length === 0 ? (
        <p className="col-span-12 rounded-[var(--site-card-radius)] border border-dashed border-[var(--form-border,#cbd5e1)] px-3 py-4 text-sm text-[var(--form-muted,var(--text-secondary,#64748b))]">
          {formatFieldMessage(translate('No {label} added.'), { label: field.general.label })}
        </p>
      ) : occurrenceIds.map((occurrenceId, index) => {
        const itemOccurrencePath = [...occurrencePath, occurrenceId];
        const valueKey = encodeFieldValueKey(field.key, itemOccurrencePath);
        return (
          <div className="col-span-12 grid grid-cols-12 gap-x-3" data-repeat-occurrence={occurrenceId} key={occurrenceId}>
            <RenderedFormControl
              adapter={adapter}
              audience={audience}
              controls={controls}
              kinds={kinds}
              disabled={disabled}
              error={errors[valueKey] ?? errors[field.key]}
              field={{ ...field, general: { ...field.general, label: `${field.general.label} ${index + 1}` }, repeat: undefined }}
              instanceId={`${instanceId}-${occurrenceId}`}
              mode={mode}
              name={valueKey}
              options={options}
              values={valuesForOccurrence(values, itemOccurrencePath)}
              onChange={(value) => onValueChange(valueKey, value)}
              onFilesChange={onFilesChange ? (files) => onFilesChange(valueKey, files) : undefined}
            />
            {canRemove && (
              <div className="col-span-12 flex justify-end">
                <button
                  aria-label={formatFieldMessage(translate('Remove {label} {number}'), { label: field.general.label, number: index + 1 })}
                  className="min-h-11 rounded-[var(--site-control-radius)] px-3 py-2 text-sm font-medium text-[var(--form-error,#b91c1c)] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--form-focus,#0d9488)]"
                  type="button"
                  disabled={disabled || readOnlyValues.includes(valueKey)}
                  onClick={() => onRemoveOccurrence(
                    scopeKey,
                    occurrenceId,
                    repeat.minimum_items,
                    field.key,
                    repeatAddButtonId(instanceId, scopeKey),
                  )}
                >
                  {translate('Remove')}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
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
  translate,
  value,
  values = { [field.key]: value },
}: FormControlProps & { adapter: FormThemeAdapter; inheritedControls: FormControlRegistry }) {
  const parentTranslate = useFieldTranslation();
  const instanceId = sanitizeId(React.useId());
  const registry = React.useMemo<FormControlRegistry>(
    () => Object.freeze({ ...coreFormControlRegistry, ...inheritedControls, ...controls }),
    [controls, inheritedControls],
  );
  return (
    <FieldTranslationContext.Provider value={translate ?? parentTranslate}>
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
    </FieldTranslationContext.Provider>
  );
}

function RenderedFormControl({
  adapter,
  audience,
  controls,
  kinds,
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
  kinds?: FieldConditionValueKinds;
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
  const translate = useFieldTranslation();
  const resolved = resolveFormField(field, values, mode, audience, kinds);
  const readOnlyValues = React.useContext(ReadOnlyFormValuesContext);
  if (readOnlyValues.includes(name)) { resolved.readOnly = true; resolved.required = false; }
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
          {resolved.redacted ? translate('Redacted') : resolved.value === null || resolved.value === undefined ? translate('Not provided') : typeof resolved.value === 'boolean' ? translate(resolved.value ? 'Yes' : 'No') : displayFieldValue(resolved.value)}
        </adapter.ReadValue>
      ) : (
        <FieldSourceControl
          adapter={adapter} controlId={controlId} describedBy={describedBy} disabled={disabled}
          field={resolveEffectiveFieldState(field, values, audience, kinds).field} invalid={messages.length > 0}
          labelledBy={labelId} name={name} options={options} resolved={resolved} onChange={onChange} onFilesChange={onFilesChange}
          render={(sourceOptions) => <Renderer
            adapter={adapter} controlId={controlId} describedBy={describedBy} disabled={disabled} field={field}
            invalid={messages.length > 0} labelledBy={labelId} name={name} options={sourceOptions}
            resolved={resolved} onChange={onChange} onFilesChange={onFilesChange}
          />}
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

function containsUnsupportedOccurrence(
  groups: readonly FieldGroupDefinition[],
  occurrences: FormOccurrenceState,
  values: FieldValueMap,
  mode: FormMode,
  audience: FormAudience,
  controls: FormControlRegistry,
  kinds: FieldConditionValueKinds,
): boolean {
  return groups.some((group) => containsUnsupportedInGroup(
    group,
    [group.key],
    [],
    occurrences,
    values,
    mode,
    audience,
    controls,
    kinds,
  ));
}

function containsUnsupportedInGroup(
  group: FieldGroupDefinition,
  structurePath: readonly string[],
  parentOccurrencePath: readonly string[],
  occurrences: FormOccurrenceState,
  values: FieldValueMap,
  mode: FormMode,
  audience: FormAudience,
  controls: FormControlRegistry,
  kinds: FieldConditionValueKinds,
): boolean {
  if (group.repeat) {
    return (occurrences[groupOccurrenceScope(structurePath, parentOccurrencePath)] ?? []).some((occurrenceId) => (
      containsUnsupportedInGroupContents(
        group,
        structurePath,
        [...parentOccurrencePath, occurrenceId],
        occurrences,
        values,
        mode,
        audience,
        controls,
        kinds,
      )
    ));
  }
  return containsUnsupportedInGroupContents(
    group,
    structurePath,
    parentOccurrencePath,
    occurrences,
    values,
    mode,
    audience,
    controls,
    kinds,
  );
}

function containsUnsupportedInGroupContents(
  group: FieldGroupDefinition,
  structurePath: readonly string[],
  occurrencePath: readonly string[],
  occurrences: FormOccurrenceState,
  values: FieldValueMap,
  mode: FormMode,
  audience: FormAudience,
  controls: FormControlRegistry,
  kinds: FieldConditionValueKinds,
): boolean {
  const fieldsUnsupported = group.fields.some((field) => {
    const paths = field.repeat
      ? (occurrences[fieldOccurrenceScope([...structurePath, field.key], occurrencePath)] ?? [])
        .map((occurrenceId) => [...occurrencePath, occurrenceId])
      : [occurrencePath];
    return paths.some((fieldOccurrencePath) => {
      const resolved = resolveFormField(field, valuesForOccurrence(values, fieldOccurrencePath), mode, audience, kinds);
      return !resolved.hidden && controls[resolved.general.render_type] === undefined;
    });
  });
  return fieldsUnsupported || group.groups.some((nested) => containsUnsupportedInGroup(
    nested,
    [...structurePath, nested.key],
    occurrencePath,
    occurrences,
    values,
    mode,
    audience,
    controls,
    kinds,
  ));
}

function groupHasVisibleOccurrence(
  group: FieldGroupDefinition,
  structurePath: readonly string[],
  parentOccurrencePath: readonly string[],
  occurrences: FormOccurrenceState,
  values: FieldValueMap,
  mode: FormMode,
  audience: FormAudience,
  kinds: FieldConditionValueKinds,
): boolean {
  if (group.repeat) return true;
  const localValues = valuesForOccurrence(values, parentOccurrencePath);
  const visibleField = group.fields.some((field) => {
    if (!field.repeat) return !resolveFormField(field, localValues, mode, audience, kinds).hidden;
    const ids = occurrences[fieldOccurrenceScope([...structurePath, field.key], parentOccurrencePath)] ?? [];
    return ids.length === 0 || ids.some((occurrenceId) => (
      !resolveFormField(field, valuesForOccurrence(values, [...parentOccurrencePath, occurrenceId]), mode, audience, kinds).hidden
    ));
  });
  return visibleField || group.groups.some((nested) => groupHasVisibleOccurrence(
    nested,
    [...structurePath, nested.key],
    parentOccurrencePath,
    occurrences,
    values,
    mode,
    audience,
    kinds,
  ));
}

function groupHasVisibleField(
  group: FieldGroupDefinition,
  values: FieldValueMap,
  mode: FormMode,
  audience: FormAudience,
  kinds: FieldConditionValueKinds,
): boolean {
  return group.fields.some((field) => !resolveFormField(field, values, mode, audience, kinds).hidden)
    || group.groups.some((nested) => groupHasVisibleField(nested, values, mode, audience, kinds));
}

function ordered<T extends { sort_order: number }>(values: readonly T[]): T[] {
  return [...values].sort((left, right) => left.sort_order - right.sort_order);
}

function materializeDefaultValues(
  groups: readonly FieldGroupDefinition[],
  occurrences: FormOccurrenceState,
  values: FieldValueMap,
): FieldValueMap {
  const result: Record<string, FieldValue | undefined> = { ...values };

  function visitGroup(
    group: FieldGroupDefinition,
    structurePath: readonly string[],
    parentOccurrencePath: readonly string[],
  ) {
    if (group.repeat) {
      const scopeKey = groupOccurrenceScope(structurePath, parentOccurrencePath);
      for (const occurrenceId of occurrences[scopeKey] ?? []) {
        visitContents(group, structurePath, [...parentOccurrencePath, occurrenceId]);
      }
      return;
    }
    visitContents(group, structurePath, parentOccurrencePath);
  }

  function visitContents(
    group: FieldGroupDefinition,
    structurePath: readonly string[],
    occurrencePath: readonly string[],
  ) {
    for (const field of ordered(group.fields)) {
      if (field.repeat) {
        const scopeKey = fieldOccurrenceScope([...structurePath, field.key], occurrencePath);
        for (const occurrenceId of occurrences[scopeKey] ?? []) {
          applyDefault(field, [...occurrencePath, occurrenceId]);
        }
      } else {
        applyDefault(field, occurrencePath);
      }
    }
    for (const nestedGroup of ordered(group.groups)) {
      visitGroup(nestedGroup, [...structurePath, nestedGroup.key], occurrencePath);
    }
  }

  function applyDefault(field: FieldDefinition, occurrencePath: readonly string[]) {
    const valueKey = encodeFieldValueKey(field.key, occurrencePath);
    if (result[valueKey] !== undefined) return;
    const defaultValue = defaultValueForField(field, valuesForOccurrence(result, occurrencePath));
    if (defaultValue !== undefined) result[valueKey] = defaultValue;
  }

  for (const group of ordered(groups)) visitGroup(group, [group.key], []);
  return result;
}

function validateVisiblePage(instanceId: string, page: FieldGroupDefinition): boolean {
  const heading = document.getElementById(stepHeadingId(instanceId, page));
  const pageElement = heading?.closest<HTMLElement>('[data-form-step]');
  const controls = pageElement?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
    'input:not([type="hidden"]), select, textarea',
  ) ?? [];
  for (const control of controls) {
    if (control.checkValidity()) continue;
    control.reportValidity();
    control.focus();
    return false;
  }
  return true;
}

function sanitizeId(value: string): string {
  return `form-${value.replace(/[^A-Za-z0-9_-]/gu, '')}`;
}

function stepHeadingId(instanceId: string, group: FieldGroupDefinition): string {
  return `${instanceId}-step-${group.step?.key ?? group.key}`;
}

function repeatAddButtonId(instanceId: string, scopeKey: string): string {
  return `${instanceId}-repeat-add-${scopeKey.replace(/[^A-Za-z0-9_-]/gu, '-')}`;
}
