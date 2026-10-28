import type {
  FormAttachment,
  AdminFormListQuery,
  CreateFormInput,
  FormAnswer,
  FormConfirmation,
  FormConfirmationCondition,
  FormConfirmationRule,
  FormNotification,
  FormWebhook,
  FormSpamProtection,
  FormDefinition,
  FormPage,
  FormStatus,
  FormSubmissionPage,
  FormDraftPage,
  FormDraftSummary,
  FormSubmissionDetail,
  FormSubmissionReceipt,
  FormSubmissionSummary,
  FormSubmissionAuditPage,
  FormSummary,
  SubmitFormInput,
  UpdateFormInput,
} from '@platform/api-client';

export type {
  FormAttachment,
  CreateFormInput,
  FormAnswer,
  FormConfirmation,
  FormConfirmationCondition,
  FormConfirmationRule,
  FormNotification,
  FormWebhook,
  FormSpamProtection,
  FormDefinition,
  FormPage,
  FormStatus,
  FormSubmissionPage,
  FormDraftPage,
  FormDraftSummary,
  FormSubmissionDetail,
  FormSubmissionSummary,
  FormSubmissionAuditPage,
  FormSummary,
  SubmitFormInput,
  UpdateFormInput,
};

export type FormListQuery = AdminFormListQuery & {
  limit: number;
  offset: number;
};

export type SubmitFormResult = FormSubmissionReceipt;
