import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationOptions,
  type UseQueryOptions,
} from '@tanstack/react-query';
import type { components, operations } from './generated/openapi';

type Schemas = components['schemas'];

export type ApiInfo = Schemas['ApiInfo'];
export type AuthUser = Schemas['AuthUser'];
export type AuthSession = Schemas['AuthSession'];
export type BrowserAuthStartInput = Schemas['BrowserAuthStart'];
export type BrowserAuthStartResult = Schemas['BrowserAuthStartResult'];
export type BrowserAuthAuthorizeInput = Schemas['BrowserAuthAuthorize'];
export type BrowserAuthAuthorizeResult = Schemas['BrowserAuthAuthorizeResult'];
export type BrowserAuthExchangeInput = Schemas['BrowserAuthExchange'];
export type BrowserAuthExchangeResult = Schemas['BrowserAuthExchangeResult'];
export type Post = Schemas['Post'];
export type User = Schemas['User'];
export type UserPage = Schemas['UserPage'];
export type NetworkAccessPage = Schemas['NetworkAccessPage'];
export type PostPage = Schemas['PostPage'];
export type AdminPackage = Schemas['AdminPackage'];
export type AdminPackagePage = Schemas['AdminPackagePage'];
export type PackageScope = Schemas['PackageScope'];
export type UpdateAdminPackageStateInput = Schemas['UpdateAdminPackageState'];
export type AdminPackageListQuery = operations['listAdminPackages']['parameters']['query'];
export type AdminPackageScopeQuery = operations['getAdminPackage']['parameters']['query'];
export type AdminRoleSummary = Schemas['AdminRoleSummary'];
export type AdminRolePage = Schemas['AdminRolePage'];
export type AdminRole = Schemas['AdminRole'];
export type RoleKey = Schemas['RoleKey'];
export type RoleOverrideState = Schemas['RoleOverrideState'];
export type RoleCapabilityUpdate = Schemas['RoleCapabilityUpdate'];
export type UpdateAdminRoleInput = Schemas['UpdateAdminRole'];
export type AdminRoleScopeQuery = operations['getAdminRole']['parameters']['query'];
export type AdminAsset = Schemas['AdminAsset'];
export type AdminAssetPage = Schemas['AdminAssetPage'];
export type AssetKind = Schemas['AssetKind'];
export type AssetStatus = Schemas['AssetStatus'];
export type UpdateAdminAssetInput = Schemas['UpdateAdminAsset'];
export type UpdateAdminAssetStateInput = Schemas['UpdateAdminAssetState'];
export type AdminAssetListQuery = NonNullable<operations['listAdminAssets']['parameters']['query']>;
export type AdminAssetKindFilter = NonNullable<AdminAssetListQuery['kind']>;
export type AdminEnvironment = Schemas['AdminEnvironment'];
export type PlatformDashboard = Schemas['PlatformDashboard'];
export type PlatformSettings = Schemas['PlatformSettings'];
export type UpdatePlatformSettingsInput = Schemas['UpdatePlatformSettings'];
export type PageInfo = Schemas['PageInfo'];
export type PlatformNetwork = Schemas['PlatformNetwork'];
export type PlatformSite = Schemas['PlatformSite'];
export type PlatformNetworkPage = Schemas['PlatformNetworkPage'];
export type PlatformSitePage = Schemas['PlatformSitePage'];
export type PlatformUserSummary = Schemas['PlatformUserSummary'];
export type PlatformUser = Schemas['PlatformUser'];
export type PlatformUserPage = Schemas['PlatformUserPage'];
export type NetworkAdminUserSummary = Schemas['NetworkAdminUserSummary'];
export type NetworkAdminUser = Schemas['NetworkAdminUser'];
export type NetworkAdminUserPage = Schemas['NetworkAdminUserPage'];
export type CreateNetworkInput = Schemas['CreateNetwork'];
export type CreateSiteInput = Schemas['CreateSite'];
export type UpdateSiteInput = Schemas['UpdateSite'];
export type DatabaseTableColumn = Schemas['DatabaseTableColumn'];
export type DatabaseTableIndex = Schemas['DatabaseTableIndex'];
export type DatabaseTableConstraint = Schemas['DatabaseTableConstraint'];
export type DatabaseTablePolicy = Schemas['DatabaseTablePolicy'];
export type DatabaseTableData = Schemas['DatabaseTableData'];
export type DatabaseQueryResult = Schemas['DatabaseQueryResult'];
export type PlatformDatabaseReport = Schemas['PlatformDatabaseReport'];

