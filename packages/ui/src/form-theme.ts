import type * as React from 'react';
import type { FieldDefinition, FieldGroupDefinition } from '@alumnicommons/field-engine';
import type { FormMode, FormPlacement, ResolvedFormField } from './form-runtime';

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
