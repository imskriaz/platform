import { useQuery, useMutation, useQueryClient, UseQueryOptions, UseMutationOptions } from '@tanstack/react-query';
import type {
  CreateUserFormValues,
  CreateSpaceFormValues,
  CreatePostFormValues,
} from './types';
import type { components } from './generated/openapi';

export * from './types';
export type {
  paths as OpenAPIPaths,
  components as OpenAPIComponents,
  operations as OpenAPIOperations,
} from './generated/openapi';

// The generated OpenAPI contract is the single authority for every endpoint.
// These aliases keep call sites readable.
export type ApiInfo = components['schemas']['TenantContext'];
export type Network = components['schemas']['Network'];
export type TenantSite = components['schemas']['TenantSite'];
export type User = components['schemas']['User'];
export type Member = components['schemas']['Member'];
export type Space = components['schemas']['Space'];
export type Post = components['schemas']['Post'];
export type FieldDef = components['schemas']['FieldDef'];
export type FormSubmission = components['schemas']['FormSubmission'];
export type MemberProfile = components['schemas']['MemberProfile'];
export type MemberProfileField = components['schemas']['MemberProfileField'];
export type MemberProfileValueInput = components['schemas']['MemberProfileValueInput'];
export type MemberProfileUpdate = components['schemas']['MemberProfileUpdate'];
export type ProfileVisibility = components['schemas']['MemberProfileField']['visibility'];
export type AuthAccount = components['schemas']['AuthAccount'];
export type RequestOtpResponse = components['schemas']['OtpRequestResult'];
export type VerifyOtpInput = components['schemas']['OtpVerifyInput'];
export type VerifyOtpResponse = components['schemas']['VerifyOtpResult'];
export type AuthSession = components['schemas']['AuthSession'];
export type SsoTicketInput = components['schemas']['SsoTicketInput'];
export type SsoTicketResult = components['schemas']['SsoTicketResult'];
export type SsoExchangeInput = components['schemas']['SsoExchangeInput'];
export type PlatformDatabaseReport = components['schemas']['PlatformDatabaseReport'];
export type DatabaseTableData = components['schemas']['DatabaseTableData'];
export type DatabaseQueryInput = components['schemas']['DatabaseQueryInput'];
export type DatabaseQueryResult = components['schemas']['DatabaseQueryResult'];
export type PlatformDashboardSummary = components['schemas']['PlatformDashboardSummary'];
export type PlatformNetwork = components['schemas']['PlatformNetwork'];
export type PlatformNetworkPage = components['schemas']['PlatformNetworkPage'];
export type PlatformSite = components['schemas']['PlatformSite'];
export type PlatformSitePage = components['schemas']['PlatformSitePage'];
export type CreatePlatformNetworkInput = components['schemas']['CreatePlatformNetwork'];
export type CreatePlatformSiteInput = components['schemas']['CreatePlatformSite'];
export type UpdatePlatformSiteInput = components['schemas']['UpdatePlatformSite'];
export type PlatformResourceResult = components['schemas']['PlatformResourceResult'];
export type PrimarySiteResult = components['schemas']['PrimarySiteResult'];
export type AdminContext = components['schemas']['AdminContext'];
export type AdminScopeInfo = components['schemas']['AdminScope'];
export type DashboardSummary = components['schemas']['DashboardSummary'];
export type AuditEntry = components['schemas']['Audit'];
export type AuditPage = components['schemas']['AuditPage'];
export type ResolvedProfileSchema = components['schemas']['ResolvedProfileSchema'];
export type ProfileSchemaField = components['schemas']['ProfileField'];
export type ProfileSchemaSection = components['schemas']['ProfileSection'];
export type NetworkProfileDraft = components['schemas']['NetworkProfileDraft'];
export type NetworkProfileDraftInput = components['schemas']['NetworkProfileDraftInput'];