export type ApiClientOptions = {
  baseUrl: string;
  accessToken?: () => string | undefined | Promise<string | undefined>;
  sitePath?: () => string | undefined;
  credentials?: RequestCredentials;
  requestTimeoutMs?: number;
};

const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;
const MAX_ACCESSIBLE_NETWORKS = 5_000;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export class ApiClient {
  constructor(private readonly options: ApiClientOptions) {}

  async request<T>(path: string, options?: RequestInit): Promise<T> {
    const headers = new Headers(options?.headers);
    const isFormData = typeof FormData !== 'undefined' && options?.body instanceof FormData;
    if (options?.body !== undefined && !isFormData && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const sitePath = this.options.sitePath?.();
    if (sitePath) {
      headers.set('X-AlumniCommons-Site-Path', sitePath);
    }
    const accessToken = await this.options.accessToken?.();
    if (accessToken) {
      headers.set('Authorization', `Bearer ${accessToken}`);
    }

    const requestController = new AbortController();
    let timedOut = false;
    const abortFromCaller = () => requestController.abort(options?.signal?.reason);
    if (options?.signal?.aborted) {
      abortFromCaller();
    } else {
      options?.signal?.addEventListener('abort', abortFromCaller, { once: true });
    }
    const timeoutId = setTimeout(() => {
      timedOut = true;
      requestController.abort();
    }, this.options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(`${this.options.baseUrl}${path}`, {
        ...options,
        headers,
        credentials: this.options.credentials,
        signal: requestController.signal,
      });
    } catch {
      if (timedOut) {
        throw new ApiError(0, 'request_timeout', 'The request timed out. Try again.');
      }
      if (options?.signal?.aborted) {
        throw new ApiError(0, 'request_cancelled', 'The request was cancelled.');
      }
      throw new ApiError(0, 'network_unavailable', 'The service is temporarily unavailable. Try again.');
    } finally {
      clearTimeout(timeoutId);
      options?.signal?.removeEventListener('abort', abortFromCaller);
    }
    if (response.status === 204) {
      return undefined as T;
    }
    if (!response.ok) {
      throw await apiError(response);
    }
    try {
      return (await response.json()) as T;
    } catch {
      throw new ApiError(
        response.status,
        'invalid_response',
        'The service returned an invalid response. Try again.',
      );
    }
  }
}

async function apiError(response: Response): Promise<ApiError> {
  let code = 'http_error';
  let message = response.statusText || 'The request failed.';
  try {
    const body = (await response.json()) as { error?: { code?: string; message?: string } };
    code = body.error?.code ?? code;
    message = body.error?.message ?? message;
  } catch {
    // A non-JSON error response still carries a useful HTTP status.
  }
  return new ApiError(response.status, code, message);
}

const browserApi = new ApiClient({
  baseUrl:
    typeof window === 'undefined'
      ? process.env.API_INTERNAL_URL || `http://localhost:${process.env.API_PORT || '8080'}`
      : '',
  credentials: 'include',
  sitePath: () => (typeof window === 'undefined' ? undefined : window.location.pathname),
});

export const queryKeys = {
  info: ['api', 'info'] as const,
  session: ['api', 'auth', 'session'] as const,
  users: ['api', 'users'] as const,
  accessibleNetworks: ['api', 'networks', 'accessible'] as const,
  posts: ['api', 'posts'] as const,
  adminEnvironment: ['api', 'admin', 'environment'] as const,
  adminPackages: ['api', 'admin', 'packages'] as const,
  adminPackageList: (query: AdminPackageListQuery) =>
    [
      'api',
      'admin',
      'packages',
      'list',
      query.scope_type,
      query.type ?? '',
      query.state ?? '',
      query.availability ?? '',
      query.search?.trim() ?? '',
      query.limit ?? 50,
      query.offset ?? 0,
    ] as const,
  adminPackage: (packageKey: string, scope: AdminPackageScopeQuery) =>
    [
      'api',
      'admin',
      'packages',
      'detail',
      packageKey,
      scope.scope_type,
    ] as const,
  adminRoles: ['api', 'admin', 'roles'] as const,
  adminRoleList: (scope: AdminRoleScopeQuery) =>
    ['api', 'admin', 'roles', 'list', scope.scope_type] as const,
  adminRole: (roleKey: RoleKey, scope: AdminRoleScopeQuery) =>
    ['api', 'admin', 'roles', 'detail', roleKey, scope.scope_type] as const,
  adminAssets: ['api', 'admin', 'assets'] as const,
  adminAssetList: (query: AdminAssetListQuery) =>
    [
      'api', 'admin', 'assets', 'list', query.kind ?? 'all', query.status ?? 'active',
      query.search?.trim() ?? '', query.limit ?? 50, query.offset ?? 0,
    ] as const,
  dashboard: ['api', 'admin', 'dashboard'] as const,
  settings: ['api', 'admin', 'settings'] as const,
  networks: ['api', 'admin', 'networks'] as const,
  sites: ['api', 'admin', 'sites'] as const,
  platformUsers: ['api', 'admin', 'platform', 'users'] as const,
  platformUser: (userId: string) => ['api', 'admin', 'platform', 'users', userId] as const,
  networkAdminUsers: ['api', 'admin', 'network', 'users'] as const,
  networkAdminUser: (userId: string) => ['api', 'admin', 'network', 'users', userId] as const,
  database: ['api', 'admin', 'database'] as const,
  databaseTable: (table: string, limit: number, offset: number) =>
    ['api', 'admin', 'database', table, limit, offset] as const,
};

export function useApiInfo(options?: Omit<UseQueryOptions<ApiInfo, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery({
    queryKey: queryKeys.info,
    queryFn: () => browserApi.request<ApiInfo>('/api/v1/info'),
    ...options,
  });
}

export function useAuthSession(
  options?: Omit<UseQueryOptions<AuthSession, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.session,
    queryFn: () => browserApi.request<AuthSession>('/api/v1/auth/session'),
    retry: false,
    ...options,
  });
}

