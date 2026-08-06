import { useQuery, useMutation, useQueryClient, UseQueryOptions, UseMutationOptions } from '@tanstack/react-query';
import {
  ApiInfo,
  Network,
  Site,
  User,
  Space,
  Member,
  PageBlock,
  FieldDef,
  Post,
  FormSubmission,
  CreateUserFormValues,
  CreateSpaceFormValues,
  CreatePostFormValues,
  ResolvedProfileSchema,
} from './types';
import type { components } from './generated/openapi';

export * from './types';
export type {
  paths as OpenAPIPaths,
  components as OpenAPIComponents,
  operations as OpenAPIOperations,
} from './generated/openapi';

export type PlatformDatabaseReport = components['schemas']['PlatformDatabaseReport'];
export type AdminContext = components['schemas']['AdminContext'];

const API_BASE = typeof window !== 'undefined'
  ? (process.env.NEXT_PUBLIC_API_URL || '')
  : (process.env.API_INTERNAL_URL || `http://localhost:${process.env.API_PORT || '8080'}`);

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
  });
  if (!res.ok) {
    let errMsg = `HTTP Error ${res.status}: ${res.statusText}`;
    try {
      const body = await res.json();
      if (body?.error?.message && typeof body.error.message === 'string') {
        errMsg = body.error.message;
      } else if (typeof body?.error === 'string') {
        errMsg = body.error;
      }
    } catch {
      // Ignore JSON parsing failure for non-JSON error pages
    }
    throw new Error(errMsg);
  }
  return res.json();
}

// --- Query & Mutation Hooks ---

export const queryKeys = {
  info: ['api', 'info'] as const,
  networks: ['api', 'networks'] as const,
  sites: ['api', 'sites'] as const,
  users: ['api', 'users'] as const,
  spaces: ['api', 'spaces'] as const,
  members: ['api', 'members'] as const,
  pages: ['api', 'pages'] as const,
  fields: ['api', 'fields'] as const,
  posts: ['api', 'posts'] as const,
  resolvedProfileSchema: ['api', 'profile-schema', 'resolved'] as const,
  platformDatabase: ['api', 'admin', 'platform', 'database'] as const,
  adminContext: ['api', 'admin', 'context'] as const,
};

export function useAdminContext(options?: Omit<UseQueryOptions<AdminContext, Error>, 'queryKey' | 'queryFn'>) {
  return useQuery<AdminContext, Error>({
    queryKey: queryKeys.adminContext,
    queryFn: () => fetchJson<AdminContext>('/api/v1/admin/context'),
    staleTime: 30_000,
    ...options,
  });
}

export function usePlatformDatabaseReport(options?: Omit<UseQueryOptions<PlatformDatabaseReport, Error>, 'queryKey' | 'queryFn'>) {
  return useQuery<PlatformDatabaseReport, Error>({
    queryKey: queryKeys.platformDatabase,
    queryFn: () => fetchJson<PlatformDatabaseReport>('/api/v1/admin/platform/database'),
    staleTime: 15_000,
    ...options,
  });
}

export function useResolvedProfileSchema(options?: Omit<UseQueryOptions<ResolvedProfileSchema, Error>, 'queryKey' | 'queryFn'>) {
  return useQuery<ResolvedProfileSchema, Error>({
    queryKey: queryKeys.resolvedProfileSchema,
    queryFn: () => fetchJson<ResolvedProfileSchema>('/api/v1/profile-schema/resolved'),
    ...options,
  });
}
export function useApiInfo(options?: Omit<UseQueryOptions<ApiInfo, Error>, 'queryKey' | 'queryFn'>) {
  return useQuery<ApiInfo, Error>({
    queryKey: queryKeys.info,
    queryFn: () => fetchJson<ApiInfo>('/api/v1/info'),
    ...options,
  });
}

export function useNetworks(options?: Omit<UseQueryOptions<Network[], Error>, 'queryKey' | 'queryFn'>) {
  return useQuery<Network[], Error>({
    queryKey: queryKeys.networks,
    queryFn: () => fetchJson<Network[]>('/api/v1/networks'),
    ...options,
  });
}