const API_BASE = typeof window !== 'undefined'
  ? (process.env.NEXT_PUBLIC_API_URL || '')
  : (process.env.API_INTERNAL_URL || `http://localhost:${process.env.API_PORT || '8080'}`);

// ApiError preserves the HTTP status and the server's stable problem code so
// consumers can branch on 401/403/404/409 instead of parsing message text.
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function fetchJson<T>(url: string, options?: RequestInit): Promise<T> {
  const headers = new Headers(options?.headers);
  if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (typeof window !== 'undefined') headers.set('X-AlumniCommons-Site-Path', window.location.pathname);
  const res = await fetch(`${API_BASE}${url}`, {
    ...options,
    credentials: 'include',
    headers,
  });
  if (res.status === 204) {
    return undefined as T;
  }
  if (!res.ok) {
    let code = 'http_error';
    let message = `HTTP Error ${res.status}: ${res.statusText}`;
    try {
      const body = await res.json();
      if (body?.error && typeof body.error === 'object') {
        if (typeof body.error.code === 'string') code = body.error.code;
        if (typeof body.error.message === 'string') message = body.error.message;
      } else if (typeof body?.error === 'string') {
        message = body.error;
      }
    } catch {
      // Non-JSON error page: keep the HTTP status message.
    }
    throw new ApiError(res.status, code, message);
  }
  return res.json();
}

// --- Query & Mutation Hooks ---

export const queryKeys = {
  info: ['api', 'info'] as const,
  users: ['api', 'users'] as const,
  spaces: ['api', 'spaces'] as const,
  members: ['api', 'members'] as const,
  posts: ['api', 'posts'] as const,
  adminContext: ['api', 'admin', 'context'] as const,
  platformDatabase: ['api', 'admin', 'platform', 'database'] as const,
  platformDatabaseTable: (table: string, limit: number, offset: number) => ['api', 'admin', 'platform', 'database', 'tables', table, limit, offset] as const,
  platformDashboard: ['api', 'admin', 'platform', 'dashboard'] as const,
  platformNetworks: ['api', 'admin', 'platform', 'networks'] as const,
  platformSites: ['api', 'admin', 'platform', 'sites'] as const,
  adminDashboard: (scope: string, id: string) => ['api', 'admin', scope, id, 'dashboard'] as const,
  adminAudit: (scope: string, id: string) => ['api', 'admin', scope, id, 'audit'] as const,
  profileDraft: (networkId: string) => ['api', 'admin', 'network', networkId, 'profile-draft'] as const,
  resolvedProfileSchema: ['api', 'profile-schema', 'resolved'] as const,
  memberProfile: (slug: string) => ['api', 'members', slug] as const,
  myProfile: ['api', 'me', 'profile'] as const,
  authSession: ['api', 'auth', 'session'] as const,
};

export function useApiInfo(options?: Omit<UseQueryOptions<ApiInfo, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery<ApiInfo, ApiError>({
    queryKey: queryKeys.info,
    queryFn: () => fetchJson<ApiInfo>('/api/v1/info'),
    ...options,
  });
}

export function usePlatformDatabaseTable(table: string, page: { limit: number; offset: number }, options?: Omit<UseQueryOptions<DatabaseTableData, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery<DatabaseTableData, ApiError>({
    queryKey: queryKeys.platformDatabaseTable(table, page.limit, page.offset),
    queryFn: () => fetchJson<DatabaseTableData>(`/api/v1/admin/platform/database/tables/${encodeURIComponent(table)}?limit=${page.limit}&offset=${page.offset}`),
    enabled: table !== '',
    ...options,
  });
}

export function useExecutePlatformDatabaseQuery(options?: UseMutationOptions<DatabaseQueryResult, ApiError, DatabaseQueryInput>) {
  const queryClient = useQueryClient();
  return useMutation<DatabaseQueryResult, ApiError, DatabaseQueryInput>({
    ...options,
    mutationFn: (input) => fetchJson<DatabaseQueryResult>('/api/v1/admin/platform/database/query', {
      method: 'POST', body: JSON.stringify(input),
    }),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.platformDatabase });
      queryClient.invalidateQueries({ queryKey: ['api', 'admin', 'platform', 'database', 'tables'] });
      options?.onSuccess?.(...args);
    },
  });
}

