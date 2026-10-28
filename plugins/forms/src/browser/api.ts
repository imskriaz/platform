import { formExportPolicy } from '@platform/api-client/form-export-policy';
import type {
  FormAttachment,
  CreateFormInput,
  FormDefinition,
  FormListQuery,
  FormPage,
  FormSubmissionPage,
  FormDraftPage,
  FormSubmissionDetail,
  FormSubmissionAuditPage,
  SubmitFormInput,
  SubmitFormResult,
  UpdateFormInput,
} from './types.ts';
import { ApiError, apiRequest, type FormDraft, type FormDraftReceipt, type FormTemplate, type FormTemplatePage, type SaveFormTemplateInput } from '@platform/api-client';
import { validateFormDefinitionContent, validateFormResponsePolicy } from './definitionFile.ts';
import { formAttachmentPolicy } from '@platform/api-client/form-attachment-policy';
import type { FieldSchemaDefinition, FieldSourceQueryInput, FieldSourceQueryResult } from '@platform/field';

export function queryFormFieldSource(formId: string, input: FieldSourceQueryInput, signal: AbortSignal, draftToken?: string): Promise<FieldSourceQueryResult> {
  return request(`/api/v1/forms/${encodeURIComponent(formId)}/field-sources`, { ...jsonRequest('POST', input), signal,
    headers: { 'Content-Type': 'application/json', ...(draftToken ? { 'X-Form-Draft-Token': draftToken } : {}) } });
}

export function queryFormPreviewSource(formId: string, schema: FieldSchemaDefinition, input: FieldSourceQueryInput, signal: AbortSignal): Promise<FieldSourceQueryResult> {
  return request(`/api/v1/admin/forms/${encodeURIComponent(formId)}/field-sources`, { ...jsonRequest('POST', { schema, query: input }), signal });
}
import { formDraftPolicy } from '@platform/api-client/form-draft-policy';

export class FormApiError extends ApiError {
  constructor(
    public readonly status: number,
    code = 'http_error',
    message = 'The request could not be completed.',
  ) {
    super(status, code, message);
    this.name = 'FormApiError';
  }
}

export function listForms(query: FormListQuery, signal?: AbortSignal): Promise<FormPage> {
  const parameters = new URLSearchParams({
    limit: String(query.limit),
    offset: String(query.offset),
  });
  if (query.status) parameters.set('status', query.status);
  if (query.search) parameters.set('search', query.search);
  return request<FormPage>(`/api/v1/admin/forms?${parameters}`, { signal });
}

export async function getFormAttachment(formId: string, id: string, signal?: AbortSignal): Promise<FormAttachment> {
  return checkedAttachment(await request<FormAttachment>(attachmentPath(formId, id), { signal }), formId, id);
}

export async function uploadFormAttachment(formId: string, id: string, input: { revision: string; field_key: string; occurrence_path: string[]; file: File }, signal?: AbortSignal): Promise<FormAttachment> {
  const body = new FormData();
  body.set('revision', input.revision);
  body.set('field_key', input.field_key);
  body.set('occurrence_path', JSON.stringify(input.occurrence_path));
  body.set('file', input.file);
  return checkedAttachment(await request<FormAttachment>(attachmentPath(formId, id), { method: 'POST', body, signal }), formId, id);
}

export async function discardFormAttachment(formId: string, id: string, signal?: AbortSignal): Promise<void> {
  await request(attachmentPath(formId, id), { method: 'DELETE', signal });
}

function attachmentPath(formId: string, id: string): string {
  return `/api/v1/forms/${encodeURIComponent(formId)}/attachments/${encodeURIComponent(id)}`;
}

