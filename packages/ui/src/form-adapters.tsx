import * as React from 'react';
import type { FieldDefinition, FieldGroupDefinition } from '@alumnicommons/field-engine';
import type { FormMode, FormPlacement, ResolvedFormField } from './form-runtime';
import { cn } from './utils';

export type FormRootSlotProps = {
  children: React.ReactNode;
  mode: FormMode;
  placement: FormPlacement;
  pending: boolean;
  onSubmit: React.FormEventHandler<HTMLFormElement>;
};

export type FormStepSlotProps = {
  children: React.ReactNode;
  group: FieldGroupDefinition;
  headingId: string;
};

export type FormGroupSlotProps = {
  children: React.ReactNode;
  group: FieldGroupDefinition;
  depth: number;
  headingId: string;
  labelledBy?: string;
};

export type FormFieldSlotProps = {
  children: React.ReactNode;
  controlId: string;
  field: FieldDefinition;
  resolved: ResolvedFormField;
};

export type FormLabelSlotProps = {
  children: React.ReactNode;
  controlId: string;
  hidden: boolean;
  id: string;
  required: boolean;
};

export type FormMessageSlotProps = {
  children: React.ReactNode;
  id: string;
};

export type FormReadValueSlotProps = {
  children: React.ReactNode;
  redacted: boolean;
};

export type FormUnsupportedSlotProps = {
  fieldLabel: string;
  renderType: string;
};

export type FormThemeAdapter = Readonly<{
  Root: React.ComponentType<FormRootSlotProps>;
  Step: React.ComponentType<FormStepSlotProps>;
  Group: React.ComponentType<FormGroupSlotProps>;
  Field: React.ComponentType<FormFieldSlotProps>;
  Label: React.ComponentType<FormLabelSlotProps>;
  Description: React.ComponentType<FormMessageSlotProps>;
  Error: React.ComponentType<FormMessageSlotProps>;
  ReadValue: React.ComponentType<FormReadValueSlotProps>;
  Unsupported: React.ComponentType<FormUnsupportedSlotProps>;
  Actions: React.ComponentType<{ children: React.ReactNode }>;
  controlClassName: string;
  choiceGroupClassName: string;
  choiceClassName: string;
}>;

type AdapterClasses = {
  root: string;
  step: string;
  stepHeading: string;
  group: string;
  groupHeading: string;
  groupDescription: string;
  fields: string;
  field: string;
  label: string;
  description: string;
  error: string;
  readValue: string;
  redacted: string;
  unsupported: string;
  actions: string;
  control: string;
  choiceGroup: string;
  choice: string;
};

function createFormAdapter(classes: AdapterClasses, exposeRenderType: boolean): FormThemeAdapter {
  function Root({ children, mode, placement, pending, onSubmit }: FormRootSlotProps) {
    return (
      <form
        aria-busy={pending}
        className={classes.root}
        data-form-mode={mode}
        data-form-placement={placement}
        onSubmit={onSubmit}
      >
        {children}
      </form>
    );
  }

  function Step({ children, group, headingId }: FormStepSlotProps) {
    return (
      <section aria-labelledby={headingId} className={classes.step} data-form-step={group.step?.key}>
        <h2 className={classes.stepHeading} id={headingId}>{group.step?.label ?? group.label}</h2>
        {children}
      </section>
    );
  }

  function Group({ children, group, depth, headingId, labelledBy }: FormGroupSlotProps) {
    return (
      <fieldset
        aria-describedby={group.description ? `${headingId}-description` : undefined}
        aria-labelledby={labelledBy ? `${labelledBy} ${headingId}` : headingId}
        className={classes.group}
        data-form-depth={depth}
        data-form-group={group.key}
      >
        <legend className={classes.groupHeading} id={headingId}>{group.label}</legend>
        {group.description && (
          <p className={classes.groupDescription} id={`${headingId}-description`}>{group.description}</p>
        )}
        <div className={classes.fields}>{children}</div>
      </fieldset>
    );
  }

  function Field({ children, controlId, field, resolved }: FormFieldSlotProps) {
    return (
      <div
        className={cn(classes.field, widthClass(resolved.general.width), resolved.general.break_before && 'col-start-1')}
        data-field-key={field.key}
        data-field-size={resolved.general.size}
        data-field-width={resolved.general.width}
        id={`${controlId}-field`}
      >
        {children}
      </div>
    );
  }

  function Label({ children, controlId, hidden, id, required }: FormLabelSlotProps) {
    return (
      <label className={cn(classes.label, hidden && 'sr-only')} htmlFor={controlId} id={id}>
        {children}
        {required && <span aria-hidden="true"> *</span>}
        {required && <span className="sr-only"> (required)</span>}
      </label>
    );
  }

  function Description({ children, id }: FormMessageSlotProps) {
    return <p className={classes.description} id={id}>{children}</p>;
  }

  function ErrorMessage({ children, id }: FormMessageSlotProps) {
    return <p className={classes.error} id={id} role="alert">{children}</p>;
  }

  function ReadValue({ children, redacted }: FormReadValueSlotProps) {
    return <div className={redacted ? classes.redacted : classes.readValue}>{children}</div>;
  }

  function Unsupported({ fieldLabel, renderType }: FormUnsupportedSlotProps) {
    return (
      <div className={classes.unsupported} role="alert">
        {exposeRenderType
          ? `${fieldLabel} cannot be rendered because “${renderType}” is not registered.`
          : `${fieldLabel} is unavailable right now.`}
      </div>
    );
  }

  function Actions({ children }: { children: React.ReactNode }) {
    return <div className={classes.actions}>{children}</div>;
  }

  return Object.freeze({
    Root,
    Step,
    Group,
    Field,
    Label,
    Description,
    Error: ErrorMessage,
    ReadValue,
    Unsupported,
    Actions,
    controlClassName: classes.control,
    choiceGroupClassName: classes.choiceGroup,
    choiceClassName: classes.choice,
  });
}