export function useAdminContext(options?: Omit<UseQueryOptions<AdminContext, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery<AdminContext, ApiError>({
    queryKey: queryKeys.adminContext,
    queryFn: () => fetchJson<AdminContext>('/api/v1/admin/context'),
    staleTime: 30_000,
    ...options,
  });
}

export function usePlatformDatabaseReport(options?: Omit<UseQueryOptions<PlatformDatabaseReport, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery<PlatformDatabaseReport, ApiError>({
    queryKey: queryKeys.platformDatabase,
    queryFn: () => fetchJson<PlatformDatabaseReport>('/api/v1/admin/platform/database'),
    staleTime: 15_000,
    ...options,
  });
}

export function usePlatformDashboard(options?: Omit<UseQueryOptions<PlatformDashboardSummary, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery<PlatformDashboardSummary, ApiError>({
    queryKey: queryKeys.platformDashboard,
    queryFn: () => fetchJson<PlatformDashboardSummary>('/api/v1/admin/platform/dashboard'),
    staleTime: 15_000,
    ...options,
  });
}

export function usePlatformNetworks(options?: Omit<UseQueryOptions<PlatformNetworkPage, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery<PlatformNetworkPage, ApiError>({
    queryKey: queryKeys.platformNetworks,
    queryFn: () => fetchJson<PlatformNetworkPage>('/api/v1/admin/platform/networks?limit=100'),
    staleTime: 15_000,
    ...options,
  });
}

export function usePlatformSites(options?: Omit<UseQueryOptions<PlatformSitePage, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery<PlatformSitePage, ApiError>({
    queryKey: queryKeys.platformSites,
    queryFn: () => fetchJson<PlatformSitePage>('/api/v1/admin/platform/sites?limit=100'),
    staleTime: 15_000,
    ...options,
  });
}

export function useCreatePlatformNetwork(options?: UseMutationOptions<PlatformResourceResult, ApiError, CreatePlatformNetworkInput>) {
  const queryClient = useQueryClient();
  return useMutation<PlatformResourceResult, ApiError, CreatePlatformNetworkInput>({
    ...options,
    mutationFn: (input) => fetchJson<PlatformResourceResult>('/api/v1/admin/platform/networks', {
      method: 'POST', body: JSON.stringify(input),
    }),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.platformDashboard });
      queryClient.invalidateQueries({ queryKey: queryKeys.platformNetworks });
      queryClient.invalidateQueries({ queryKey: queryKeys.platformSites });
      options?.onSuccess?.(...args);
    },
  });
}

export function useCreatePlatformSite(options?: UseMutationOptions<PlatformResourceResult, ApiError, CreatePlatformSiteInput>) {
  const queryClient = useQueryClient();
  return useMutation<PlatformResourceResult, ApiError, CreatePlatformSiteInput>({
    ...options,
    mutationFn: (input) => fetchJson<PlatformResourceResult>('/api/v1/admin/platform/sites', {
      method: 'POST', body: JSON.stringify(input),
    }),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.platformDashboard });
      queryClient.invalidateQueries({ queryKey: queryKeys.platformNetworks });
      queryClient.invalidateQueries({ queryKey: queryKeys.platformSites });
      queryClient.invalidateQueries({ queryKey: queryKeys.info });
      options?.onSuccess?.(...args);
    },
  });
}

