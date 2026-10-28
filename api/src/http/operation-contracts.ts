export const queryAdminFormFieldSourceOperation = Object.freeze({ operationId: 'queryAdminFormFieldSource', method: 'POST', path: '/admin/forms/{formId}/field-sources' } satisfies OperationContract);
export const queryFormFieldSourceOperation = Object.freeze({ operationId: 'queryFormFieldSource', method: 'POST', path: '/forms/{formId}/field-sources' } satisfies OperationContract);
export const queryMyProfileFieldSourceOperation = Object.freeze({ operationId: 'queryMyProfileFieldSource', method: 'POST', path: '/members/me/fields/sources' } satisfies OperationContract);
export const queryAdminPostFieldSourceOperation = Object.freeze({ operationId: 'queryAdminPostFieldSource', method: 'POST', path: '/admin/posts/{postId}/fields/sources' } satisfies OperationContract);
import type { ApiOperationId } from '@platform/api-client';

export type ApiMethod = 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT';
export const pluginRecordOperations = Object.freeze([
  { operationId: 'getPluginRecordDescriptor', method: 'GET', path: '/extensions/{pluginKey}/record-descriptors/{tableKey}' },
  { operationId: 'listPluginRecords', method: 'GET', path: '/extensions/{pluginKey}/records/{tableKey}' },
  { operationId: 'createPluginRecord', method: 'POST', path: '/extensions/{pluginKey}/records/{tableKey}' },
  { operationId: 'getPluginRecord', method: 'GET', path: '/extensions/{pluginKey}/records/{tableKey}/{recordId}' },
  { operationId: 'replacePluginRecord', method: 'PUT', path: '/extensions/{pluginKey}/records/{tableKey}/{recordId}' },
  { operationId: 'deletePluginRecord', method: 'DELETE', path: '/extensions/{pluginKey}/records/{tableKey}/{recordId}' },
  { operationId: 'translatePluginRecord', method: 'PUT', path: '/extensions/{pluginKey}/records/{tableKey}/{recordId}/translations/{locale}/{fieldKey}' },
  { operationId: 'resetPluginRecordTranslation', method: 'DELETE', path: '/extensions/{pluginKey}/records/{tableKey}/{recordId}/translations/{locale}/{fieldKey}' },
] as const satisfies readonly OperationContract[]);
export const getPluginUiAssetOperation = Object.freeze({ operationId: 'getPluginUiAsset', method: 'GET', path: '/extensions/{pluginKey}/ui/{generation}/ui.mjs' } satisfies OperationContract);
export const listPluginApplicationsOperation = Object.freeze({ operationId: 'listPluginApplications', method: 'GET', path: '/extensions' } satisfies OperationContract);
export const getPluginApplicationOperation = Object.freeze({ operationId: 'getPluginApplication', method: 'GET', path: '/extensions/{pluginKey}/descriptor' } satisfies OperationContract);
export const getPluginApplicationSettingsOperation = Object.freeze({ operationId: 'getPluginApplicationSettings', method: 'GET', path: '/extensions/{pluginKey}/settings' } satisfies OperationContract);
export const replacePluginApplicationSettingsOperation = Object.freeze({ operationId: 'replacePluginApplicationSettings', method: 'PUT', path: '/extensions/{pluginKey}/settings' } satisfies OperationContract);
export const mutatePluginApplicationSettingOperation = Object.freeze({ operationId: 'mutatePluginApplicationSetting', method: 'POST', path: '/extensions/{pluginKey}/settings/{fieldKey}' } satisfies OperationContract);
export const invokePluginApplicationOperationOperation = Object.freeze({ operationId: 'invokePluginApplicationOperation', method: 'POST', path: '/extensions/{pluginKey}/operations/{operationKey}' } satisfies OperationContract);
export const enqueuePluginTaskOperation = Object.freeze({ operationId: 'enqueuePluginTask', method: 'POST', path: '/extensions/{pluginKey}/tasks/{taskKey}' } satisfies OperationContract);
export const removePluginApplicationOperation = Object.freeze({ operationId: 'removePluginApplication', method: 'DELETE', path: '/extensions/{pluginKey}' } satisfies OperationContract);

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

export const getActiveThemeAssetsOperation = Object.freeze({
  operationId: 'getActiveThemeAssets',
  method: 'GET',
  path: '/theme-assets',
} satisfies OperationContract);

export const requestOtpOperation = Object.freeze({
  operationId: 'requestOtp',
  method: 'POST',
  path: '/auth/otp/request',
} satisfies OperationContract);

