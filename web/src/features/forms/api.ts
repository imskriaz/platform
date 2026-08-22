import type {
  CreateFormInput,
  FormDefinition,
  FormListQuery,
  FormPage,
  FormSubmissionPage,
  SubmitFormInput,
  SubmitFormResult,
  UpdateFormInput,
} from './types';

export class FormApiError extends Error {
  constructor(
    public readonly status: number,
    message = 'The request could not be completed.',
  ) {
    super(message);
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

export function createForm(input: CreateFormInput): Promise<FormDefinition> {
  return request<FormDefinition>('/api/v1/admin/forms', jsonRequest('POST', input));
}

export function getAdminForm(formId: string, signal?: AbortSignal): Promise<FormDefinition> {
  return request<FormDefinition>(`/api/v1/admin/forms/${encodeURIComponent(formId)}`, { signal });
}

export function updateForm(formId: string, input: UpdateFormInput): Promise<FormDefinition> {
  return request<FormDefinition>(
    `/api/v1/admin/forms/${encodeURIComponent(formId)}`,
    jsonRequest('PUT', input),
  );
}

export function listFormSubmissions(
  formId: string,
  page: { limit: number; offset: number },
  signal?: AbortSignal,
): Promise<FormSubmissionPage> {
  const parameters = new URLSearchParams({ limit: String(page.limit), offset: String(page.offset) });
  return request<FormSubmissionPage>(
    `/api/v1/admin/forms/${encodeURIComponent(formId)}/submissions?${parameters}`,
    { signal },
  );
}

export function getPublicForm(formSlug: string, signal?: AbortSignal): Promise<FormDefinition> {
  return request<FormDefinition>(`/api/v1/forms/${encodeURIComponent(formSlug)}`, { signal });
}

export function submitForm(
  formSlug: string,
  input: SubmitFormInput,
  idempotencyKey: string,
): Promise<SubmitFormResult> {
  return request<SubmitFormResult>(
    `/api/v1/forms/${encodeURIComponent(formSlug)}/submissions`,
    {
      ...jsonRequest('POST', input),
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
    },
  );
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const timeout = AbortSignal.timeout(15_000);
  const response = await fetch(path, {
    ...init,
    credentials: 'include',
    signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
    headers: {
      Accept: 'application/json',
      ...init.headers,
    },
  });
  if (!response.ok) {
    throw new FormApiError(response.status);
  }
  return response.json() as Promise<T>;
}

function jsonRequest(method: 'POST' | 'PUT', input: unknown): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  };
}