function checkedAttachment(value: FormAttachment, formId: string, id: string): FormAttachment {
  if (!value || value.id !== id || value.form_id !== formId || typeof value.field_key !== 'string'
    || !Array.isArray(value.occurrence_path) || value.occurrence_path.length > 4 || value.occurrence_path.some(item => typeof item !== 'string')
    || typeof value.file_name !== 'string' || !value.file_name || value.file_name.length > 255
    || !Number.isSafeInteger(value.size_bytes) || value.size_bytes < 1 || value.size_bytes > formAttachmentPolicy.maximumFileBytes
    || !['staged', 'ready', 'claimed'].includes(value.state) || !Number.isFinite(Date.parse(value.expires_at))
    || value.content_url !== `${attachmentPath(formId, id)}/content`) throw new FormApiError(0, 'invalid_response');
  return value;
}

export async function createForm(input: CreateFormInput, signal?: AbortSignal): Promise<FormDefinition> {
  return checkedFormDefinition(await request<FormDefinition>('/api/v1/admin/forms', { ...jsonRequest('POST', input), signal }));
}

export async function listFormTemplates(signal?: AbortSignal): Promise<FormTemplatePage> {
  const page = await request<FormTemplatePage>('/api/v1/admin/forms/templates', { signal });
  if (!page || !Array.isArray(page.items) || page.items.length > 100 || new Set(page.items.map(item => item?.key)).size !== page.items.length
    || page.items.some(item => !item || typeof item.key !== 'string' || !/^(?:contact-v1|feedback-v1|registration-v1|user-[0-9a-f-]{36})$/u.test(item.key)
      || typeof item.label !== 'string' || !item.label || item.label.length > 100
      || typeof item.description !== 'string' || item.description.length > 500
      || !Number.isSafeInteger(item.field_count) || item.field_count < 0 || item.field_count > 500
      || (item.custom !== undefined && typeof item.custom !== 'boolean'))) throw new FormApiError(0, 'invalid_response');
  return page;
}

export async function saveFormTemplate(input: SaveFormTemplateInput): Promise<FormTemplate> {
  const result = await request<FormTemplate>('/api/v1/admin/forms/templates', jsonRequest('POST', input));
  if (!result || typeof result.key !== 'string' || !/^user-[0-9a-f-]{36}$/u.test(result.key)) throw new FormApiError(0, 'invalid_response');
  return result;
}

export async function deleteFormTemplate(key: string, signal?: AbortSignal): Promise<{ deleted: true }> {
  const result = await request<{ deleted: true }>(`/api/v1/admin/forms/templates/${encodeURIComponent(key)}`, { method: 'DELETE', signal });
  if (!result || result.deleted !== true) throw new FormApiError(0, 'invalid_response');
  return result;
}

export async function getAdminFormCreation(commandKey: string, signal?: AbortSignal): Promise<FormDefinition> {
  return checkedFormDefinition(await request<FormDefinition>(`/api/v1/admin/forms/creations/${encodeURIComponent(commandKey)}`, { signal }));
}

export async function duplicateForm(sourceId: string, commandKey: string, signal?: AbortSignal): Promise<FormDefinition> {
  const form = await request<FormDefinition>(`/api/v1/admin/forms/${encodeURIComponent(sourceId)}/duplicate`, {
    ...jsonRequest('POST', { command_key: commandKey }), signal,
  });
  // A partial reply must retain the command for replay rather than navigate away.
  if (checkedFormDefinition(form).id === sourceId) throw new FormApiError(0, 'invalid_response');
  return form;
}

function checkedFormDefinition(form: FormDefinition, expectedId?: string): FormDefinition {
  if (!form || typeof form.id !== 'string' || !/^[1-9][0-9]{0,18}$/u.test(form.id)
    || (expectedId !== undefined && form.id !== expectedId)
    || typeof form.revision !== 'string' || !/^[A-Za-z0-9_-]{43}$/u.test(form.revision) || !['draft', 'published', 'archived'].includes(form.status)
    || typeof form.save_and_continue !== 'boolean'
    || !Number.isSafeInteger(form.view_count) || form.view_count < 0 || !Number.isSafeInteger(form.submission_count) || form.submission_count < 0
    || typeof form.created_at !== 'string' || !Number.isFinite(Date.parse(form.created_at))
    || typeof form.updated_at !== 'string' || !Number.isFinite(Date.parse(form.updated_at))) throw new FormApiError(0, 'invalid_response');
  try { validateFormDefinitionContent(form as unknown as Record<string, unknown>, form); }
  catch { throw new FormApiError(0, 'invalid_response'); }
  return form;
}