export function useUpdatePlatformSite(options?: UseMutationOptions<PlatformResourceResult, ApiError, { siteId: string; input: UpdatePlatformSiteInput }>) {
  const queryClient = useQueryClient();
  return useMutation<PlatformResourceResult, ApiError, { siteId: string; input: UpdatePlatformSiteInput }>({
    ...options,
    mutationFn: ({ siteId, input }) => fetchJson<PlatformResourceResult>(`/api/v1/admin/platform/sites/${siteId}`, {
      method: 'PATCH', body: JSON.stringify(input),
    }),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.platformDashboard });
      queryClient.invalidateQueries({ queryKey: queryKeys.platformNetworks });
      queryClient.invalidateQueries({ queryKey: queryKeys.platformSites });
      queryClient.invalidateQueries({ queryKey: queryKeys.info });
      options?.onSuccess?.(...args);
    },
  });
}

export function useSetNetworkPrimarySite(options?: UseMutationOptions<PrimarySiteResult, ApiError, { networkId: string; siteId: string | null }>) {
  const queryClient = useQueryClient();
  return useMutation<PrimarySiteResult, ApiError, { networkId: string; siteId: string | null }>({
    ...options,
    mutationFn: ({ networkId, siteId }) => fetchJson<PrimarySiteResult>(
      `/api/v1/admin/platform/networks/${networkId}/primary-site`,
      siteId === null
        ? { method: 'DELETE' }
        : { method: 'PATCH', body: JSON.stringify({ site_id: siteId }) },
    ),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.platformDashboard });
      queryClient.invalidateQueries({ queryKey: queryKeys.platformNetworks });
      queryClient.invalidateQueries({ queryKey: queryKeys.platformSites });
      queryClient.invalidateQueries({ queryKey: queryKeys.info });
      options?.onSuccess?.(...args);
    },
  });
}

export function useAdminDashboard(scope: 'network' | 'site', id: string, options?: Omit<UseQueryOptions<DashboardSummary, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery<DashboardSummary, ApiError>({
    queryKey: queryKeys.adminDashboard(scope, id),
    queryFn: () => fetchJson<DashboardSummary>(`/api/v1/admin/${scope}/${id}/dashboard`),
    enabled: id !== '',
    staleTime: 15_000,
    ...options,
  });
}

export function useAdminAudit(scope: 'network' | 'site', id: string, limit = 10, options?: Omit<UseQueryOptions<AuditPage, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery<AuditPage, ApiError>({
    queryKey: queryKeys.adminAudit(scope, id),
    queryFn: () => fetchJson<AuditPage>(`/api/v1/admin/${scope}/${id}/audit?limit=${limit}`),
    enabled: id !== '',
    staleTime: 15_000,
    ...options,
  });
}

// --- Network profile schema builder (draft, preview, publish) ---

// The resolved profile schema for the current Site (public read).
export function useResolvedProfileSchema(options?: Omit<UseQueryOptions<ResolvedProfileSchema, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery<ResolvedProfileSchema, ApiError>({
    queryKey: queryKeys.resolvedProfileSchema,
    queryFn: () => fetchJson<ResolvedProfileSchema>('/api/v1/profile-schema/resolved'),
    ...options,
  });
}

export function useProfileDraft(networkId: string, options?: Omit<UseQueryOptions<NetworkProfileDraft, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery<NetworkProfileDraft, ApiError>({
    queryKey: queryKeys.profileDraft(networkId),
    queryFn: () => fetchJson<NetworkProfileDraft>(`/api/v1/admin/network/${networkId}/profile-schema/draft`),
    enabled: networkId !== '',
    retry: false,
    ...options,
  });
}

export function useSaveProfileDraft(networkId: string, options?: UseMutationOptions<NetworkProfileDraft, ApiError, NetworkProfileDraftInput & { binding_id?: string }>) {
  const queryClient = useQueryClient();
  return useMutation<NetworkProfileDraft, ApiError, NetworkProfileDraftInput & { binding_id?: string }>({
    ...options,
    mutationFn: (input) => {
      const { binding_id: bindingId, ...body } = input;
      return fetchJson<NetworkProfileDraft>(
        bindingId
          ? `/api/v1/admin/network/${networkId}/profile-schema/draft/${bindingId}`
          : `/api/v1/admin/network/${networkId}/profile-schema/draft`,
        { method: bindingId ? 'PUT' : 'POST', body: JSON.stringify(body) },
      );
    },
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.profileDraft(networkId) });
      options?.onSuccess?.(...args);
    },
  });
}