export function useRequestOtp(
  options?: UseMutationOptions<Schemas['OtpResult'], ApiError, string>,
) {
  return useMutation({
    mutationFn: (email: string) =>
      browserApi.request<Schemas['OtpResult']>('/api/v1/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    ...options,
  });
}

export function useStartBrowserAuth(
  options?: UseMutationOptions<BrowserAuthStartResult, ApiError, BrowserAuthStartInput>,
) {
  return useMutation({
    mutationFn: (input) =>
      browserApi.request<BrowserAuthStartResult>('/api/v1/auth/browser/start', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    ...options,
  });
}

export function useAuthorizeBrowserAuth(
  options?: UseMutationOptions<
    BrowserAuthAuthorizeResult,
    ApiError,
    BrowserAuthAuthorizeInput
  >,
) {
  return useMutation({
    mutationFn: (input) =>
      browserApi.request<BrowserAuthAuthorizeResult>('/api/v1/auth/browser/authorize', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    ...options,
  });
}

export function useExchangeBrowserAuth(
  options?: UseMutationOptions<BrowserAuthExchangeResult, ApiError, BrowserAuthExchangeInput>,
) {
  return useMutation({
    mutationFn: (input) =>
      browserApi.request<BrowserAuthExchangeResult>('/api/v1/auth/browser/exchange', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    ...options,
  });
}

export function useVerifyOtp(
  options?: UseMutationOptions<AuthSession, ApiError, { email: string; code: string }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) =>
      browserApi.request<AuthSession>('/api/v1/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ ...input, client_type: 'web' }),
      }),
    ...options,
    onSuccess: (data, ...arguments_) => {
      queryClient.setQueryData(queryKeys.session, data);
      options?.onSuccess?.(data, ...arguments_);
    },
  });
}