export async function getAdminForm(formId: string, signal?: AbortSignal): Promise<FormDefinition> {
  return checkedFormDefinition(await request<FormDefinition>(`/api/v1/admin/forms/${encodeURIComponent(formId)}`, { signal }), formId);
}

export async function updateForm(formId: string, input: UpdateFormInput): Promise<FormDefinition> {
  return checkedFormDefinition(await request<FormDefinition>(
    `/api/v1/admin/forms/${encodeURIComponent(formId)}`,
    jsonRequest('PUT', input),
  ), formId);
}

export function listFormSubmissions(
  formId: string,
  page: { limit: number; offset: number; search?: string },
  signal?: AbortSignal,
): Promise<FormSubmissionPage> {
  const parameters = new URLSearchParams({ limit: String(page.limit), offset: String(page.offset) });
  if (page.search) parameters.set('search', page.search);
  return request<FormSubmissionPage>(
    `/api/v1/admin/forms/${encodeURIComponent(formId)}/submissions?${parameters}`,
    { signal },
  );
}

export function getFormSubmission(formId: string, submissionKey: string, signal?: AbortSignal): Promise<FormSubmissionDetail> {
  return request<FormSubmissionDetail>(`/api/v1/admin/forms/${encodeURIComponent(formId)}/submissions/${encodeURIComponent(submissionKey)}`, { signal });
}

export async function listFormDrafts(formId: string, page: { limit: number; offset: number; search?: string }, signal?: AbortSignal): Promise<FormDraftPage> {
  const parameters = new URLSearchParams({ limit: String(page.limit), offset: String(page.offset) });
  if (page.search) parameters.set('search', page.search);
  const result = await request<FormDraftPage>(`/api/v1/admin/forms/${encodeURIComponent(formId)}/drafts?${parameters}`, { signal });
  if (!result || !Array.isArray(result.items) || result.items.length > page.limit || result.page?.limit !== page.limit || result.page?.offset !== page.offset || !Number.isSafeInteger(result.page?.total) || result.page.total < 0
    || new Set(result.items.map(item => item?.id)).size !== result.items.length
    || result.items.some(item => !item || !/^[1-9][0-9]{0,18}$/u.test(item.id) || !/^[1-9][0-9]{0,18}$/u.test(item.owner_user_id) || !/^[A-Za-z0-9_-]{43}$/u.test(item.revision) || !Number.isSafeInteger(item.answer_count) || item.answer_count < 0 || item.answer_count > 500 || !Number.isFinite(Date.parse(item.expires_at)) || !Number.isFinite(Date.parse(item.updated_at)))) throw new FormApiError(0, 'invalid_response');
  return result;
}

export async function deleteFormDraft(formId: string, draftId: string, signal?: AbortSignal): Promise<{ deleted: true }> {
  const result = await request<{ deleted: true }>(`/api/v1/admin/forms/${encodeURIComponent(formId)}/drafts/${encodeURIComponent(draftId)}`, { method: 'DELETE', signal });
  if (!result || result.deleted !== true) throw new FormApiError(0, 'invalid_response');
  return result;
}

export async function redactFormSubmission(formId: string, submissionKey: string, signal?: AbortSignal): Promise<{ state: 'redacted' }> {
  const result = await request<{ state: 'redacted' }>(`/api/v1/admin/forms/${encodeURIComponent(formId)}/submissions/${encodeURIComponent(submissionKey)}`, { method: 'DELETE', signal });
  if (!result || result.state !== 'redacted') throw new FormApiError(0, 'invalid_response');
  return result;
}