export function usePublishProfileDraft(networkId: string, options?: UseMutationOptions<ResolvedProfileSchema, ApiError, { binding_id: string }>) {
  const queryClient = useQueryClient();
  return useMutation<ResolvedProfileSchema, ApiError, { binding_id: string }>({
    ...options,
    mutationFn: ({ binding_id: bindingId }) =>
      fetchJson<ResolvedProfileSchema>(`/api/v1/admin/network/${networkId}/profile-schema/draft/${bindingId}/publish`, {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.profileDraft(networkId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.resolvedProfileSchema });
      options?.onSuccess?.(...args);
    },
  });
}

// --- Tenant directory and content ---

export function useUsers(options?: Omit<UseQueryOptions<User[], ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery<User[], ApiError>({
    queryKey: queryKeys.users,
    queryFn: () => fetchJson<User[]>('/api/v1/users'),
    ...options,
  });
}

export function useCreateUser(options?: UseMutationOptions<User, ApiError, CreateUserFormValues>) {
  const queryClient = useQueryClient();
  return useMutation<User, ApiError, CreateUserFormValues>({
    ...options,
    mutationFn: (newVal) =>
      fetchJson<User>('/api/v1/users', {
        method: 'POST',
        body: JSON.stringify(newVal),
      }),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.users });
      queryClient.invalidateQueries({ queryKey: queryKeys.members });
      options?.onSuccess?.(...args);
    },
  });
}

export function useSpaces(options?: Omit<UseQueryOptions<Space[], ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery<Space[], ApiError>({
    queryKey: queryKeys.spaces,
    queryFn: () => fetchJson<Space[]>('/api/v1/spaces'),
    ...options,
  });
}

export function useCreateSpace(options?: UseMutationOptions<Space, ApiError, CreateSpaceFormValues>) {
  const queryClient = useQueryClient();
  return useMutation<Space, ApiError, CreateSpaceFormValues>({
    ...options,
    mutationFn: (newVal) =>
      fetchJson<Space>('/api/v1/spaces', {
        method: 'POST',
        body: JSON.stringify(newVal),
      }),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.spaces });
      options?.onSuccess?.(...args);
    },
  });
}

export function usePosts(options?: Omit<UseQueryOptions<Post[], ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery<Post[], ApiError>({
    queryKey: queryKeys.posts,
    queryFn: () => fetchJson<Post[]>('/api/v1/posts'),
    ...options,
  });
}

export function useCreatePost(options?: UseMutationOptions<Post, ApiError, CreatePostFormValues>) {
  const queryClient = useQueryClient();
  return useMutation<Post, ApiError, CreatePostFormValues>({
    ...options,
    mutationFn: (newVal) =>
      fetchJson<Post>('/api/v1/posts', {
        method: 'POST',
        body: JSON.stringify(newVal),
      }),
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.posts });
      options?.onSuccess?.(...args);
    },
  });
}

