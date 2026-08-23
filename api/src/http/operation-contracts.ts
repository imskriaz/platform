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

export const verifyPasswordOperation = Object.freeze({
  operationId: 'verifyPassword',
  method: 'POST',
  path: '/auth/password/verify',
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

export const listBlockTypesOperation = Object.freeze({
  operationId: 'listBlockTypes',
  method: 'GET',
  path: '/blocks/types',
} satisfies OperationContract);

export const getPublicPostBlocksOperation = Object.freeze({
  operationId: 'getPublicPostBlocks',
  method: 'GET',
  path: '/posts/{postId}/blocks',
} satisfies OperationContract);

export const listActiveLanguagesOperation = Object.freeze({
  operationId: 'listActiveLanguages',
  method: 'GET',
  path: '/languages',
} satisfies OperationContract);

export const listNotificationsOperation = Object.freeze({
  operationId: 'listNotifications',
  method: 'GET',
  path: '/notifications',
} satisfies OperationContract);

export const markAllNotificationsReadOperation = Object.freeze({
  operationId: 'markAllNotificationsRead',
  method: 'PUT',
  path: '/notifications/read-all',
} satisfies OperationContract);

export const updateNotificationStateOperation = Object.freeze({
  operationId: 'updateNotificationState',
  method: 'PUT',
  path: '/notifications/{notificationId}/state',
} satisfies OperationContract);

export const getPublishedFormOperation = Object.freeze({ operationId: 'getPublishedForm', method: 'GET', path: '/forms/{formSlug}' } satisfies OperationContract);
export const submitFormOperation = Object.freeze({ operationId: 'submitForm', method: 'POST', path: '/forms/{formSlug}/submissions' } satisfies OperationContract);
export const listAdminFormsOperation = Object.freeze({ operationId: 'listAdminForms', method: 'GET', path: '/admin/forms' } satisfies OperationContract);
export const createAdminFormOperation = Object.freeze({ operationId: 'createAdminForm', method: 'POST', path: '/admin/forms' } satisfies OperationContract);
export const getAdminFormOperation = Object.freeze({ operationId: 'getAdminForm', method: 'GET', path: '/admin/forms/{formId}' } satisfies OperationContract);
export const updateAdminFormOperation = Object.freeze({ operationId: 'updateAdminForm', method: 'PUT', path: '/admin/forms/{formId}' } satisfies OperationContract);
export const listAdminFormSubmissionsOperation = Object.freeze({ operationId: 'listAdminFormSubmissions', method: 'GET', path: '/admin/forms/{formId}/submissions' } satisfies OperationContract);

export const getAdminEnvironmentOperation = Object.freeze({ operationId: 'getAdminEnvironment', method: 'GET', path: '/admin/environment' } satisfies OperationContract);
export const getSiteSettingsOperation = Object.freeze({ operationId: 'getSiteSettings', method: 'GET', path: '/admin/site/settings' } satisfies OperationContract);
export const updateSiteSettingsOperation = Object.freeze({ operationId: 'updateSiteSettings', method: 'PUT', path: '/admin/site/settings' } satisfies OperationContract);
export const getSitePermalinkSettingsOperation = Object.freeze({ operationId: 'getSitePermalinkSettings', method: 'GET', path: '/admin/site/settings/permalinks' } satisfies OperationContract);
export const updateSitePermalinkSettingsOperation = Object.freeze({ operationId: 'updateSitePermalinkSettings', method: 'PUT', path: '/admin/site/settings/permalinks' } satisfies OperationContract);
export const getNetworkSettingsOperation = Object.freeze({ operationId: 'getNetworkSettings', method: 'GET', path: '/admin/network/settings' } satisfies OperationContract);
export const updateNetworkSettingsOperation = Object.freeze({ operationId: 'updateNetworkSettings', method: 'PUT', path: '/admin/network/settings' } satisfies OperationContract);
export const getPlatformProfileFieldsOperation = Object.freeze({ operationId: 'getPlatformProfileFields', method: 'GET', path: '/admin/platform/profile-fields' } satisfies OperationContract);
export const updatePlatformProfileFieldsOperation = Object.freeze({ operationId: 'updatePlatformProfileFields', method: 'PUT', path: '/admin/platform/profile-fields' } satisfies OperationContract);
export const getNetworkProfileFieldsOperation = Object.freeze({ operationId: 'getNetworkProfileFields', method: 'GET', path: '/admin/network/profile-fields' } satisfies OperationContract);
export const updateNetworkProfileFieldsOperation = Object.freeze({ operationId: 'updateNetworkProfileFields', method: 'PUT', path: '/admin/network/profile-fields' } satisfies OperationContract);
export const listAdminPostsOperation = Object.freeze({ operationId: 'listAdminPosts', method: 'GET', path: '/admin/posts' } satisfies OperationContract);
export const createAdminPostOperation = Object.freeze({ operationId: 'createAdminPost', method: 'POST', path: '/admin/posts' } satisfies OperationContract);
export const getAdminPostEditorOptionsOperation = Object.freeze({ operationId: 'getAdminPostEditorOptions', method: 'GET', path: '/admin/posts/editor-options' } satisfies OperationContract);
export const listAdminPostTypesOperation = Object.freeze({ operationId: 'listAdminPostTypes', method: 'GET', path: '/admin/post-types' } satisfies OperationContract);
export const listAdminTermsOperation = Object.freeze({ operationId: 'listAdminTerms', method: 'GET', path: '/admin/terms' } satisfies OperationContract);
export const getAdminPostOperation = Object.freeze({ operationId: 'getAdminPost', method: 'GET', path: '/admin/posts/{postId}' } satisfies OperationContract);
export const updateAdminPostOperation = Object.freeze({ operationId: 'updateAdminPost', method: 'PUT', path: '/admin/posts/{postId}' } satisfies OperationContract);
export const deleteAdminPostOperation = Object.freeze({ operationId: 'deleteAdminPost', method: 'DELETE', path: '/admin/posts/{postId}' } satisfies OperationContract);
export const getPostTermAssignmentOperation = Object.freeze({ operationId: 'getPostTermAssignment', method: 'GET', path: '/admin/posts/{postId}/terms' } satisfies OperationContract);
export const getAdminPostBlocksOperation = Object.freeze({ operationId: 'getAdminPostBlocks', method: 'GET', path: '/admin/posts/{postId}/blocks' } satisfies OperationContract);
export const replaceAdminPostBlocksOperation = Object.freeze({ operationId: 'replaceAdminPostBlocks', method: 'PUT', path: '/admin/posts/{postId}/blocks' } satisfies OperationContract);
export const replacePostTermAssignmentOperation = Object.freeze({ operationId: 'replacePostTermAssignment', method: 'PUT', path: '/admin/posts/{postId}/terms' } satisfies OperationContract);
export const getAdminTermOperation = Object.freeze({ operationId: 'getAdminTerm', method: 'GET', path: '/admin/terms/{termId}' } satisfies OperationContract);
export const createAdminTermOperation = Object.freeze({ operationId: 'createAdminTerm', method: 'POST', path: '/admin/terms' } satisfies OperationContract);
export const updateAdminTermOperation = Object.freeze({ operationId: 'updateAdminTerm', method: 'PUT', path: '/admin/terms/{termId}' } satisfies OperationContract);
export const deleteAdminTermOperation = Object.freeze({ operationId: 'deleteAdminTerm', method: 'DELETE', path: '/admin/terms/{termId}' } satisfies OperationContract);
export const getPlatformDashboardOperation = Object.freeze({ operationId: 'getPlatformDashboard', method: 'GET', path: '/admin/platform/dashboard' } satisfies OperationContract);
export const listAdminAssetsOperation = Object.freeze({ operationId: 'listAdminAssets', method: 'GET', path: '/admin/assets' } satisfies OperationContract);
export const uploadAdminAssetOperation = Object.freeze({ operationId: 'uploadAdminAsset', method: 'POST', path: '/admin/assets' } satisfies OperationContract);
export const updateAdminAssetStateOperation = Object.freeze({ operationId: 'updateAdminAssetState', method: 'PUT', path: '/admin/assets/state' } satisfies OperationContract);
export const updateAdminAssetOperation = Object.freeze({ operationId: 'updateAdminAsset', method: 'PATCH', path: '/admin/assets/{assetId}' } satisfies OperationContract);
export const deleteAdminAssetOperation = Object.freeze({ operationId: 'deleteAdminAsset', method: 'DELETE', path: '/admin/assets/{assetId}' } satisfies OperationContract);
export const getAssetContentOperation = Object.freeze({ operationId: 'getAssetContent', method: 'GET', path: '/assets/{assetId}/content' } satisfies OperationContract);
export const listPlatformNetworksOperation = Object.freeze({ operationId: 'listPlatformNetworks', method: 'GET', path: '/admin/platform/networks' } satisfies OperationContract);
export const listPlatformSitesOperation = Object.freeze({ operationId: 'listPlatformSites', method: 'GET', path: '/admin/platform/sites' } satisfies OperationContract);
export const listNetworkSitesOperation = Object.freeze({ operationId: 'listNetworkSites', method: 'GET', path: '/admin/network/sites' } satisfies OperationContract);
export const listAdminRolesOperation = Object.freeze({ operationId: 'listAdminRoles', method: 'GET', path: '/admin/roles' } satisfies OperationContract);
export const getAdminRoleOperation = Object.freeze({ operationId: 'getAdminRole', method: 'GET', path: '/admin/roles/{roleKey}' } satisfies OperationContract);
export const createAdminRoleOperation = Object.freeze({ operationId: 'createAdminRole', method: 'POST', path: '/admin/roles' } satisfies OperationContract);
export const updateAdminRoleOperation = Object.freeze({ operationId: 'updateAdminRole', method: 'PUT', path: '/admin/roles/{roleKey}' } satisfies OperationContract);
export const deleteAdminRoleOperation = Object.freeze({ operationId: 'deleteAdminRole', method: 'DELETE', path: '/admin/roles/{roleKey}' } satisfies OperationContract);
export const bulkDeleteAdminRolesOperation = Object.freeze({ operationId: 'bulkDeleteAdminRoles', method: 'POST', path: '/admin/roles/bulk-delete' } satisfies OperationContract);
export const bulkAssignAdminRoleOperation = Object.freeze({ operationId: 'bulkAssignAdminRole', method: 'PUT', path: '/admin/roles/assignments' } satisfies OperationContract);
export const listAdminPackagesOperation = Object.freeze({ operationId: 'listAdminPackages', method: 'GET', path: '/admin/packages' } satisfies OperationContract);
export const getAdminPackageOperation = Object.freeze({ operationId: 'getAdminPackage', method: 'GET', path: '/admin/packages/{packageKey}' } satisfies OperationContract);
export const updateAdminPackageStateOperation = Object.freeze({ operationId: 'updateAdminPackageState', method: 'PUT', path: '/admin/packages/{packageKey}/state' } satisfies OperationContract);
export const getPlatformDatabaseReportOperation = Object.freeze({ operationId: 'getPlatformDatabaseReport', method: 'GET', path: '/admin/platform/database' } satisfies OperationContract);
export const getPlatformDatabaseTableOperation = Object.freeze({ operationId: 'getPlatformDatabaseTable', method: 'GET', path: '/admin/platform/database/tables/{table}' } satisfies OperationContract);
export const executePlatformDatabaseQueryOperation = Object.freeze({ operationId: 'executePlatformDatabaseQuery', method: 'POST', path: '/admin/platform/database/query' } satisfies OperationContract);
export const listPlatformUsersOperation = Object.freeze({ operationId: 'listPlatformUsers', method: 'GET', path: '/admin/platform/users' } satisfies OperationContract);
export const listPlatformUserRoleOptionsOperation = Object.freeze({ operationId: 'listPlatformUserRoleOptions', method: 'GET', path: '/admin/platform/users/role-options' } satisfies OperationContract);
export const getPlatformUserOperation = Object.freeze({ operationId: 'getPlatformUser', method: 'GET', path: '/admin/platform/users/{userId}' } satisfies OperationContract);
export const updatePlatformUserOperation = Object.freeze({ operationId: 'updatePlatformUser', method: 'PATCH', path: '/admin/platform/users/{userId}' } satisfies OperationContract);
export const updatePlatformUserMembershipOperation = Object.freeze({ operationId: 'updatePlatformUserMembership', method: 'PATCH', path: '/admin/platform/users/{userId}/memberships/{networkId}' } satisfies OperationContract);
export const regeneratePlatformUserMemberSlugOperation = Object.freeze({ operationId: 'regeneratePlatformUserMemberSlug', method: 'POST', path: '/admin/platform/users/{userId}/memberships/{networkId}/member-slug' } satisfies OperationContract);
export const assignPlatformUserNetworkRoleOperation = Object.freeze({ operationId: 'assignPlatformUserNetworkRole', method: 'PUT', path: '/admin/platform/users/{userId}/memberships/{networkId}/role' } satisfies OperationContract);
export const assignPlatformUserSiteRoleOperation = Object.freeze({ operationId: 'assignPlatformUserSiteRole', method: 'PUT', path: '/admin/platform/users/{userId}/memberships/{networkId}/sites/{siteId}/role' } satisfies OperationContract);
export const listNetworkAdminUsersOperation = Object.freeze({ operationId: 'listNetworkAdminUsers', method: 'GET', path: '/admin/network/users' } satisfies OperationContract);
export const listSiteAdminUsersOperation = Object.freeze({ operationId: 'listSiteAdminUsers', method: 'GET', path: '/admin/site/users' } satisfies OperationContract);
export const getNetworkAdminUserOperation = Object.freeze({ operationId: 'getNetworkAdminUser', method: 'GET', path: '/admin/network/users/{userId}' } satisfies OperationContract);
export const updateNetworkUserMembershipOperation = Object.freeze({ operationId: 'updateNetworkUserMembership', method: 'PATCH', path: '/admin/network/users/{userId}' } satisfies OperationContract);
export const regenerateNetworkUserMemberSlugOperation = Object.freeze({ operationId: 'regenerateNetworkUserMemberSlug', method: 'POST', path: '/admin/network/users/{userId}/member-slug' } satisfies OperationContract);
export const assignNetworkUserSiteRoleOperation = Object.freeze({ operationId: 'assignNetworkUserSiteRole', method: 'PUT', path: '/admin/network/users/{userId}/sites/{siteId}/role' } satisfies OperationContract);
export const getSiteAdminUserOperation = Object.freeze({ operationId: 'getSiteAdminUser', method: 'GET', path: '/admin/site/users/{userId}' } satisfies OperationContract);
export const assignSiteAdminUserRoleOperation = Object.freeze({ operationId: 'assignSiteAdminUserRole', method: 'PUT', path: '/admin/site/users/{userId}/role' } satisfies OperationContract);
export const createPlatformNetworkOperation = Object.freeze({ operationId: 'createPlatformNetwork', method: 'POST', path: '/admin/platform/networks' } satisfies OperationContract);
export const createPlatformSiteOperation = Object.freeze({ operationId: 'createPlatformSite', method: 'POST', path: '/admin/platform/sites' } satisfies OperationContract);
export const updatePlatformSiteOperation = Object.freeze({ operationId: 'updatePlatformSite', method: 'PATCH', path: '/admin/platform/sites/{siteId}' } satisfies OperationContract);
export const deletePlatformSiteOperation = Object.freeze({ operationId: 'deletePlatformSite', method: 'DELETE', path: '/admin/platform/sites/{siteId}' } satisfies OperationContract);
export const createNetworkSiteOperation = Object.freeze({ operationId: 'createNetworkSite', method: 'POST', path: '/admin/network/sites' } satisfies OperationContract);
export const updateNetworkSiteOperation = Object.freeze({ operationId: 'updateNetworkSite', method: 'PATCH', path: '/admin/network/sites/{siteId}' } satisfies OperationContract);
export const deleteNetworkSiteOperation = Object.freeze({ operationId: 'deleteNetworkSite', method: 'DELETE', path: '/admin/network/sites/{siteId}' } satisfies OperationContract);

export const implementedOperationContracts = Object.freeze([
  getApiInfoOperation,
  requestOtpOperation,
  startBrowserAuthOperation,
  authorizeBrowserAuthOperation,
  exchangeBrowserAuthOperation,
  verifyOtpOperation,
  verifyPasswordOperation,
  getAuthSessionOperation,
  logoutOperation,
  listUsersOperation,
  listAccessibleNetworksOperation,
  listFieldGroupsOperation,
  listPostsOperation,
  listBlockTypesOperation,
  getPublicPostBlocksOperation,
  listActiveLanguagesOperation,
  listNotificationsOperation,
  markAllNotificationsReadOperation,
  updateNotificationStateOperation,
  getPublishedFormOperation,
  submitFormOperation,
  listAdminFormsOperation,
  createAdminFormOperation,
  getAdminFormOperation,
  updateAdminFormOperation,
  listAdminFormSubmissionsOperation,
  getAdminEnvironmentOperation,
  getSiteSettingsOperation,
  updateSiteSettingsOperation,
  getSitePermalinkSettingsOperation,
  updateSitePermalinkSettingsOperation,
  getNetworkSettingsOperation,
  updateNetworkSettingsOperation,
  getPlatformProfileFieldsOperation,
  updatePlatformProfileFieldsOperation,
  getNetworkProfileFieldsOperation,
  updateNetworkProfileFieldsOperation,
  listAdminPostsOperation,
  createAdminPostOperation,
  getAdminPostEditorOptionsOperation,
  listAdminPostTypesOperation,
  listAdminTermsOperation,
  getAdminPostOperation,
  updateAdminPostOperation,
  deleteAdminPostOperation,
  getPostTermAssignmentOperation,
  getAdminPostBlocksOperation,
  replaceAdminPostBlocksOperation,
  replacePostTermAssignmentOperation,
  getAdminTermOperation,
  createAdminTermOperation,
  updateAdminTermOperation,
  deleteAdminTermOperation,
  getPlatformDashboardOperation,
  listAdminAssetsOperation,
  uploadAdminAssetOperation,
  updateAdminAssetStateOperation,
  updateAdminAssetOperation,
  deleteAdminAssetOperation,
  getAssetContentOperation,
  listPlatformNetworksOperation,
  listPlatformSitesOperation,
  listNetworkSitesOperation,
  listAdminRolesOperation,
  getAdminRoleOperation,
  createAdminRoleOperation,
  updateAdminRoleOperation,
  deleteAdminRoleOperation,
  bulkDeleteAdminRolesOperation,
  bulkAssignAdminRoleOperation,
  listAdminPackagesOperation,
  getAdminPackageOperation,
  updateAdminPackageStateOperation,
  getPlatformDatabaseReportOperation,
  getPlatformDatabaseTableOperation,
  executePlatformDatabaseQueryOperation,
  listPlatformUsersOperation,
  listPlatformUserRoleOptionsOperation,
  getPlatformUserOperation,
  updatePlatformUserOperation,
  updatePlatformUserMembershipOperation,
  regeneratePlatformUserMemberSlugOperation,
  assignPlatformUserNetworkRoleOperation,
  assignPlatformUserSiteRoleOperation,
  listNetworkAdminUsersOperation,
  listSiteAdminUsersOperation,
  getNetworkAdminUserOperation,
  updateNetworkUserMembershipOperation,
  regenerateNetworkUserMemberSlugOperation,
  assignNetworkUserSiteRoleOperation,
  getSiteAdminUserOperation,
  assignSiteAdminUserRoleOperation,
  createPlatformNetworkOperation,
  createPlatformSiteOperation,
  updatePlatformSiteOperation,
  deletePlatformSiteOperation,
  createNetworkSiteOperation,
  updateNetworkSiteOperation,
  deleteNetworkSiteOperation,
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