export function getFormSubmissionAudit(formId: string, submissionKey: string, page: { limit: number; offset: number }, signal?: AbortSignal): Promise<FormSubmissionAuditPage> {
  const parameters = new URLSearchParams({ limit: String(page.limit), offset: String(page.offset) });
  return request<FormSubmissionAuditPage>(`/api/v1/admin/forms/${encodeURIComponent(formId)}/submissions/${encodeURIComponent(submissionKey)}/audit?${parameters}`, { signal });
}

export async function getPublicForm(formId: string, signal?: AbortSignal): Promise<FormDefinition> {
  const form = await request<FormDefinition>(`/api/v1/forms/${encodeURIComponent(formId)}`, { signal });
  try { validateFormResponsePolicy(form as unknown as Record<string, unknown>); }
  catch { throw new FormApiError(0, 'invalid_response'); }
  if (!['open', 'not_open', 'closed', 'limit_reached'].includes(form.availability ?? '')) throw new FormApiError(0, 'invalid_response');
  return form;
}

export async function getFormReceipt(formId: string, submissionKey: string, signal?: AbortSignal): Promise<SubmitFormResult> {
  return checkedReceipt(await request<SubmitFormResult>(`/api/v1/forms/${encodeURIComponent(formId)}/receipts/${encodeURIComponent(submissionKey)}`, { signal }), formId, submissionKey);
}

export async function saveFormDraft(formId: string, input: SubmitFormInput, token: string, version: string, signal?: AbortSignal): Promise<FormDraftReceipt> {
  const receipt = await request<FormDraftReceipt>(`/api/v1/forms/${encodeURIComponent(formId)}/draft`, {
    ...jsonRequest('POST', input), signal,
    headers: { 'Content-Type': 'application/json', 'X-Form-Draft-Token': token, 'X-Form-Draft-Version': version },
  });
  if (!receipt || receipt.form_id !== formId || receipt.draft_key !== token || receipt.revision !== input.revision
    || typeof receipt.version !== 'string' || !/^[A-Za-z0-9_-]{43}$/u.test(receipt.version)
    || !Number.isFinite(Date.parse(receipt.expires_at)) || !Number.isFinite(Date.parse(receipt.saved_at)) || !validDraftLocks(receipt.locked_occurrences)) throw new FormApiError(0, 'invalid_response');
  return receipt;
}

export async function deleteOwnFormDraft(formId: string, token: string, version: string, signal?: AbortSignal): Promise<void> {
  await request(`/api/v1/forms/${encodeURIComponent(formId)}/draft`, { method: 'DELETE', signal,
    headers: { 'X-Form-Draft-Token': token, 'X-Form-Draft-Version': version } });
}

export function getFormDraft(formId: string, token: string, signal?: AbortSignal): Promise<FormDraft> {
  return request<FormDraft>(`/api/v1/forms/${encodeURIComponent(formId)}/draft`, {
    signal, headers: { 'X-Form-Draft-Token': token },
  }).then((draft) => {
    if (!draft || typeof draft !== 'object' || draft.form_id !== formId || typeof draft.current_revision !== 'string'
      || !/^[A-Za-z0-9_-]{43}$/u.test(draft.current_revision)
      || typeof draft.version !== 'string' || !/^[A-Za-z0-9_-]{43}$/u.test(draft.version)
      || typeof draft.revision !== 'string' || !/^[A-Za-z0-9_-]{43}$/u.test(draft.revision)
      || !Number.isSafeInteger(draft.omitted_answer_count) || draft.omitted_answer_count < 0 || draft.omitted_answer_count > 500
      || !Array.isArray(draft.answers) || draft.answers.length > 500 || new TextEncoder().encode(JSON.stringify(draft.answers)).byteLength > formDraftPolicy.maximumPayloadBytes
      || draft.answers.some((answer) => !answer || typeof answer.field_key !== 'string' || !/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u.test(answer.field_key)
        || !validOccurrencePath(answer.occurrence_path))
      || !Number.isFinite(Date.parse(draft.expires_at)) || !Number.isFinite(Date.parse(draft.updated_at)) || !validDraftLocks(draft.locked_occurrences)) throw new FormApiError(0, 'invalid_response');
    return draft;
  });
}