export function useSubmitForm(options?: UseMutationOptions<FormSubmission, ApiError, { form_post_id: string }>) {
  return useMutation<FormSubmission, ApiError, { form_post_id: string }>({
    ...options,
    mutationFn: (payload) =>
      fetchJson<FormSubmission>('/api/v1/forms/submissions', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
  });
}

// --- Member profiles ---

export function useMemberProfile(slug: string, options?: Omit<UseQueryOptions<Member, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery<Member, ApiError>({
    queryKey: queryKeys.memberProfile(slug),
    queryFn: () => fetchJson<Member>(`/api/v1/members/${encodeURIComponent(slug)}`),
    enabled: slug !== '',
    ...options,
  });
}

export function useMyProfile(options?: Omit<UseQueryOptions<MemberProfile, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery<MemberProfile, ApiError>({
    queryKey: queryKeys.myProfile,
    queryFn: () => fetchJson<MemberProfile>('/api/v1/me/profile'),
    ...options,
  });
}

export function useUpdateMyProfile(options?: UseMutationOptions<MemberProfile, ApiError, MemberProfileUpdate>) {
  const queryClient = useQueryClient();
  return useMutation<MemberProfile, ApiError, MemberProfileUpdate>({
    ...options,
    mutationFn: (input) =>
      fetchJson<MemberProfile>('/api/v1/me/profile', {
        method: 'PUT',
        body: JSON.stringify(input),
      }),
    onSuccess: (data, ...args) => {
      queryClient.setQueryData(queryKeys.myProfile, data);
      if (data.member_slug) {
        queryClient.invalidateQueries({ queryKey: queryKeys.memberProfile(data.member_slug) });
      }
      options?.onSuccess?.(data, ...args);
    },
  });
}

// --- Authentication (passwordless email OTP) ---

export function useAuthSession(options?: Omit<UseQueryOptions<AuthSession, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery<AuthSession, ApiError>({
    queryKey: queryKeys.authSession,
    queryFn: () => fetchJson<AuthSession>('/api/v1/auth/session'),
    staleTime: 30_000,
    retry: false,
    ...options,
  });
}

export function useRequestOtp(options?: UseMutationOptions<RequestOtpResponse, ApiError, string>) {
  return useMutation<RequestOtpResponse, ApiError, string>({
    ...options,
    mutationFn: (email) =>
      fetchJson<RequestOtpResponse>('/api/v1/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
  });
}

export function useVerifyOtp(options?: UseMutationOptions<VerifyOtpResponse, ApiError, VerifyOtpInput>) {
  const queryClient = useQueryClient();
  return useMutation<VerifyOtpResponse, ApiError, VerifyOtpInput>({
    ...options,
    mutationFn: (input) =>
      fetchJson<VerifyOtpResponse>('/api/v1/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (data, ...args) => {
      const session: AuthSession = {
        authenticated: true,
        account: data.account,
        scope: data.scope,
        expires_at: data.expires_at,
      };
      queryClient.setQueryData(queryKeys.authSession, session);
      queryClient.invalidateQueries({ queryKey: queryKeys.adminContext });
      options?.onSuccess?.(data, ...args);
    },
  });
}

export function useIssueSsoTicket(options?: UseMutationOptions<SsoTicketResult, ApiError, SsoTicketInput>) {
  return useMutation<SsoTicketResult, ApiError, SsoTicketInput>({
    ...options,
    mutationFn: (input) =>
      fetchJson<SsoTicketResult>('/api/v1/auth/sso/ticket', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
  });
}

export function useExchangeSsoTicket(options?: UseMutationOptions<VerifyOtpResponse, ApiError, SsoExchangeInput>) {
  const queryClient = useQueryClient();
  return useMutation<VerifyOtpResponse, ApiError, SsoExchangeInput>({
    ...options,
    mutationFn: (input) =>
      fetchJson<VerifyOtpResponse>('/api/v1/auth/sso/exchange', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: (data, ...args) => {
      queryClient.setQueryData(queryKeys.authSession, {
        authenticated: true,
        account: data.account,
        scope: data.scope,
        expires_at: data.expires_at,
      } satisfies AuthSession);
      queryClient.invalidateQueries({ queryKey: queryKeys.adminContext });
      options?.onSuccess?.(data, ...args);
    },
  });
}

export function useLogout(options?: UseMutationOptions<void, ApiError, void>) {
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, void>({
    ...options,
    mutationFn: () =>
      fetchJson<void>('/api/v1/auth/logout', { method: 'POST' }),
    onSuccess: (...args) => {
      queryClient.setQueryData(queryKeys.authSession, { authenticated: false } satisfies AuthSession);
      queryClient.invalidateQueries({ queryKey: queryKeys.adminContext });
      options?.onSuccess?.(...args);
    },
  });
}
