'use client';

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationOptions,
} from '@tanstack/react-query';
import {
  getAdminForm,
  getPublicForm,
  listForms,
  listFormSubmissions,
  listFormDrafts,
  deleteFormDraft,
  getFormSubmission,
  redactFormSubmission,
  getFormSubmissionAudit,
  submitForm,
  updateForm,
} from './api.ts';
import type {
  FormDefinition,
  FormListQuery,
  FormSubmissionPage,
  FormDraftPage,
  FormSubmissionDetail,
  SubmitFormInput,
  SubmitFormResult,
  UpdateFormInput,
} from './types.ts';

export const formQueryKeys = {
  all: ['forms'] as const,
  adminLists: ['forms', 'admin', 'list'] as const,
  adminList: (query: FormListQuery) => ['forms', 'admin', 'list', query] as const,
  adminDetail: (formId: string) => ['forms', 'admin', 'detail', formId] as const,
  submissions: (formId: string, limit: number, offset: number, search: string) =>
    ['forms', 'admin', formId, 'submissions', limit, offset, search] as const,
  drafts: (formId: string, limit: number, offset: number, search: string) => ['forms', 'admin', formId, 'drafts', limit, offset, search] as const,
  submission: (formId: string, submissionKey: string) => ['forms', 'admin', formId, 'submission', submissionKey] as const,
  submissionAudit: (formId: string, submissionKey: string) => ['forms', 'admin', formId, 'submission-audit', submissionKey] as const,
  publicDetail: (formId: string) => ['forms', 'public', formId] as const,
};

export function useAdminForms(query: FormListQuery, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: formQueryKeys.adminList(query),
    queryFn: ({ signal }) => listForms(query, signal),
    enabled: options.enabled,
  });
}

export function useAdminForm(formId: string) {
  return useQuery({
    queryKey: formQueryKeys.adminDetail(formId),
    queryFn: ({ signal }) => getAdminForm(formId, signal),
    enabled: formId !== '',
  });
}

export function useUpdateForm(
  options: Pick<UseMutationOptions<FormDefinition, Error, { formId: string; input: UpdateFormInput }>, 'onSuccess'> = {},
) {
  const queryClient = useQueryClient();
  return useMutation<FormDefinition, Error, { formId: string; input: UpdateFormInput }>({
    mutationFn: ({ formId, input }) => updateForm(formId, input),
    ...options,
    onSuccess: (data, variables, context, mutation) => {
      queryClient.setQueryData(formQueryKeys.adminDetail(data.id), data);
      queryClient.invalidateQueries({ queryKey: formQueryKeys.adminLists });
      options.onSuccess?.(data, variables, context, mutation);
    },
  });
}

export function useFormSubmissions(formId: string, page: { limit: number; offset: number; search?: string }, enabled = true) {
  return useQuery<FormSubmissionPage, Error>({
    queryKey: formQueryKeys.submissions(formId, page.limit, page.offset, page.search ?? ''),
    queryFn: ({ signal }) => listFormSubmissions(formId, page, signal),
    enabled: enabled && formId !== '',
  });
}

export function useFormDrafts(formId: string, page: { limit: number; offset: number; search?: string }, enabled = true) {
  return useQuery<FormDraftPage, Error>({ queryKey: formQueryKeys.drafts(formId, page.limit, page.offset, page.search ?? ''), queryFn: ({ signal }) => listFormDrafts(formId, page, signal), enabled: enabled && formId !== '' });
}

export function useDeleteFormDraft() {
  const queryClient = useQueryClient();
  return useMutation<{ deleted: true }, Error, { formId: string; draftId: string; signal?: AbortSignal }>({
    networkMode: 'always',
    retry: false,
    mutationFn: ({ formId, draftId, signal }) => deleteFormDraft(formId, draftId, signal),
    onSettled: (_result, _error, variables) => { queryClient.invalidateQueries({ queryKey: ['forms', 'admin', variables.formId, 'drafts'] }); },
  });
}

export function useFormSubmission(formId: string, submissionKey: string) {
  return useQuery<FormSubmissionDetail, Error>({
    queryKey: formQueryKeys.submission(formId, submissionKey),
    queryFn: ({ signal }) => getFormSubmission(formId, submissionKey, signal),
    enabled: formId !== '' && submissionKey !== '',
  });
}

export function useRedactFormSubmission() {
  const queryClient = useQueryClient();
  return useMutation<{ state: 'redacted' }, Error, { formId: string; submissionKey: string; signal?: AbortSignal }>({
    mutationFn: ({ formId, submissionKey, signal }) => redactFormSubmission(formId, submissionKey, signal),
    networkMode: 'always',
    retry: false,
    onSettled: (_result, _error, variables) => {
      queryClient.invalidateQueries({ queryKey: ['forms', 'admin', variables.formId, 'submissions'] });
      queryClient.invalidateQueries({ queryKey: formQueryKeys.submission(variables.formId, variables.submissionKey) });
      queryClient.invalidateQueries({ queryKey: formQueryKeys.submissionAudit(variables.formId, variables.submissionKey) });
      queryClient.invalidateQueries({ queryKey: formQueryKeys.adminDetail(variables.formId) });
    },
  });
}

export function useFormSubmissionAudit(formId: string, submissionKey: string, offset = 0) {
  return useQuery({
    queryKey: [...formQueryKeys.submissionAudit(formId, submissionKey), offset],
    queryFn: ({ signal }) => getFormSubmissionAudit(formId, submissionKey, { limit: 20, offset }, signal),
    enabled: formId !== '' && submissionKey !== '',
  });
}

export function usePublicForm(formId: string, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: formQueryKeys.publicDetail(formId),
    queryFn: ({ signal }) => getPublicForm(formId, signal),
    enabled: formId !== '' && options.enabled !== false,
  });
}

export function useSubmitForm(
  formId: string,
  options: Pick<UseMutationOptions<SubmitFormResult, Error, { input: SubmitFormInput; idempotencyKey: string; draftToken?: string; draftVersion?: string; signal?: AbortSignal }>, 'onSuccess' | 'onError'> = {},
) {
  return useMutation<SubmitFormResult, Error, { input: SubmitFormInput; idempotencyKey: string; draftToken?: string; draftVersion?: string; signal?: AbortSignal }>({
    mutationFn: ({ input, idempotencyKey, draftToken, draftVersion, signal }) => submitForm(formId, input, idempotencyKey, draftToken, draftVersion, signal),
    networkMode: 'always',
    retry: false,
    ...options,
  });
}