export function useLogout(options?: UseMutationOptions<void, ApiError, void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => browserApi.request<void>('/api/v1/auth/logout', { method: 'POST' }),
    ...options,
    onSuccess: (...arguments_) => {
      queryClient.clear();
      options?.onSuccess?.(...arguments_);
    },
  });
}

export function useUsers(
  page: { limit: number; offset: number } = { limit: 30, offset: 0 },
) {
  return useQuery({
    queryKey: [...queryKeys.users, page.limit, page.offset],
    queryFn: () =>
      browserApi.request<UserPage>(
        `/api/v1/users?limit=${page.limit}&offset=${page.offset}`,
      ),
  });
}

export function useAccessibleNetworks({ enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.accessibleNetworks,
    queryFn: async () => {
      const limit = 200;
      const firstPage = await browserApi.request<NetworkAccessPage>(
        `/api/v1/networks?limit=${limit}&offset=0`,
      );
      if (firstPage.page.total > MAX_ACCESSIBLE_NETWORKS) {
        throw new ApiError(
          0,
          'result_too_large',
          'The Network list is too large to display. Narrower server-side lookup is required.',
        );
      }
      const itemsById = new Map(firstPage.items.map((item) => [item.id, item]));
      let fetched = firstPage.items.length;

      while (fetched < firstPage.page.total) {
        const page = await browserApi.request<NetworkAccessPage>(
          `/api/v1/networks?limit=${limit}&offset=${fetched}`,
        );
        if (page.items.length === 0) {
          break;
        }
        fetched += page.items.length;
        for (const item of page.items) {
          itemsById.set(item.id, item);
        }
      }

      if (itemsById.size !== firstPage.page.total) {
        throw new ApiError(
          0,
          'inconsistent_page',
          'The Network list changed while it was loading. Try again.',
        );
      }

      const items = [...itemsById.values()];
      return {
        items,
        page: { limit: items.length, offset: 0, total: firstPage.page.total },
      } satisfies NetworkAccessPage;
    },
    enabled,
  });
}

export function usePosts(
  page: { limit: number; offset: number } = { limit: 30, offset: 0 },
) {
  return useQuery({
    queryKey: [...queryKeys.posts, page.limit, page.offset],
    queryFn: () =>
      browserApi.request<PostPage>(
        `/api/v1/posts?limit=${page.limit}&offset=${page.offset}`,
      ),
  });
}

export function useCreatePost(
  options?: UseMutationOptions<Post, ApiError, Schemas['CreatePost']>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) =>
      browserApi.request<Post>('/api/v1/posts', { method: 'POST', body: JSON.stringify(input) }),
    ...options,
    onSuccess: (...arguments_) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.posts });
      options?.onSuccess?.(...arguments_);
    },
  });
}


export function useAdminEnvironment() {
  return useQuery({
    queryKey: queryKeys.adminEnvironment,
    queryFn: () => browserApi.request<AdminEnvironment>('/api/v1/admin/environment'),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
}

export function useAdminPackages(
  query: AdminPackageListQuery,
  options?: Omit<UseQueryOptions<AdminPackagePage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const normalizedQuery = { ...query, search: query.search?.trim() };
  return useQuery({
    queryKey: queryKeys.adminPackageList(normalizedQuery),
    queryFn: () =>
      browserApi.request<AdminPackagePage>(
        `/api/v1/admin/packages?${adminPackageQuery(normalizedQuery)}`,
      ),
    ...options,
  });
}

export function useAdminPackage(
  packageKey: string,
  scope: AdminPackageScopeQuery,
  options?: Omit<UseQueryOptions<AdminPackage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.adminPackage(packageKey, scope),
    queryFn: () =>
      browserApi.request<AdminPackage>(
        `/api/v1/admin/packages/${encodeURIComponent(packageKey)}?${adminPackageScopeQuery(scope)}`,
      ),
    enabled: packageKey !== '',
    ...options,
  });
}

