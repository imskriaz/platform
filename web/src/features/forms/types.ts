import type {
  AdminFormListQuery,
  CreateFormInput,
  FormAnswer,
  FormDefinition,
  FormPage,
  FormStatus,
  FormSubmissionPage,
  FormSubmissionReceipt,
  FormSubmissionSummary,
  FormSummary,
  SubmitFormInput,
  UpdateFormInput,
} from '@alumnicommons/api-client';

export type {
  CreateFormInput,
  FormAnswer,
  FormDefinition,
  FormPage,
  FormStatus,
  FormSubmissionPage,
  FormSubmissionSummary,
  FormSummary,
  SubmitFormInput,
  UpdateFormInput,
};

export type FormListQuery = AdminFormListQuery & {
  limit: number;
  offset: number;
};

export type SubmitFormResult = FormSubmissionReceipt;