export const getAuthMethodsOperation = Object.freeze({
  operationId: 'getAuthMethods',
  method: 'GET',
  path: '/auth/methods',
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

export const listMembersOperation = Object.freeze({
  operationId: 'listMembers',
  method: 'GET',
  path: '/members',
} satisfies OperationContract);

export const getMemberProfileOperation = Object.freeze({
  operationId: 'getMemberProfile',
  method: 'GET',
  path: '/members/{memberId}',
} satisfies OperationContract);

export const getMyProfileFieldsOperation = Object.freeze({ operationId: 'getMyProfileFields', method: 'GET', path: '/members/me/fields' } satisfies OperationContract);
export const updateMyProfileFieldsOperation = Object.freeze({ operationId: 'updateMyProfileFields', method: 'PUT', path: '/members/me/fields' } satisfies OperationContract);
export const exportMyProfileDataOperation = Object.freeze({ operationId: 'exportMyProfileData', method: 'GET', path: '/members/me/profile-data' } satisfies OperationContract);
export const eraseMyProfileDataOperation = Object.freeze({ operationId: 'eraseMyProfileData', method: 'DELETE', path: '/members/me/profile-data' } satisfies OperationContract);
export const listMyConnectionsOperation = Object.freeze({ operationId: 'listMyConnections', method: 'GET', path: '/members/me/connections' } satisfies OperationContract);
export const requestMemberConnectionOperation = Object.freeze({ operationId: 'requestMemberConnection', method: 'POST', path: '/members/{memberId}/connection' } satisfies OperationContract);
export const updateMemberConnectionOperation = Object.freeze({ operationId: 'updateMemberConnection', method: 'PUT', path: '/members/{memberId}/connection' } satisfies OperationContract);
export const removeMemberConnectionOperation = Object.freeze({ operationId: 'removeMemberConnection', method: 'DELETE', path: '/members/{memberId}/connection' } satisfies OperationContract);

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

export const listPostCommentsOperation = Object.freeze({ operationId: 'listPostComments', method: 'GET', path: '/posts/{postId}/comments' } satisfies OperationContract);
export const submitPostCommentOperation = Object.freeze({ operationId: 'submitPostComment', method: 'POST', path: '/posts/{postId}/comments' } satisfies OperationContract);
export const listPostCommentUpdatesOperation = Object.freeze({ operationId: 'listPostCommentUpdates', method: 'GET', path: '/posts/{postId}/comments/updates' } satisfies OperationContract);
export const editOwnCommentOperation = Object.freeze({ operationId: 'editOwnComment', method: 'PATCH', path: '/comments/{commentId}' } satisfies OperationContract);
export const setCommentReactionOperation = Object.freeze({ operationId: 'setCommentReaction', method: 'PUT', path: '/comments/{commentId}/reaction' } satisfies OperationContract);
export const setCommentSubscriptionOperation = Object.freeze({ operationId: 'setCommentSubscription', method: 'PUT', path: '/posts/{postId}/comment-subscription' } satisfies OperationContract);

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

export const getLanguageCatalogOperation = Object.freeze({
  operationId: 'getLanguageCatalog',
  method: 'GET',
  path: '/languages/{locale}/catalog',
} satisfies OperationContract);

export const getSitePresentationOperation = Object.freeze({
  operationId: 'getSitePresentation',
  method: 'GET',
  path: '/presentation',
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

export const uploadFormAttachmentOperation = Object.freeze({ operationId: 'uploadFormAttachment', method: 'POST', path: '/forms/{formId}/attachments/{attachmentId}' } satisfies OperationContract);
export const getFormAttachmentOperation = Object.freeze({ operationId: 'getFormAttachment', method: 'GET', path: '/forms/{formId}/attachments/{attachmentId}' } satisfies OperationContract);
export const discardFormAttachmentOperation = Object.freeze({ operationId: 'discardFormAttachment', method: 'DELETE', path: '/forms/{formId}/attachments/{attachmentId}' } satisfies OperationContract);
export const getFormAttachmentContentOperation = Object.freeze({ operationId: 'getFormAttachmentContent', method: 'GET', path: '/forms/{formId}/attachments/{attachmentId}/content' } satisfies OperationContract);
export const getAdminFormAttachmentContentOperation = Object.freeze({ operationId: 'getAdminFormAttachmentContent', method: 'GET', path: '/admin/forms/{formId}/attachments/{attachmentId}/content' } satisfies OperationContract);
export const getPublishedFormOperation = Object.freeze({ operationId: 'getPublishedForm', method: 'GET', path: '/forms/{formId}' } satisfies OperationContract);
export const submitFormOperation = Object.freeze({ operationId: 'submitForm', method: 'POST', path: '/forms/{formId}/submissions' } satisfies OperationContract);
export const getFormReceiptOperation = Object.freeze({ operationId: 'getFormReceipt', method: 'GET', path: '/forms/{formId}/receipts/{submissionKey}' } satisfies OperationContract);
export const saveFormDraftOperation = Object.freeze({ operationId: 'saveFormDraft', method: 'POST', path: '/forms/{formId}/draft' } satisfies OperationContract);
export const deleteOwnFormDraftOperation = Object.freeze({ operationId: 'deleteOwnFormDraft', method: 'DELETE', path: '/forms/{formId}/draft' } satisfies OperationContract);
export const exportAdminFormSubmissionsOperation = Object.freeze({ operationId: 'exportAdminFormSubmissions', method: 'GET', path: '/admin/forms/{formId}/submissions/export' } satisfies OperationContract);
export const getFormDraftOperation = Object.freeze({ operationId: 'getFormDraft', method: 'GET', path: '/forms/{formId}/draft' } satisfies OperationContract);
export const listAdminFormsOperation = Object.freeze({ operationId: 'listAdminForms', method: 'GET', path: '/admin/forms' } satisfies OperationContract);
export const createAdminFormOperation = Object.freeze({ operationId: 'createAdminForm', method: 'POST', path: '/admin/forms' } satisfies OperationContract);
export const listAdminFormTemplatesOperation = Object.freeze({ operationId: 'listAdminFormTemplates', method: 'GET', path: '/admin/forms/templates' } satisfies OperationContract);
export const createAdminFormTemplateOperation = Object.freeze({ operationId: 'createAdminFormTemplate', method: 'POST', path: '/admin/forms/templates' } satisfies OperationContract);
export const deleteAdminFormTemplateOperation = Object.freeze({ operationId: 'deleteAdminFormTemplate', method: 'DELETE', path: '/admin/forms/templates/{templateKey}' } satisfies OperationContract);
export const getAdminFormCreationOperation = Object.freeze({ operationId: 'getAdminFormCreation', method: 'GET', path: '/admin/forms/creations/{commandKey}' } satisfies OperationContract);
export const duplicateAdminFormOperation = Object.freeze({ operationId: 'duplicateAdminForm', method: 'POST', path: '/admin/forms/{formId}/duplicate' } satisfies OperationContract);
export const getAdminFormOperation = Object.freeze({ operationId: 'getAdminForm', method: 'GET', path: '/admin/forms/{formId}' } satisfies OperationContract);
export const updateAdminFormOperation = Object.freeze({ operationId: 'updateAdminForm', method: 'PUT', path: '/admin/forms/{formId}' } satisfies OperationContract);
export const listAdminFormSubmissionsOperation = Object.freeze({ operationId: 'listAdminFormSubmissions', method: 'GET', path: '/admin/forms/{formId}/submissions' } satisfies OperationContract);
export const listAdminFormDraftsOperation = Object.freeze({ operationId: 'listAdminFormDrafts', method: 'GET', path: '/admin/forms/{formId}/drafts' } satisfies OperationContract);
export const deleteAdminFormDraftOperation = Object.freeze({ operationId: 'deleteAdminFormDraft', method: 'DELETE', path: '/admin/forms/{formId}/drafts/{draftId}' } satisfies OperationContract);
export const getAdminFormSubmissionOperation = Object.freeze({ operationId: 'getAdminFormSubmission', method: 'GET', path: '/admin/forms/{formId}/submissions/{submissionKey}' } satisfies OperationContract);
export const deleteAdminFormSubmissionOperation = Object.freeze({ operationId: 'deleteAdminFormSubmission', method: 'DELETE', path: '/admin/forms/{formId}/submissions/{submissionKey}' } satisfies OperationContract);
export const getAdminFormSubmissionAuditOperation = Object.freeze({ operationId: 'getAdminFormSubmissionAudit', method: 'GET', path: '/admin/forms/{formId}/submissions/{submissionKey}/audit' } satisfies OperationContract);

export const getAdminEnvironmentOperation = Object.freeze({ operationId: 'getAdminEnvironment', method: 'GET', path: '/admin/environment' } satisfies OperationContract);
export const getSiteSettingsOperation = Object.freeze({ operationId: 'getSiteSettings', method: 'GET', path: '/admin/site/settings' } satisfies OperationContract);
export const updateSiteSettingsOperation = Object.freeze({ operationId: 'updateSiteSettings', method: 'PUT', path: '/admin/site/settings' } satisfies OperationContract);
export const getSitePermalinkSettingsOperation = Object.freeze({ operationId: 'getSitePermalinkSettings', method: 'GET', path: '/admin/site/settings/permalinks' } satisfies OperationContract);
export const updateSitePermalinkSettingsOperation = Object.freeze({ operationId: 'updateSitePermalinkSettings', method: 'PUT', path: '/admin/site/settings/permalinks' } satisfies OperationContract);
export const getNetworkSettingsOperation = Object.freeze({ operationId: 'getNetworkSettings', method: 'GET', path: '/admin/network/settings' } satisfies OperationContract);
export const updateNetworkSettingsOperation = Object.freeze({ operationId: 'updateNetworkSettings', method: 'PUT', path: '/admin/network/settings' } satisfies OperationContract);
export const listPlatformChannelsOperation = Object.freeze({ operationId: 'listPlatformChannels', method: 'GET', path: '/admin/platform/channels' } satisfies OperationContract);
export const updatePlatformChannelOperation = Object.freeze({ operationId: 'updatePlatformChannel', method: 'PUT', path: '/admin/platform/channels/{channelType}' } satisfies OperationContract);
export const listNetworkChannelsOperation = Object.freeze({ operationId: 'listNetworkChannels', method: 'GET', path: '/admin/network/channels' } satisfies OperationContract);
export const updateNetworkChannelOperation = Object.freeze({ operationId: 'updateNetworkChannel', method: 'PUT', path: '/admin/network/channels/{channelType}' } satisfies OperationContract);
export const deleteNetworkChannelOperation = Object.freeze({ operationId: 'deleteNetworkChannel', method: 'DELETE', path: '/admin/network/channels/{channelType}' } satisfies OperationContract);
export const getPlatformManagedChannelConnectionOperation = Object.freeze({ operationId: 'getPlatformManagedChannelConnection', method: 'GET', path: '/admin/platform/channels/{channelId}/connections/{providerKey}' } satisfies OperationContract);
export const startPlatformManagedChannelConnectionOperation = Object.freeze({ operationId: 'startPlatformManagedChannelConnection', method: 'POST', path: '/admin/platform/channels/{channelId}/connections/{providerKey}' } satisfies OperationContract);
export const recoverPlatformManagedChannelConnectionOperation = Object.freeze({ operationId: 'recoverPlatformManagedChannelConnection', method: 'POST', path: '/admin/platform/channels/{channelId}/connections/{providerKey}/recover' } satisfies OperationContract);
export const disconnectPlatformManagedChannelConnectionOperation = Object.freeze({ operationId: 'disconnectPlatformManagedChannelConnection', method: 'DELETE', path: '/admin/platform/channels/{channelId}/connections/{providerKey}' } satisfies OperationContract);
export const getNetworkManagedChannelConnectionOperation = Object.freeze({ operationId: 'getNetworkManagedChannelConnection', method: 'GET', path: '/admin/network/channels/{channelId}/connections/{providerKey}' } satisfies OperationContract);
export const startNetworkManagedChannelConnectionOperation = Object.freeze({ operationId: 'startNetworkManagedChannelConnection', method: 'POST', path: '/admin/network/channels/{channelId}/connections/{providerKey}' } satisfies OperationContract);
export const recoverNetworkManagedChannelConnectionOperation = Object.freeze({ operationId: 'recoverNetworkManagedChannelConnection', method: 'POST', path: '/admin/network/channels/{channelId}/connections/{providerKey}/recover' } satisfies OperationContract);
export const disconnectNetworkManagedChannelConnectionOperation = Object.freeze({ operationId: 'disconnectNetworkManagedChannelConnection', method: 'DELETE', path: '/admin/network/channels/{channelId}/connections/{providerKey}' } satisfies OperationContract);
export const listAdminTasksOperation = Object.freeze({ operationId: 'listAdminTasks', method: 'GET', path: '/admin/platform/tasks' } satisfies OperationContract);
export const getAdminQueueHealthOperation = Object.freeze({ operationId: 'getAdminQueueHealth', method: 'GET', path: '/admin/platform/tasks/health' } satisfies OperationContract);
export const getAdminPlatformHealthOperation = Object.freeze({ operationId: 'getAdminPlatformHealth', method: 'GET', path: '/admin/platform/health' } satisfies OperationContract);
export const shutdownAdminTaskWorkerOperation = Object.freeze({ operationId: 'shutdownAdminTaskWorker', method: 'POST', path: '/admin/platform/tasks/worker/shutdown' } satisfies OperationContract);
export const getAdminTaskOperation = Object.freeze({ operationId: 'getAdminTask', method: 'GET', path: '/admin/platform/tasks/{taskId}' } satisfies OperationContract);
export const retryAdminTaskOperation = Object.freeze({ operationId: 'retryAdminTask', method: 'POST', path: '/admin/platform/tasks/{taskId}/retry' } satisfies OperationContract);
export const replayAdminTaskOperation = Object.freeze({ operationId: 'replayAdminTask', method: 'POST', path: '/admin/platform/tasks/{taskId}/replay' } satisfies OperationContract);
export const getPlatformProfileFieldsOperation = Object.freeze({ operationId: 'getPlatformProfileFields', method: 'GET', path: '/admin/platform/profile-fields' } satisfies OperationContract);
export const updatePlatformProfileFieldsOperation = Object.freeze({ operationId: 'updatePlatformProfileFields', method: 'PUT', path: '/admin/platform/profile-fields' } satisfies OperationContract);
export const getNetworkProfileFieldsOperation = Object.freeze({ operationId: 'getNetworkProfileFields', method: 'GET', path: '/admin/network/profile-fields' } satisfies OperationContract);
export const updateNetworkProfileFieldsOperation = Object.freeze({ operationId: 'updateNetworkProfileFields', method: 'PUT', path: '/admin/network/profile-fields' } satisfies OperationContract);
export const listPlatformMemberTypesOperation = Object.freeze({ operationId: 'listPlatformMemberTypes', method: 'GET', path: '/admin/platform/member-types' } satisfies OperationContract);
export const updatePlatformMemberTypeOperation = Object.freeze({ operationId: 'updatePlatformMemberType', method: 'PUT', path: '/admin/platform/member-types' } satisfies OperationContract);
export const deletePlatformMemberTypeOperation = Object.freeze({ operationId: 'deletePlatformMemberType', method: 'DELETE', path: '/admin/platform/member-types/{memberTypeKey}' } satisfies OperationContract);
export const listNetworkMemberTypesOperation = Object.freeze({ operationId: 'listNetworkMemberTypes', method: 'GET', path: '/admin/network/member-types' } satisfies OperationContract);
export const updateNetworkMemberTypeOperation = Object.freeze({ operationId: 'updateNetworkMemberType', method: 'PUT', path: '/admin/network/member-types' } satisfies OperationContract);
export const deleteNetworkMemberTypeOperation = Object.freeze({ operationId: 'deleteNetworkMemberType', method: 'DELETE', path: '/admin/network/member-types/{memberTypeKey}' } satisfies OperationContract);
export const assignNetworkUserMemberTypeOperation = Object.freeze({ operationId: 'assignNetworkUserMemberType', method: 'PUT', path: '/admin/network/users/{userId}/member-type' } satisfies OperationContract);
export const listPlatformNetworkPlansOperation = Object.freeze({ operationId: 'listPlatformNetworkPlans', method: 'GET', path: '/admin/platform/network-plans' } satisfies OperationContract);
export const updatePlatformNetworkPlanOperation = Object.freeze({ operationId: 'updatePlatformNetworkPlan', method: 'PUT', path: '/admin/platform/network-plans' } satisfies OperationContract);
export const getPlatformNetworkSubscriptionOperation = Object.freeze({ operationId: 'getPlatformNetworkSubscription', method: 'GET', path: '/admin/platform/networks/{networkId}/subscription' } satisfies OperationContract);
export const updatePlatformNetworkSubscriptionOperation = Object.freeze({ operationId: 'updatePlatformNetworkSubscription', method: 'PUT', path: '/admin/platform/networks/{networkId}/subscription' } satisfies OperationContract);
export const getNetworkSubscriptionOperation = Object.freeze({ operationId: 'getNetworkSubscription', method: 'GET', path: '/admin/network/subscription' } satisfies OperationContract);
export const listPlatformNetworkSubscriptionsOperation = Object.freeze({ operationId: 'listPlatformNetworkSubscriptions', method: 'GET', path: '/admin/platform/network-subscriptions' } satisfies OperationContract);
export const listNetworkUserMembershipPlansOperation = Object.freeze({ operationId: 'listNetworkUserMembershipPlans', method: 'GET', path: '/admin/network/user-membership-plans' } satisfies OperationContract);
export const getNetworkUserMembershipPlanOptionsOperation = Object.freeze({ operationId: 'getNetworkUserMembershipPlanOptions', method: 'GET', path: '/admin/network/user-membership-plans/options' } satisfies OperationContract);
export const getNetworkUserMembershipPlanOperation = Object.freeze({ operationId: 'getNetworkUserMembershipPlan', method: 'GET', path: '/admin/network/user-membership-plans/{planKey}' } satisfies OperationContract);
export const updateNetworkUserMembershipPlanOperation = Object.freeze({ operationId: 'updateNetworkUserMembershipPlan', method: 'PUT', path: '/admin/network/user-membership-plans' } satisfies OperationContract);
export const deleteNetworkUserMembershipPlanOperation = Object.freeze({ operationId: 'deleteNetworkUserMembershipPlan', method: 'DELETE', path: '/admin/network/user-membership-plans/{planKey}' } satisfies OperationContract);
export const listNetworkUserMembershipsOperation = Object.freeze({ operationId: 'listNetworkUserMemberships', method: 'GET', path: '/admin/network/user-memberships' } satisfies OperationContract);
export const getNetworkUserMembershipOperation = Object.freeze({ operationId: 'getNetworkUserMembership', method: 'GET', path: '/admin/network/user-memberships/{membershipId}' } satisfies OperationContract);
export const updateNetworkUserMembershipPlanAssignmentOperation = Object.freeze({ operationId: 'updateNetworkUserMembershipPlanAssignment', method: 'PUT', path: '/admin/network/users/{userId}/user-membership' } satisfies OperationContract);
export const endNetworkUserMembershipOperation = Object.freeze({ operationId: 'endNetworkUserMembership', method: 'PUT', path: '/admin/network/users/{userId}/user-membership/end' } satisfies OperationContract);
export const searchPluginMarketplaceOperation = Object.freeze({ operationId: 'searchPluginMarketplace', method: 'GET', path: '/admin/platform/plugins/marketplace' } satisfies OperationContract);
export const installPluginMarketplaceReleaseOperation = Object.freeze({ operationId: 'installPluginMarketplaceRelease', method: 'PUT', path: '/admin/platform/plugins/marketplace/{slug}/install' } satisfies OperationContract);
export const updatePluginUpdatePolicyOperation = Object.freeze({ operationId: 'updatePluginUpdatePolicy', method: 'PUT', path: '/admin/platform/plugins/{pluginKey}/update-policy' } satisfies OperationContract);
export const searchThemeMarketplaceOperation = Object.freeze({ operationId: 'searchThemeMarketplace', method: 'GET', path: '/admin/platform/themes/marketplace' } satisfies OperationContract);
export const installThemeMarketplaceReleaseOperation = Object.freeze({ operationId: 'installThemeMarketplaceRelease', method: 'PUT', path: '/admin/platform/themes/marketplace/{slug}/install' } satisfies OperationContract);
export const updateThemeUpdatePolicyOperation = Object.freeze({ operationId: 'updateThemeUpdatePolicy', method: 'PUT', path: '/admin/platform/themes/{themeKey}/update-policy' } satisfies OperationContract);
export const searchLanguageMarketplaceOperation = Object.freeze({ operationId: 'searchLanguageMarketplace', method: 'GET', path: '/admin/platform/languages/marketplace' } satisfies OperationContract);
export const installLanguageMarketplaceReleaseOperation = Object.freeze({ operationId: 'installLanguageMarketplaceRelease', method: 'PUT', path: '/admin/platform/languages/marketplace/{slug}/install' } satisfies OperationContract);
export const updateLanguageUpdatePolicyOperation = Object.freeze({ operationId: 'updateLanguageUpdatePolicy', method: 'PUT', path: '/admin/platform/languages/{languageKey}/update-policy' } satisfies OperationContract);
export const listAdminPostsOperation = Object.freeze({ operationId: 'listAdminPosts', method: 'GET', path: '/admin/posts' } satisfies OperationContract);
export const listAdminCommentsOperation = Object.freeze({ operationId: 'listAdminComments', method: 'GET', path: '/admin/comments' } satisfies OperationContract);
export const getAdminCommentOperation = Object.freeze({ operationId: 'getAdminComment', method: 'GET', path: '/admin/comments/{commentId}' } satisfies OperationContract);
export const editAdminCommentOperation = Object.freeze({ operationId: 'editAdminComment', method: 'PATCH', path: '/admin/comments/{commentId}' } satisfies OperationContract);
export const deleteAdminCommentOperation = Object.freeze({ operationId: 'deleteAdminComment', method: 'DELETE', path: '/admin/comments/{commentId}' } satisfies OperationContract);
export const moderateAdminCommentOperation = Object.freeze({ operationId: 'moderateAdminComment', method: 'PUT', path: '/admin/comments/{commentId}/moderation' } satisfies OperationContract);
export const setAdminCommentMetaOperation = Object.freeze({ operationId: 'setAdminCommentMeta', method: 'PUT', path: '/admin/comments/{commentId}/meta' } satisfies OperationContract);
export const deleteAdminCommentMetaOperation = Object.freeze({ operationId: 'deleteAdminCommentMeta', method: 'DELETE', path: '/admin/comments/{commentId}/meta/{metaKey}' } satisfies OperationContract);
export const createAdminPostOperation = Object.freeze({ operationId: 'createAdminPost', method: 'POST', path: '/admin/posts' } satisfies OperationContract);
export const getAdminPostEditorOptionsOperation = Object.freeze({ operationId: 'getAdminPostEditorOptions', method: 'GET', path: '/admin/posts/editor-options' } satisfies OperationContract);
export const listAdminPostTypesOperation = Object.freeze({ operationId: 'listAdminPostTypes', method: 'GET', path: '/admin/post-types' } satisfies OperationContract);
export const listSitePostTypesOperation = Object.freeze({ operationId: 'listSitePostTypes', method: 'GET', path: '/admin/site/post-types' } satisfies OperationContract);
export const putSitePostTypeOperation = Object.freeze({ operationId: 'putSitePostType', method: 'PUT', path: '/admin/site/post-types/{postType}' } satisfies OperationContract);
export const resetSitePostTypeOperation = Object.freeze({ operationId: 'resetSitePostType', method: 'DELETE', path: '/admin/site/post-types/{postType}' } satisfies OperationContract);
export const getSitePostFieldsOperation = Object.freeze({ operationId: 'getSitePostFields', method: 'GET', path: '/admin/site/post-types/{postType}/fields' } satisfies OperationContract);
export const updateSitePostFieldsOperation = Object.freeze({ operationId: 'updateSitePostFields', method: 'PUT', path: '/admin/site/post-types/{postType}/fields' } satisfies OperationContract);
export const getAdminPostFieldsOperation = Object.freeze({ operationId: 'getAdminPostFields', method: 'GET', path: '/admin/posts/{postId}/fields' } satisfies OperationContract);
export const updateAdminPostFieldsOperation = Object.freeze({ operationId: 'updateAdminPostFields', method: 'PUT', path: '/admin/posts/{postId}/fields' } satisfies OperationContract);
export const listAdminTermsOperation = Object.freeze({ operationId: 'listAdminTerms', method: 'GET', path: '/admin/terms' } satisfies OperationContract);
export const getAdminPostOperation = Object.freeze({ operationId: 'getAdminPost', method: 'GET', path: '/admin/posts/{postId}' } satisfies OperationContract);
export const updateAdminPostOperation = Object.freeze({ operationId: 'updateAdminPost', method: 'PUT', path: '/admin/posts/{postId}' } satisfies OperationContract);
export const deleteAdminPostOperation = Object.freeze({ operationId: 'deleteAdminPost', method: 'DELETE', path: '/admin/posts/{postId}' } satisfies OperationContract);
export const listAdminPostRevisionsOperation = Object.freeze({ operationId: 'listAdminPostRevisions', method: 'GET', path: '/admin/posts/{postId}/revisions' } satisfies OperationContract);
export const getAdminPostAutosaveOperation = Object.freeze({ operationId: 'getAdminPostAutosave', method: 'GET', path: '/admin/posts/{postId}/autosave' } satisfies OperationContract);
export const replaceAdminPostAutosaveOperation = Object.freeze({ operationId: 'replaceAdminPostAutosave', method: 'PUT', path: '/admin/posts/{postId}/autosave' } satisfies OperationContract);
export const deleteAdminPostAutosaveOperation = Object.freeze({ operationId: 'deleteAdminPostAutosave', method: 'DELETE', path: '/admin/posts/{postId}/autosave' } satisfies OperationContract);
export const getPostTermAssignmentOperation = Object.freeze({ operationId: 'getPostTermAssignment', method: 'GET', path: '/admin/posts/{postId}/terms' } satisfies OperationContract);
export const getAdminPostBlocksOperation = Object.freeze({ operationId: 'getAdminPostBlocks', method: 'GET', path: '/admin/posts/{postId}/blocks' } satisfies OperationContract);
export const replaceAdminPostBlocksOperation = Object.freeze({ operationId: 'replaceAdminPostBlocks', method: 'PUT', path: '/admin/posts/{postId}/blocks' } satisfies OperationContract);
export const getAdminPostFeaturedMediaOperation = Object.freeze({ operationId: 'getAdminPostFeaturedMedia', method: 'GET', path: '/admin/posts/{postId}/featured-media' } satisfies OperationContract);
export const replaceAdminPostFeaturedMediaOperation = Object.freeze({ operationId: 'replaceAdminPostFeaturedMedia', method: 'PUT', path: '/admin/posts/{postId}/featured-media' } satisfies OperationContract);
export const deleteAdminPostFeaturedMediaOperation = Object.freeze({ operationId: 'deleteAdminPostFeaturedMedia', method: 'DELETE', path: '/admin/posts/{postId}/featured-media' } satisfies OperationContract);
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
export const listAdminPluginsOperation = Object.freeze({ operationId: 'listAdminPlugins', method: 'GET', path: '/admin/plugins' } satisfies OperationContract);
export const getAdminPluginOperation = Object.freeze({ operationId: 'getAdminPlugin', method: 'GET', path: '/admin/plugins/{pluginKey}' } satisfies OperationContract);
export const updateAdminPluginStateOperation = Object.freeze({ operationId: 'updateAdminPluginState', method: 'PUT', path: '/admin/plugins/{pluginKey}/state' } satisfies OperationContract);
export const listAdminThemesOperation = Object.freeze({ operationId: 'listAdminThemes', method: 'GET', path: '/admin/themes' } satisfies OperationContract);
export const getAdminThemeOperation = Object.freeze({ operationId: 'getAdminTheme', method: 'GET', path: '/admin/themes/{themeKey}' } satisfies OperationContract);
export const updateAdminThemeStateOperation = Object.freeze({ operationId: 'updateAdminThemeState', method: 'PUT', path: '/admin/themes/{themeKey}/state' } satisfies OperationContract);
export const listAdminLanguagesOperation = Object.freeze({ operationId: 'listAdminLanguages', method: 'GET', path: '/admin/languages' } satisfies OperationContract);
export const getAdminLanguageOperation = Object.freeze({ operationId: 'getAdminLanguage', method: 'GET', path: '/admin/languages/{languageKey}' } satisfies OperationContract);
export const updateAdminLanguageStateOperation = Object.freeze({ operationId: 'updateAdminLanguageState', method: 'PUT', path: '/admin/languages/{languageKey}/state' } satisfies OperationContract);
export const getPlatformDatabaseReportOperation = Object.freeze({ operationId: 'getPlatformDatabaseReport', method: 'GET', path: '/admin/platform/database' } satisfies OperationContract);
export const getPlatformDatabaseTableOperation = Object.freeze({ operationId: 'getPlatformDatabaseTable', method: 'GET', path: '/admin/platform/database/tables/{table}' } satisfies OperationContract);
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
export const updatePlatformNetworkOperation = Object.freeze({ operationId: 'updatePlatformNetwork', method: 'PUT', path: '/admin/platform/networks/{networkId}' } satisfies OperationContract);
export const createPlatformSiteOperation = Object.freeze({ operationId: 'createPlatformSite', method: 'POST', path: '/admin/platform/sites' } satisfies OperationContract);
export const updatePlatformSiteOperation = Object.freeze({ operationId: 'updatePlatformSite', method: 'PATCH', path: '/admin/platform/sites/{siteId}' } satisfies OperationContract);
export const deletePlatformSiteOperation = Object.freeze({ operationId: 'deletePlatformSite', method: 'DELETE', path: '/admin/platform/sites/{siteId}' } satisfies OperationContract);
export const createNetworkSiteOperation = Object.freeze({ operationId: 'createNetworkSite', method: 'POST', path: '/admin/network/sites' } satisfies OperationContract);
export const updateNetworkSiteOperation = Object.freeze({ operationId: 'updateNetworkSite', method: 'PATCH', path: '/admin/network/sites/{siteId}' } satisfies OperationContract);
export const deleteNetworkSiteOperation = Object.freeze({ operationId: 'deleteNetworkSite', method: 'DELETE', path: '/admin/network/sites/{siteId}' } satisfies OperationContract);

export const implementedOperationContracts = Object.freeze([
  getApiInfoOperation,
  getActiveThemeAssetsOperation,
  getAuthMethodsOperation,
  requestOtpOperation,
  startBrowserAuthOperation,
  authorizeBrowserAuthOperation,
  exchangeBrowserAuthOperation,
  verifyOtpOperation,
  verifyPasswordOperation,
  getAuthSessionOperation,
  logoutOperation,
  listMembersOperation,
  getMemberProfileOperation,
  getMyProfileFieldsOperation,
  updateMyProfileFieldsOperation,
  exportMyProfileDataOperation,
  eraseMyProfileDataOperation,
  listMyConnectionsOperation,
  requestMemberConnectionOperation,
  updateMemberConnectionOperation,
  removeMemberConnectionOperation,
  listAccessibleNetworksOperation,
  listFieldGroupsOperation,
  listPostsOperation,
  listPostCommentsOperation,
  submitPostCommentOperation,
  listPostCommentUpdatesOperation,
  editOwnCommentOperation,
  setCommentReactionOperation,
  setCommentSubscriptionOperation,
  listBlockTypesOperation,
  getPublicPostBlocksOperation,
  listActiveLanguagesOperation,
  getLanguageCatalogOperation,
  getSitePresentationOperation,
  listNotificationsOperation,
  markAllNotificationsReadOperation,
  updateNotificationStateOperation,
  uploadFormAttachmentOperation,
  getFormAttachmentOperation,
  discardFormAttachmentOperation,
  getFormAttachmentContentOperation,
  getAdminFormAttachmentContentOperation,
  getPublishedFormOperation,
  submitFormOperation,
  saveFormDraftOperation,
  getFormDraftOperation,
  queryAdminFormFieldSourceOperation,
  queryFormFieldSourceOperation,
  queryMyProfileFieldSourceOperation,
  queryAdminPostFieldSourceOperation,
  deleteOwnFormDraftOperation,
  exportAdminFormSubmissionsOperation,
  getFormReceiptOperation,
  listAdminFormsOperation,
  createAdminFormOperation,
  listAdminFormTemplatesOperation,
  createAdminFormTemplateOperation,
  deleteAdminFormTemplateOperation,
  getAdminFormCreationOperation,
  duplicateAdminFormOperation,
  getAdminFormOperation,
  updateAdminFormOperation,
  listAdminFormSubmissionsOperation,
  listAdminFormDraftsOperation,
  deleteAdminFormDraftOperation,
  getAdminFormSubmissionOperation,
  deleteAdminFormSubmissionOperation,
  getAdminFormSubmissionAuditOperation,
  getAdminEnvironmentOperation,
  getSiteSettingsOperation,
  updateSiteSettingsOperation,
  getSitePermalinkSettingsOperation,
  updateSitePermalinkSettingsOperation,
  getNetworkSettingsOperation,
  updateNetworkSettingsOperation,
  listPlatformChannelsOperation,
  updatePlatformChannelOperation,
  listNetworkChannelsOperation,
  updateNetworkChannelOperation,
  deleteNetworkChannelOperation,
  getPlatformManagedChannelConnectionOperation,
  startPlatformManagedChannelConnectionOperation,
  recoverPlatformManagedChannelConnectionOperation,
  disconnectPlatformManagedChannelConnectionOperation,
  getNetworkManagedChannelConnectionOperation,
  startNetworkManagedChannelConnectionOperation,
  recoverNetworkManagedChannelConnectionOperation,
  disconnectNetworkManagedChannelConnectionOperation,
  listAdminTasksOperation,
  getAdminQueueHealthOperation,
  getAdminPlatformHealthOperation,
  shutdownAdminTaskWorkerOperation,
  getAdminTaskOperation,
  retryAdminTaskOperation,
  replayAdminTaskOperation,
  getPlatformProfileFieldsOperation,
  updatePlatformProfileFieldsOperation,
  getNetworkProfileFieldsOperation,
  updateNetworkProfileFieldsOperation,
  listPlatformMemberTypesOperation,
  updatePlatformMemberTypeOperation,
  deletePlatformMemberTypeOperation,
  listNetworkMemberTypesOperation,
  updateNetworkMemberTypeOperation,
  deleteNetworkMemberTypeOperation,
  assignNetworkUserMemberTypeOperation,
  listPlatformNetworkPlansOperation,
  updatePlatformNetworkPlanOperation,
  getPlatformNetworkSubscriptionOperation,
  updatePlatformNetworkSubscriptionOperation,
  getNetworkSubscriptionOperation,
  listPlatformNetworkSubscriptionsOperation,
  listNetworkUserMembershipPlansOperation,
  getNetworkUserMembershipPlanOptionsOperation,
  getNetworkUserMembershipPlanOperation,
  updateNetworkUserMembershipPlanOperation,
  deleteNetworkUserMembershipPlanOperation,
  listNetworkUserMembershipsOperation,
  getNetworkUserMembershipOperation,
  updateNetworkUserMembershipPlanAssignmentOperation,
  endNetworkUserMembershipOperation,
  searchPluginMarketplaceOperation,
  installPluginMarketplaceReleaseOperation,
  updatePluginUpdatePolicyOperation,
  searchThemeMarketplaceOperation,
  installThemeMarketplaceReleaseOperation,
  updateThemeUpdatePolicyOperation,
  searchLanguageMarketplaceOperation,
  installLanguageMarketplaceReleaseOperation,
  updateLanguageUpdatePolicyOperation,
  listAdminPostsOperation,
  listAdminCommentsOperation,
  getAdminCommentOperation,
  editAdminCommentOperation,
  deleteAdminCommentOperation,
  moderateAdminCommentOperation,
  setAdminCommentMetaOperation,
  deleteAdminCommentMetaOperation,
  createAdminPostOperation,
  getAdminPostEditorOptionsOperation,
  listAdminPostTypesOperation,
  listSitePostTypesOperation,
  putSitePostTypeOperation,
  resetSitePostTypeOperation,
  getSitePostFieldsOperation,
  updateSitePostFieldsOperation,
  getAdminPostFieldsOperation,
  updateAdminPostFieldsOperation,
  listAdminTermsOperation,
  getAdminPostOperation,
  updateAdminPostOperation,
  deleteAdminPostOperation,
  listAdminPostRevisionsOperation, getAdminPostAutosaveOperation, replaceAdminPostAutosaveOperation, deleteAdminPostAutosaveOperation,
  getPostTermAssignmentOperation,
  Object.freeze({ operationId: 'previewAdminPostBlocks', method: 'POST', path: '/admin/posts/{postId}/blocks/preview' } satisfies OperationContract),
  Object.freeze({ operationId: 'listAdminBlockPatterns', method: 'GET', path: '/admin/posts/{postId}/block-patterns' } satisfies OperationContract),
  Object.freeze({ operationId: 'createAdminBlockPattern', method: 'POST', path: '/admin/posts/{postId}/block-patterns' } satisfies OperationContract),
  Object.freeze({ operationId: 'getAdminBlockPattern', method: 'GET', path: '/admin/posts/{postId}/block-patterns/{patternId}' } satisfies OperationContract),
  Object.freeze({ operationId: 'updateAdminBlockPattern', method: 'PUT', path: '/admin/posts/{postId}/block-patterns/{patternId}' } satisfies OperationContract),
  Object.freeze({ operationId: 'deleteAdminBlockPattern', method: 'DELETE', path: '/admin/posts/{postId}/block-patterns/{patternId}' } satisfies OperationContract),
  Object.freeze({ operationId: 'publishAdminBlockPattern', method: 'POST', path: '/admin/posts/{postId}/block-patterns/{patternId}/publish' } satisfies OperationContract),
  Object.freeze({ operationId: 'listAdminBlockNotes', method: 'GET', path: '/admin/posts/{postId}/block-notes' } satisfies OperationContract),
  Object.freeze({ operationId: 'createAdminBlockNote', method: 'POST', path: '/admin/posts/{postId}/block-notes' } satisfies OperationContract),
  Object.freeze({ operationId: 'updateAdminBlockNote', method: 'PUT', path: '/admin/posts/{postId}/block-notes/{noteId}' } satisfies OperationContract),
  Object.freeze({ operationId: 'deleteAdminBlockNote', method: 'DELETE', path: '/admin/posts/{postId}/block-notes/{noteId}' } satisfies OperationContract),
  getAdminPostBlocksOperation,
  replaceAdminPostBlocksOperation,
  getAdminPostFeaturedMediaOperation,
  replaceAdminPostFeaturedMediaOperation,
  deleteAdminPostFeaturedMediaOperation,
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
  listAdminPluginsOperation,
  getPluginUiAssetOperation,
  listPluginApplicationsOperation,
  getPluginApplicationOperation,
  getPluginApplicationSettingsOperation,
  ...pluginRecordOperations,
  replacePluginApplicationSettingsOperation,
  mutatePluginApplicationSettingOperation,
  invokePluginApplicationOperationOperation,
  enqueuePluginTaskOperation,
  removePluginApplicationOperation,
  getAdminPluginOperation,
  updateAdminPluginStateOperation,
  listAdminThemesOperation,
  getAdminThemeOperation,
  updateAdminThemeStateOperation,
  listAdminLanguagesOperation,
  getAdminLanguageOperation,
  updateAdminLanguageStateOperation,
  getPlatformDatabaseReportOperation,
  getPlatformDatabaseTableOperation,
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
  updatePlatformNetworkOperation,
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