export function useUpdateAdminPackageState(
  options?: UseMutationOptions<
    AdminPackage,
    ApiError,
    { packageKey: string; input: UpdateAdminPackageStateInput }
  >,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ packageKey, input }) =>
      browserApi.request<AdminPackage>(
        `/api/v1/admin/packages/${encodeURIComponent(packageKey)}/state`,
        { method: 'PUT', body: JSON.stringify(input) },
      ),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.setQueryData(
        queryKeys.adminPackage(variables.packageKey, scopeToQuery(data.selected_scope)),
        data,
      );
      queryClient.invalidateQueries({ queryKey: queryKeys.adminPackages });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useAdminRoles(
  scope: AdminRoleScopeQuery,
  options?: Omit<UseQueryOptions<AdminRolePage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.adminRoleList(scope),
    queryFn: () =>
      browserApi.request<AdminRolePage>(
        `/api/v1/admin/roles?${adminRoleScopeQuery(scope)}`,
      ),
    ...options,
  });
}

export function useAdminRole(
  roleKey: RoleKey,
  scope: AdminRoleScopeQuery,
  options?: Omit<UseQueryOptions<AdminRole, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.adminRole(roleKey, scope),
    queryFn: () =>
      browserApi.request<AdminRole>(
        `/api/v1/admin/roles/${encodeURIComponent(roleKey)}?${adminRoleScopeQuery(scope)}`,
      ),
    ...options,
  });
}

export function useUpdateAdminRole(
  options?: UseMutationOptions<
    AdminRole,
    ApiError,
    { roleKey: RoleKey; input: UpdateAdminRoleInput }
  >,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ roleKey, input }) =>
      browserApi.request<AdminRole>(
        `/api/v1/admin/roles/${encodeURIComponent(roleKey)}`,
        { method: 'PUT', body: JSON.stringify(input) },
      ),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      const scope = { scope_type: data.selected_scope } satisfies AdminRoleScopeQuery;
      queryClient.setQueryData(queryKeys.adminRole(variables.roleKey, scope), data);
      queryClient.invalidateQueries({ queryKey: queryKeys.adminRoles });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useAdminAssets(
  query: AdminAssetListQuery,
  options?: Omit<UseQueryOptions<AdminAssetPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const normalizedQuery = { ...query, search: query.search?.trim() };
  return useQuery({
    queryKey: queryKeys.adminAssetList(normalizedQuery),
    queryFn: () =>
      browserApi.request<AdminAssetPage>(
        `/api/v1/admin/assets?${adminAssetQuery(normalizedQuery)}`,
      ),
    ...options,
  });
}

export function useUploadAdminAsset(
  options?: UseMutationOptions<AdminAsset, ApiError, { file: File; altText?: string }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ file, altText = '' }) => {
      const body = new FormData();
      body.set('file', file);
      if (altText.trim()) body.set('alt_text', altText.trim());
      return browserApi.request<AdminAsset>('/api/v1/admin/assets', {
        method: 'POST',
        body,
        headers: { Accept: 'application/json' },
      });
    },
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.adminAssets });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useUpdateAdminAsset(
  options?: UseMutationOptions<AdminAsset, ApiError, { assetId: string; input: UpdateAdminAssetInput }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ assetId, input }) =>
      browserApi.request<AdminAsset>(`/api/v1/admin/assets/${encodeURIComponent(assetId)}`, {
        method: 'PATCH', body: JSON.stringify(input),
      }),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.adminAssets });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useUpdateAdminAssetState(
  options?: UseMutationOptions<Schemas['AdminAssetStateResult'], ApiError, UpdateAdminAssetStateInput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) =>
      browserApi.request<Schemas['AdminAssetStateResult']>('/api/v1/admin/assets/state', {
        method: 'PUT', body: JSON.stringify(input),
      }),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.adminAssets });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useDeleteAdminAsset(
  options?: UseMutationOptions<void, ApiError, { assetId: string; revision: string }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ assetId, revision }) =>
      browserApi.request<void>(`/api/v1/admin/assets/${encodeURIComponent(assetId)}`, {
        method: 'DELETE', body: JSON.stringify({ revision }),
      }),
    ...options,
    onSuccess: (...arguments_) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.adminAssets });
      options?.onSuccess?.(...arguments_);
    },
  });
}

