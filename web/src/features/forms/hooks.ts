'use client';

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationOptions,
} from '@tanstack/react-query';
import {
  createForm,
  getAdminForm,
  getPublicForm,
  listForms,
  listFormSubmissions,
  submitForm,
  updateForm,
} from './api';
import type {
  CreateFormInput,
  FormDefinition,
  FormListQuery,
  FormSubmissionPage,
  SubmitFormInput,
  SubmitFormResult,
  UpdateFormInput,
} from './types';

export const formQueryKeys = {
  all: ['forms'] as const,
  adminLists: ['forms', 'admin', 'list'] as const,
  adminList: (query: FormListQuery) => ['forms', 'admin', 'list', query] as const,
  adminDetail: (formId: string) => ['forms', 'admin', 'detail', formId] as const,
  submissions: (formId: string, limit: number, offset: number) =>
    ['forms', 'admin', formId, 'submissions', limit, offset] as const,
  publicDetail: (formSlug: string) => ['forms', 'public', formSlug] as const,
};

export function useAdminForms(query: FormListQuery) {
  return useQuery({
    queryKey: formQueryKeys.adminList(query),
    queryFn: ({ signal }) => listForms(query, signal),
  });
}

export function useCreateForm(
  options: Pick<UseMutationOptions<FormDefinition, Error, CreateFormInput>, 'onSuccess'> = {},
) {
  const queryClient = useQueryClient();
  return useMutation<FormDefinition, Error, CreateFormInput>({
    mutationFn: createForm,
    ...options,
    onSuccess: (data, variables, context, mutation) => {
      queryClient.setQueryData(formQueryKeys.adminDetail(data.id), data);
      queryClient.invalidateQueries({ queryKey: formQueryKeys.adminLists });
      options.onSuccess?.(data, variables, context, mutation);
    },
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
      queryClient.invalidateQueries({ queryKey: formQueryKeys.publicDetail(data.slug) });
      options.onSuccess?.(data, variables, context, mutation);
    },
  });
}

export function useFormSubmissions(formId: string, page: { limit: number; offset: number }) {
  return useQuery<FormSubmissionPage, Error>({
    queryKey: formQueryKeys.submissions(formId, page.limit, page.offset),
    queryFn: ({ signal }) => listFormSubmissions(formId, page, signal),
    enabled: formId !== '',
  });
}

export function usePublicForm(formSlug: string) {
  return useQuery({
    queryKey: formQueryKeys.publicDetail(formSlug),
    queryFn: ({ signal }) => getPublicForm(formSlug, signal),
    enabled: formSlug !== '',
  });
}

export function useSubmitForm(
  formSlug: string,
  options: Pick<UseMutationOptions<SubmitFormResult, Error, { input: SubmitFormInput; idempotencyKey: string }>, 'onSuccess'> = {},
) {
  return useMutation<SubmitFormResult, Error, { input: SubmitFormInput; idempotencyKey: string }>({
    mutationFn: ({ input, idempotencyKey }) => submitForm(formSlug, input, idempotencyKey),
    ...options,
  });
}