const sharedClasses = {
  root: 'grid gap-[var(--form-gap,1rem)]',
  step: 'grid gap-[var(--form-step-gap,1rem)]',
  stepHeading: 'text-xl font-semibold text-[var(--form-heading,var(--text-primary,#0f172a))]',
  group: 'min-w-0 border-0 p-0',
  groupHeading: 'mb-1 text-base font-semibold text-[var(--form-heading,var(--text-primary,#0f172a))]',
  groupDescription: 'mb-3 text-sm text-[var(--form-muted,var(--text-secondary,#64748b))]',
  fields: 'grid grid-cols-12 gap-x-[var(--form-column-gap,1rem)] gap-y-[var(--form-row-gap,1rem)]',
  field: 'min-w-0',
  label: 'mb-1.5 block text-sm font-medium text-[var(--form-label,var(--text-primary,#334155))]',
  description: 'mt-1 text-xs leading-5 text-[var(--form-muted,var(--text-secondary,#64748b))]',
  error: 'mt-1 text-sm text-[var(--form-error,#b91c1c)]',
  readValue: 'min-h-10 py-2 text-sm text-[var(--form-value,var(--text-primary,#0f172a))]',
  redacted: 'min-h-10 py-2 text-sm italic text-[var(--form-muted,var(--text-secondary,#64748b))]',
  unsupported: 'border border-[var(--form-error,#b91c1c)] bg-[var(--form-error-surface,#fef2f2)] px-3 py-2 text-sm text-[var(--form-error,#991b1b)]',
  actions: 'flex flex-wrap items-center justify-end gap-2',
  control: 'min-h-11 w-full rounded-md border border-[var(--form-border,#cbd5e1)] bg-[var(--form-control-surface,#fff)] px-3 py-2 text-sm text-[var(--form-value,#0f172a)] outline-none placeholder:text-[var(--form-placeholder,#94a3b8)] focus-visible:ring-2 focus-visible:ring-[var(--form-focus,#0d9488)] disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-10',
  choiceGroup: 'grid gap-2',
  choice: 'flex min-h-10 items-center gap-2 text-sm text-[var(--form-value,#0f172a)]',
} satisfies AdapterClasses;

export const coreFormAdapter = createFormAdapter(sharedClasses, false);

export const publicFormAdapter = createFormAdapter({
  ...sharedClasses,
  root: `${sharedClasses.root} rounded-xl`,
  step: `${sharedClasses.step} rounded-xl border border-[var(--form-border,#e2e8f0)] bg-[var(--form-surface,#fff)] p-4 sm:p-6`,
  group: `${sharedClasses.group} rounded-lg`,
  actions: `${sharedClasses.actions} border-t border-[var(--form-border,#e2e8f0)] pt-4`,
}, false);

// Administration does not participate in Site theme switching. Admin entry points
// use this immutable adapter directly; SiteFormThemeProvider does not affect it.
export const adminFormAdapter = createFormAdapter({
  ...sharedClasses,
  root: 'grid gap-4 text-[13px]',
  step: 'grid gap-3 border border-[var(--border-strong,#c3c4c7)] bg-white p-4',
  stepHeading: 'text-lg font-semibold text-[var(--text-primary,#1d2327)]',
  groupHeading: 'mb-1 text-sm font-semibold text-[var(--text-primary,#1d2327)]',
  groupDescription: 'mb-3 text-[13px] text-[var(--text-secondary,#646970)]',
  fields: 'grid grid-cols-12 gap-x-3 gap-y-3',
  label: 'mb-1 block text-[13px] font-medium text-[var(--text-primary,#1d2327)]',
  description: 'mt-1 text-xs leading-5 text-[var(--text-secondary,#646970)]',
  error: 'mt-1 text-[13px] text-red-700',
  readValue: 'min-h-9 py-1.5 text-[13px] text-[var(--text-primary,#1d2327)]',
  redacted: 'min-h-9 py-1.5 text-[13px] italic text-[var(--text-secondary,#646970)]',
  unsupported: 'border-l-4 border-red-600 bg-red-50 px-3 py-2 text-[13px] text-red-900',
  actions: 'flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border,#dcdcde)] pt-3',
  control: 'min-h-10 w-full rounded-[2px] border border-[var(--border-strong,#8c8f94)] bg-white px-2 py-1.5 text-[13px] text-[var(--text-primary,#1d2327)] outline-none focus:border-[#2271b1] focus:ring-1 focus:ring-[#2271b1] disabled:bg-[#f0f0f1] disabled:text-[#646970]',
  choiceGroup: 'grid gap-1.5',
  choice: 'flex min-h-9 items-center gap-2 text-[13px] text-[var(--text-primary,#1d2327)]',
}, true);

function widthClass(width: ResolvedFormField['general']['width']): string {
  switch (width) {
    case 3: return 'col-span-12 sm:col-span-3';
    case 4: return 'col-span-12 sm:col-span-4';
    case 6: return 'col-span-12 sm:col-span-6';
    case 8: return 'col-span-12 sm:col-span-8';
    case 9: return 'col-span-12 sm:col-span-9';
    case 12: return 'col-span-12';
  }
}