function adminPackageQuery(query: AdminPackageListQuery): URLSearchParams {
  const parameters = adminPackageScopeQuery(query);
  if (query.type) parameters.set('type', query.type);
  if (query.state) parameters.set('state', query.state);
  if (query.availability) parameters.set('availability', query.availability);
  if (query.search) parameters.set('search', query.search);
  if (query.limit !== undefined) parameters.set('limit', String(query.limit));
  if (query.offset !== undefined) parameters.set('offset', String(query.offset));
  return parameters;
}

function adminPackageScopeQuery(scope: AdminPackageScopeQuery): URLSearchParams {
  return new URLSearchParams({ scope_type: scope.scope_type });
}

function adminRoleScopeQuery(scope: AdminRoleScopeQuery): URLSearchParams {
  return new URLSearchParams({ scope_type: scope.scope_type });
}

function adminAssetQuery(query: AdminAssetListQuery): URLSearchParams {
  const parameters = new URLSearchParams();
  if (query.kind) parameters.set('kind', query.kind);
  if (query.status) parameters.set('status', query.status);
  if (query.search) parameters.set('search', query.search);
  if (query.limit !== undefined) parameters.set('limit', String(query.limit));
  if (query.offset !== undefined) parameters.set('offset', String(query.offset));
  return parameters;
}

function scopeToQuery(scope: PackageScope): AdminPackageScopeQuery {
  return { scope_type: scope.scope_type };
}

export function usePlatformDashboard() {
  return useQuery({
    queryKey: queryKeys.dashboard,
    queryFn: () => browserApi.request<PlatformDashboard>('/api/v1/admin/platform/dashboard'),
  });
}

export function usePlatformSettings(
  options?: Omit<UseQueryOptions<PlatformSettings, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.settings,
    queryFn: () =>
      browserApi.request<PlatformSettings>('/api/v1/admin/platform/settings'),
    ...options,
  });
}

export function useUpdatePlatformSettings(
  options?: UseMutationOptions<PlatformSettings, ApiError, UpdatePlatformSettingsInput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) =>
      browserApi.request<PlatformSettings>('/api/v1/admin/platform/settings', {
        method: 'PUT',
        body: JSON.stringify(input),
      }),
    ...options,
    onSuccess: (data, ...arguments_) => {
      queryClient.setQueryData(queryKeys.settings, data);
      options?.onSuccess?.(data, ...arguments_);
    },
  });
}

export function usePlatformNetworks(
  page: { limit: number; offset: number; search?: string } = { limit: 100, offset: 0 },
  options?: Omit<UseQueryOptions<PlatformNetworkPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const search = page.search?.trim() ?? '';
  return useQuery({
    queryKey: [...queryKeys.networks, page.limit, page.offset, search],
    queryFn: () =>
      browserApi.request<PlatformNetworkPage>(
        `/api/v1/admin/platform/networks?limit=${page.limit}&offset=${page.offset}&search=${encodeURIComponent(search)}`,
      ),
    ...options,
  });
}

export function usePlatformSites(
  page: { limit: number; offset: number; search?: string; networkId?: string } = {
    limit: 100,
    offset: 0,
  },
  options?: Omit<UseQueryOptions<PlatformSitePage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const search = page.search?.trim() ?? '';
  const networkId = page.networkId?.trim() ?? '';
  return useQuery({
    queryKey: [...queryKeys.sites, page.limit, page.offset, search, networkId],
    queryFn: () =>
      browserApi.request<PlatformSitePage>(
        platformSitesPath(page.limit, page.offset, search, networkId),
      ),
    ...options,
  });
}

export function usePlatformUsers(
  page: { limit: number; offset: number; search?: string } = { limit: 100, offset: 0 },
  options?: Omit<UseQueryOptions<PlatformUserPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const search = page.search?.trim() ?? '';
  const query = new URLSearchParams({
    limit: String(page.limit),
    offset: String(page.offset),
    search,
  });
  return useQuery({
    queryKey: [...queryKeys.platformUsers, page.limit, page.offset, search],
    queryFn: () =>
      browserApi.request<PlatformUserPage>(`/api/v1/admin/platform/users?${query}`),
    ...options,
  });
}

