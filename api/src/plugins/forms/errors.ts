export class FormsForbiddenError extends Error {}
export class FormsInactiveError extends Error {}
export class InvalidFormInputError extends Error {}
export class FormNotFoundError extends Error {}
export class FormUnavailableError extends Error {
  readonly reason: 'not_open' | 'closed' | 'limit_reached';
  constructor(reason: 'not_open' | 'closed' | 'limit_reached') {
    super(reason);
    this.reason = reason;
  }
}
export class FormRevisionConflictError extends Error {}
export class FormSubmissionConflictError extends Error {}
export class FormSubmissionNotFoundError extends Error {}
export class FormDraftNotFoundError extends Error {}
export class FormDraftExpiredError extends Error {}
export class FormDraftConflictError extends Error {}
export class InvalidStoredFormError extends Error {}
export class FormReceiptUnavailableError extends Error {}
export class FormCreationConflictError extends Error {}
export class FormCreationCapacityError extends Error {}
export class FormTemplateConflictError extends Error {}
export class FormTemplateCapacityError extends Error {}
export class FormAttachmentNotFoundError extends Error {}
export class FormAttachmentConflictError extends Error {}
export class FormAttachmentCapacityError extends Error {}
export class FormAttachmentUnavailableError extends Error {}