export function useSites(options?: Omit<UseQueryOptions<Site[], Error>, 'queryKey' | 'queryFn'>) {
  return useQuery<Site[], Error>({
    queryKey: queryKeys.sites,
    queryFn: () => fetchJson<Site[]>('/api/v1/sites'),
    ...options,
  });
}

export function useMembers(options?: Omit<UseQueryOptions<Member[], Error>, 'queryKey' | 'queryFn'>) {
  return useQuery<Member[], Error>({
    queryKey: queryKeys.members,
    queryFn: () => fetchJson<Member[]>('/api/v1/members'),
    ...options,
  });
}

export function usePages(options?: Omit<UseQueryOptions<PageBlock[], Error>, 'queryKey' | 'queryFn'>) {
  return useQuery<PageBlock[], Error>({
    queryKey: queryKeys.pages,
    queryFn: () => fetchJson<PageBlock[]>('/api/v1/pages'),
    ...options,
  });
}

export function useFields(options?: Omit<UseQueryOptions<FieldDef[], Error>, 'queryKey' | 'queryFn'>) {
  return useQuery<FieldDef[], Error>({
    queryKey: queryKeys.fields,
    queryFn: () => fetchJson<FieldDef[]>('/api/v1/fields'),
    ...options,
  });
}

export function useUsers(options?: Omit<UseQueryOptions<User[], Error>, 'queryKey' | 'queryFn'>) {
  return useQuery<User[], Error>({
    queryKey: queryKeys.users,
    queryFn: () => fetchJson<User[]>('/api/v1/users'),
    ...options,
  });
}

export function useCreateUser(options?: UseMutationOptions<User, Error, CreateUserFormValues>) {
  const queryClient = useQueryClient();
  return useMutation<User, Error, CreateUserFormValues>({
    mutationFn: (newVal) =>
      fetchJson<User>('/api/v1/users', {
        method: 'POST',
        body: JSON.stringify(newVal),
      }),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.users });
      options?.onSuccess?.(...args);
    },
    ...options,
  });
}

export function useSpaces(options?: Omit<UseQueryOptions<Space[], Error>, 'queryKey' | 'queryFn'>) {
  return useQuery<Space[], Error>({
    queryKey: queryKeys.spaces,
    queryFn: () => fetchJson<Space[]>('/api/v1/spaces'),
    ...options,
  });
}

export function useCreateSpace(options?: UseMutationOptions<Space, Error, CreateSpaceFormValues>) {
  const queryClient = useQueryClient();
  return useMutation<Space, Error, CreateSpaceFormValues>({
    mutationFn: (newVal) =>
      fetchJson<Space>('/api/v1/spaces', {
        method: 'POST',
        body: JSON.stringify(newVal),
      }),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.spaces });
      options?.onSuccess?.(...args);
    },
    ...options,
  });
}

export function usePosts(options?: Omit<UseQueryOptions<Post[], Error>, 'queryKey' | 'queryFn'>) {
  return useQuery<Post[], Error>({
    queryKey: queryKeys.posts,
    queryFn: () => fetchJson<Post[]>('/api/v1/posts'),
    ...options,
  });
}

export function useCreatePost(options?: UseMutationOptions<Post, Error, CreatePostFormValues>) {
  const queryClient = useQueryClient();
  return useMutation<Post, Error, CreatePostFormValues>({
    mutationFn: (newVal) =>
      fetchJson<Post>('/api/v1/posts', {
        method: 'POST',
        body: JSON.stringify(newVal),
      }),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.posts });
      options?.onSuccess?.(...args);
    },
    ...options,
  });
}

export function useSubmitForm(options?: UseMutationOptions<FormSubmission, Error, { form_post_id: string }>) {
  return useMutation<FormSubmission, Error, { form_post_id: string }>({
    mutationFn: (payload) =>
      fetchJson<FormSubmission>('/api/v1/forms/submissions', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    ...options,
  });
}