export function usePlatformUser(
  userId: string,
  options?: Omit<UseQueryOptions<PlatformUser, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.platformUser(userId),
    queryFn: () => browserApi.request<PlatformUser>(`/api/v1/admin/platform/users/${userId}`),
    enabled: userId !== '',
    ...options,
  });
}

export function useNetworkAdminUsers(
  page: { limit: number; offset: number; search?: string } = { limit: 100, offset: 0 },
  options?: Omit<UseQueryOptions<NetworkAdminUserPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const search = page.search?.trim() ?? '';
  const query = new URLSearchParams({
    limit: String(page.limit),
    offset: String(page.offset),
    search,
  });
  return useQuery({
    queryKey: [...queryKeys.networkAdminUsers, page.limit, page.offset, search],
    queryFn: () =>
      browserApi.request<NetworkAdminUserPage>(`/api/v1/admin/network/users?${query}`),
    ...options,
  });
}

export function useNetworkAdminUser(
  userId: string,
  options?: Omit<UseQueryOptions<NetworkAdminUser, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.networkAdminUser(userId),
    queryFn: () => browserApi.request<NetworkAdminUser>(`/api/v1/admin/network/users/${userId}`),
    enabled: userId !== '',
    ...options,
  });
}

function platformSitesPath(
  limit: number,
  offset: number,
  search: string,
  networkId: string,
): string {
  const query = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
    search,
  });
  if (networkId) {
    query.set('network_id', networkId);
  }
  return `/api/v1/admin/platform/sites?${query}`;
}

function invalidatePlatform(queryClient: ReturnType<typeof useQueryClient>) {
  return () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
    queryClient.invalidateQueries({ queryKey: queryKeys.networks });
    queryClient.invalidateQueries({ queryKey: queryKeys.sites });
    queryClient.invalidateQueries({ queryKey: queryKeys.adminEnvironment });
  };
}

export function useCreatePlatformNetwork() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateNetworkInput) =>
      browserApi.request<Schemas['Resource']>('/api/v1/admin/platform/networks', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: invalidatePlatform(queryClient),
  });
}

export function useCreatePlatformSite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSiteInput) =>
      browserApi.request<Schemas['Resource']>('/api/v1/admin/platform/sites', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: invalidatePlatform(queryClient),
  });
}

export function useUpdatePlatformSite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ siteId, input }: { siteId: string; input: UpdateSiteInput }) =>
      browserApi.request<Schemas['Resource']>(`/api/v1/admin/platform/sites/${siteId}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      }),
    onSuccess: invalidatePlatform(queryClient),
  });
}

export function useSetNetworkPrimarySite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ networkId, siteId }: { networkId: string; siteId: string | null }) =>
      browserApi.request(`/api/v1/admin/platform/networks/${networkId}/primary-site`,
        siteId
          ? { method: 'PATCH', body: JSON.stringify({ site_id: siteId }) }
          : { method: 'DELETE' },
      ),
    onSuccess: invalidatePlatform(queryClient),
  });
}

export function usePlatformDatabaseReport() {
  return useQuery({
    queryKey: queryKeys.database,
    queryFn: () => browserApi.request<PlatformDatabaseReport>('/api/v1/admin/platform/database'),
  });
}

export function usePlatformDatabaseTable(
  table: string,
  page: { limit: number; offset: number },
  options?: Omit<UseQueryOptions<DatabaseTableData, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.databaseTable(table, page.limit, page.offset),
    queryFn: () =>
      browserApi.request<DatabaseTableData>(
        `/api/v1/admin/platform/database/tables/${encodeURIComponent(table)}?limit=${page.limit}&offset=${page.offset}`,
      ),
    enabled: table !== '',
    ...options,
  });
}

export function useExecutePlatformDatabaseQuery() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Schemas['DatabaseQueryInput']) =>
      browserApi.request<DatabaseQueryResult>('/api/v1/admin/platform/database/query', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.database }),
  });
}