function validOccurrencePath(value: unknown): boolean {
  return Array.isArray(value) && value.length <= 4 && value.every((part) => typeof part === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u.test(part));
}

function validDraftLocks(value: unknown): boolean {
  return value === undefined || Array.isArray(value) && value.length <= 500 && value.every((item) => item && typeof item.field_key === 'string'
    && /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u.test(item.field_key) && validOccurrencePath(item.occurrence_path));
}

export async function submitForm(
  formId: string,
  input: SubmitFormInput,
  idempotencyKey: string,
  draftToken?: string,
  draftVersion?: string,
  signal?: AbortSignal,
): Promise<SubmitFormResult> {
  return checkedReceipt(await request<SubmitFormResult>(
    `/api/v1/forms/${encodeURIComponent(formId)}/submissions`,
    {
      ...jsonRequest('POST', input),
      signal,
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
        ...(draftToken ? { 'X-Form-Draft-Token': draftToken, 'X-Form-Draft-Version': draftVersion ?? '' } : {}),
      },
    },
  ), formId, idempotencyKey);
}

function checkedReceipt(receipt: SubmitFormResult, formId: string, key: string): SubmitFormResult {
  const confirmation = receipt?.confirmation;
  if (!receipt || receipt.form_id !== formId || typeof receipt.submission_key !== 'string'
    || receipt.submission_key.toLowerCase() !== key.toLowerCase() || typeof receipt.replayed !== 'boolean'
    || typeof receipt.submitted_at !== 'string' || !Number.isFinite(Date.parse(receipt.submitted_at))
    || !confirmation || typeof confirmation.message !== 'string' || !['message', 'page', 'redirect'].includes(confirmation.type)
    || (confirmation.type === 'page' && (typeof confirmation.page !== 'string' || !confirmation.page.startsWith('/') || confirmation.page.startsWith('//') || confirmation.page.includes('\\') || [...confirmation.page].some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)))
    || (confirmation.type === 'redirect' && (typeof confirmation.url !== 'string' || !URL.canParse(confirmation.url) || !['http:', 'https:'].includes(new URL(confirmation.url).protocol)))) {
    throw new FormApiError(0, 'invalid_response');
  }
  return receipt;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  try {
    return await apiRequest<T>(path, init);
  } catch (error) {
    if (error instanceof FormApiError) throw error;
    if (error instanceof ApiError) throw new FormApiError(error.status, error.code, error.message);
    throw new FormApiError(0, 'network_unavailable');
  }
}

function jsonRequest(method: 'POST' | 'PUT', input: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  };
}

export async function exportFormSubmissions(formId: string, search?: string, signal?: AbortSignal): Promise<import('@platform/api-client').FormSubmissionExport> {
  const parameters = new URLSearchParams();
  if (search) parameters.set('search', search);
  const query = parameters.size ? `?${parameters}` : '';
  const result = await request<import('@platform/api-client').FormSubmissionExport>(`/api/v1/admin/forms/${encodeURIComponent(formId)}/submissions/export${query}`, { signal });
  if (!result || typeof result.csv !== 'string' || !result.csv.startsWith('Submission key,Submitted at,Submitted by,Field,Occurrence,Value\r\n')
    || !Number.isSafeInteger(result.submission_count) || result.submission_count < 0 || result.submission_count > formExportPolicy.maximumSubmissions
    || (result.submission_count === 0) !== (result.csv === 'Submission key,Submitted at,Submitted by,Field,Occurrence,Value\r\n')
    || new TextEncoder().encode(JSON.stringify(result)).byteLength > formExportPolicy.maximumBytes) throw new FormApiError(0, 'invalid_response');
  return result;
}
