import type { ApiOperationId } from '@alumnicommons/api-client';

export type ApiMethod = 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT';

export type OperationContract = {
  operationId: ApiOperationId;
  method: ApiMethod;
  path: `/${string}`;
};

export type MatchedOperation = {
  contract: OperationContract;
  pathParameters: Readonly<Record<string, string>>;
};

export const getApiInfoOperation = Object.freeze({
  operationId: 'getApiInfo',
  method: 'GET',
  path: '/info',
} satisfies OperationContract);

export const requestOtpOperation = Object.freeze({
  operationId: 'requestOtp',
  method: 'POST',
  path: '/auth/otp/request',
} satisfies OperationContract);

export const startBrowserAuthOperation = Object.freeze({
  operationId: 'startBrowserAuth',
  method: 'POST',
  path: '/auth/browser/start',
} satisfies OperationContract);

export const authorizeBrowserAuthOperation = Object.freeze({
  operationId: 'authorizeBrowserAuth',
  method: 'POST',
  path: '/auth/browser/authorize',
} satisfies OperationContract);

export const exchangeBrowserAuthOperation = Object.freeze({
  operationId: 'exchangeBrowserAuth',
  method: 'POST',
  path: '/auth/browser/exchange',
} satisfies OperationContract);

export const verifyOtpOperation = Object.freeze({
  operationId: 'verifyOtp',
  method: 'POST',
  path: '/auth/otp/verify',
} satisfies OperationContract);

export const getAuthSessionOperation = Object.freeze({
  operationId: 'getAuthSession',
  method: 'GET',
  path: '/auth/session',
} satisfies OperationContract);

export const logoutOperation = Object.freeze({
  operationId: 'logout',
  method: 'POST',
  path: '/auth/logout',
} satisfies OperationContract);

export const listUsersOperation = Object.freeze({
  operationId: 'listUsers',
  method: 'GET',
  path: '/users',
} satisfies OperationContract);

export const listAccessibleNetworksOperation = Object.freeze({
  operationId: 'listAccessibleNetworks',
  method: 'GET',
  path: '/networks',
} satisfies OperationContract);

export const listFieldGroupsOperation = Object.freeze({
  operationId: 'listFieldGroups',
  method: 'GET',
  path: '/fields',
} satisfies OperationContract);

export const listPostsOperation = Object.freeze({
  operationId: 'listPosts',
  method: 'GET',
  path: '/posts',
} satisfies OperationContract);

export const listActiveLanguagesOperation = Object.freeze({
  operationId: 'listActiveLanguages',
  method: 'GET',
  path: '/languages',
} satisfies OperationContract);

export const getAdminEnvironmentOperation = Object.freeze({ operationId: 'getAdminEnvironment', method: 'GET', path: '/admin/environment' } satisfies OperationContract);
export const getSiteSettingsOperation = Object.freeze({ operationId: 'getSiteSettings', method: 'GET', path: '/admin/site/settings' } satisfies OperationContract);
export const updateSiteSettingsOperation = Object.freeze({ operationId: 'updateSiteSettings', method: 'PUT', path: '/admin/site/settings' } satisfies OperationContract);
export const getSitePermalinkSettingsOperation = Object.freeze({ operationId: 'getSitePermalinkSettings', method: 'GET', path: '/admin/site/settings/permalinks' } satisfies OperationContract);
export const updateSitePermalinkSettingsOperation = Object.freeze({ operationId: 'updateSitePermalinkSettings', method: 'PUT', path: '/admin/site/settings/permalinks' } satisfies OperationContract);
export const getNetworkSettingsOperation = Object.freeze({ operationId: 'getNetworkSettings', method: 'GET', path: '/admin/network/settings' } satisfies OperationContract);
export const updateNetworkSettingsOperation = Object.freeze({ operationId: 'updateNetworkSettings', method: 'PUT', path: '/admin/network/settings' } satisfies OperationContract);
export const listAdminPostsOperation = Object.freeze({ operationId: 'listAdminPosts', method: 'GET', path: '/admin/posts' } satisfies OperationContract);
export const getAdminPostEditorOptionsOperation = Object.freeze({ operationId: 'getAdminPostEditorOptions', method: 'GET', path: '/admin/posts/editor-options' } satisfies OperationContract);
export const listAdminPostTypesOperation = Object.freeze({ operationId: 'listAdminPostTypes', method: 'GET', path: '/admin/post-types' } satisfies OperationContract);
export const listAdminTermsOperation = Object.freeze({ operationId: 'listAdminTerms', method: 'GET', path: '/admin/terms' } satisfies OperationContract);
export const getPlatformDashboardOperation = Object.freeze({ operationId: 'getPlatformDashboard', method: 'GET', path: '/admin/platform/dashboard' } satisfies OperationContract);

export const implementedOperationContracts = Object.freeze([
  getApiInfoOperation,
  requestOtpOperation,
  startBrowserAuthOperation,
  authorizeBrowserAuthOperation,
  exchangeBrowserAuthOperation,
  verifyOtpOperation,
  getAuthSessionOperation,
  logoutOperation,
  listUsersOperation,
  listAccessibleNetworksOperation,
  listFieldGroupsOperation,
  listPostsOperation,
  listActiveLanguagesOperation,
  getAdminEnvironmentOperation,
  getSiteSettingsOperation,
  updateSiteSettingsOperation,
  getSitePermalinkSettingsOperation,
  updateSitePermalinkSettingsOperation,
  getNetworkSettingsOperation,
  updateNetworkSettingsOperation,
  listAdminPostsOperation,
  getAdminPostEditorOptionsOperation,
  listAdminPostTypesOperation,
  listAdminTermsOperation,
  getPlatformDashboardOperation,
]);

export function matchImplementedOperation(
  method: string,
  route: readonly string[],
): MatchedOperation | undefined {
  for (const contract of implementedOperationContracts) {
    if (contract.method !== method) continue;
    const templateSegments = contract.path.slice(1).split('/');
    if (templateSegments.length !== route.length) continue;
    const pathParameters: Record<string, string> = {};
    let matches = true;
    for (let index = 0; index < templateSegments.length; index += 1) {
      const template = templateSegments[index] ?? '';
      const actual = route[index] ?? '';
      const parameter = /^\{([A-Za-z][A-Za-z0-9]*)\}$/u.exec(template)?.[1];
      if (parameter) {
        if (!actual || actual.length > 2_300) {
          matches = false;
          break;
        }
        pathParameters[parameter] = actual;
      } else if (template !== actual) {
        matches = false;
        break;
      }
    }
    if (matches) return { contract, pathParameters };
  }
  return undefined;
}
