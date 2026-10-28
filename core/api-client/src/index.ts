import { validateBlockTreeResponse } from './block-tree.ts';
import { validatePostResponse } from './contract-validation.ts';
export { validateBlockTreeResponse, validateBlockContent } from './block-tree.ts';
export { createPostCommandKey, postCreationCommandPolicy } from './post-creation-command.ts';
export { createPluginOperationCommandKey, isPluginOperationCommandKey, pluginOperationCommandExpiry, pluginOperationCommandPolicy } from './plugin-operation-command.ts';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationOptions,
  type UseQueryOptions,
} from '@tanstack/react-query';
import type { components, operations } from './generated/openapi';
export { ApiClient, ApiError, MAX_API_RESPONSE_BYTES, type ApiClientOptions, type ApiDownloadOptions } from './transport.ts';
import { ApiClient, ApiError } from './transport.ts';
import { DEFAULT_LANGUAGE_TEXT_DOMAIN } from '@platform/extensions';

type Schemas = components['schemas'];

export type ApiOperationId = keyof operations;
export type ApiInfo = Schemas['ApiInfo'];
export type PublicBlockTree = Schemas['PublicBlockTree'];
export type PluginRecordSnapshot = Schemas['PluginRecordSnapshot'];
export type PluginRecordDescriptor = Schemas['PluginRecordDescriptor'];
export type PluginRecordPage = Schemas['PluginRecordPage'];
export type PluginRecordDeletion = Schemas['PluginRecordDeletion'];
export type CreatePluginRecordInput = operations['createPluginRecord']['requestBody']['content']['application/json'];
export type ReplacePluginRecordInput = operations['replacePluginRecord']['requestBody']['content']['application/json'];
export type TranslatePluginRecordInput = operations['translatePluginRecord']['requestBody']['content']['application/json'];
export type PluginApplicationDescriptor = Schemas['PluginApplicationDescriptor'];
export type PluginUiDescriptor = Schemas['PluginUiDescriptor'];
export type PluginApplicationPage = Schemas['PluginApplicationPage'];
export type PluginApplicationSettings = Schemas['PluginApplicationSettings'];
export type ReplacePluginApplicationSettingsInput = Schemas['ReplacePluginApplicationSettingsInput'];
export type MutatePluginApplicationSettingInput = Schemas['MutatePluginApplicationSettingInput'];
export type InvokePluginApplicationInput = Schemas['InvokePluginApplicationInput'];
export type PluginApplicationResult = Schemas['PluginApplicationResult'];
export type PluginApplicationRemoval = Schemas['PluginApplicationRemoval'];
export type ThemeAssetSnapshot = Schemas['ThemeAssetSnapshot'];
export type AuthMethods = Schemas['AuthMethods'];
export type AuthUser = Schemas['AuthUser'];
export type AuthSession = Schemas['AuthSession'];
export type OtpRequestInput = Schemas['OtpRequest'];
export type OtpResult = Schemas['OtpResult'];
export type OtpVerifyInput = Schemas['OtpVerify'];
export type PasswordVerifyInput = Schemas['PasswordVerify'];
export type BrowserAuthStartInput = Schemas['BrowserAuthStart'];
export type BrowserAuthStartResult = Schemas['BrowserAuthStartResult'];
export type BrowserAuthAuthorizeInput = Schemas['BrowserAuthAuthorize'];
export type BrowserAuthAuthorizeResult = Schemas['BrowserAuthAuthorizeResult'];
export type BrowserAuthExchangeInput = Schemas['BrowserAuthExchange'];
export type BrowserAuthExchangeResult = Schemas['BrowserAuthExchangeResult'];
export type Post = Schemas['Post'];
export type CreatePostInput = Schemas['CreatePost'];
export type UpdatePostInput = Schemas['UpdatePost'];
export type PostRevision = Schemas['PostRevision'];
export type AdminPostListQuery = operations['listAdminPosts']['parameters']['query'];
export type PostEditorOptions = Schemas['PostEditorOptions'];
export type PostEditorOptionsQuery = NonNullable<operations['getAdminPostEditorOptions']['parameters']['query']>;
export type PostTypeDefinition = Schemas['PostTypeDefinition'];
export type PostTypeDefinitionPage = Schemas['PostTypeDefinitionPage'];
export type SitePostTypeConfiguration = Schemas['SitePostTypeConfiguration'];
export type SitePostTypeConfigurationPage = Schemas['SitePostTypeConfigurationPage'];
export type PutSitePostTypeInput = Schemas['PutSitePostTypeInput'];
export type PostFieldSchema = Schemas['PostFieldSchema'];
export type UpdatePostFieldSchemaInput = Schemas['UpdatePostFieldSchemaInput'];
export type PostFieldValues = Schemas['PostFieldValues'];
export type UpdatePostFieldValuesInput = Schemas['UpdatePostFieldValuesInput'];
export type Block = Schemas['Block'];
export type BlockMetadata = Schemas['BlockMetadata'];
export type BlockStyle = Schemas['BlockStyle'];
export type BlockStyleValues = Schemas['BlockStyleValues'];
export type BlockPreview = Schemas['BlockPreview'];
export type BlockPattern = Schemas['BlockPattern'];
export type BlockPatternSummary = Schemas['BlockPatternSummary'];
export type BlockPatternPage = Schemas['BlockPatternPage'];
export type CreateBlockPatternInput = Schemas['CreateBlockPatternInput'];
export type UpdateBlockPatternInput = Schemas['UpdateBlockPatternInput'];
export type BlockAuthoringNote = Schemas['BlockAuthoringNote'];
export type BlockAuthoringNotePage = Schemas['BlockAuthoringNotePage'];
export type CreateBlockNoteInput = Schemas['CreateBlockNoteInput'];
export type UpdateBlockNoteInput = Schemas['UpdateBlockNoteInput'];
export type BlockAuthoringRevisionInput = Schemas['BlockAuthoringRevisionInput'];
export type BlockContent = Schemas['BlockContent'];
export type BlockCondition = Schemas['BlockCondition'];
export type BlockConditionRule = Schemas['BlockConditionRule'];
export type BlockTree = Schemas['BlockTree'];
export type BlockTypeDefinition = Schemas['BlockTypeDefinition'];
export type BlockTypePage = Schemas['BlockTypePage'];
export type BlockEditorSchema = Schemas['BlockEditorSchema'];
export type ReplaceBlocks = Schemas['ReplaceBlocks'];
export type Taxonomy = Schemas['Taxonomy'];
export type AdminTerm = Schemas['AdminTerm'];
export type AdminTermPage = Schemas['AdminTermPage'];
export type AdminTermListQuery = operations['listAdminTerms']['parameters']['query'];
export type CreateAdminTermInput = Schemas['CreateAdminTerm'];
export type UpdateAdminTermInput = Schemas['UpdateAdminTerm'];
export type PostTermAssignment = Schemas['PostTermAssignment'];
export type ReplacePostTermAssignmentInput = Schemas['ReplacePostTermAssignment'];
export type Member = Schemas['Member'];
export type MemberPage = Schemas['MemberPage'];
export type MemberProfile = Schemas['MemberProfile'];
export type ProfileFieldValues = Schemas['ProfileFieldValues'];
export type UpdateProfileFieldValuesInput = Schemas['UpdateProfileFieldValuesInput'];
export type ProfilePrivacyExport = Schemas['ProfilePrivacyExport'];
export type EraseProfileDataInput = Schemas['EraseProfileDataInput'];
export type ProfilePrivacyErasure = Schemas['ProfilePrivacyErasure'];
export type ListMembersQuery = NonNullable<operations['listMembers']['parameters']['query']>;
export type ProfileConnection = Schemas['ProfileConnection'];
export type ProfileConnectionPage = Schemas['ProfileConnectionPage'];
export type ConnectionRequestInput = Schemas['ConnectionRequestInput'];
export type ConnectionRevisionInput = Schemas['ConnectionRevisionInput'];
export type ConnectionUpdateInput = Schemas['ConnectionUpdateInput'];
export type ListMyConnectionsQuery = NonNullable<operations['listMyConnections']['parameters']['query']>;
export type NetworkAccessPage = Schemas['NetworkAccessPage'];
export type ListAccessibleNetworksQuery = NonNullable<operations['listAccessibleNetworks']['parameters']['query']>;
export type FieldGroup = Schemas['FieldGroup'];
export type FieldGroupPage = Schemas['FieldGroupPage'];
export type ListFieldGroupsQuery = NonNullable<operations['listFieldGroups']['parameters']['query']>;
export type ProfileFieldSchema = Schemas['ProfileFieldSchema'];
export type UpdateProfileFieldSchemaInput = Schemas['UpdateProfileFieldSchemaInput'];
export type ProfileFieldOverride = Schemas['ProfileFieldOverride'];
export type NetworkProfileFieldOverrides = Schemas['NetworkProfileFieldOverrides'];
export type NetworkProfileFieldSchema = Schemas['NetworkProfileFieldSchema'];
export type UpdateNetworkProfileFieldSchemaInput = Schemas['UpdateNetworkProfileFieldSchemaInput'];
export type PostPage = Schemas['PostPage'];
export type PublishedPostPage = Schemas['PublishedPostPage'];
export type ListPostsQuery = NonNullable<operations['listPosts']['parameters']['query']>;
export type Comment = Schemas['Comment'];
export type AdminComment = Schemas['AdminComment'];
export type CommentPage = Schemas['CommentPage'];
export type AdminCommentPage = Schemas['AdminCommentPage'];
export type SubmitCommentInput = Schemas['SubmitComment'];
export type EditCommentInput = Schemas['EditComment'];
export type ModerateCommentInput = Schemas['ModerateComment'];
export type CommentMeta = Schemas['CommentMeta'];
export type CommentReaction = Schemas['CommentReaction'];
export type CommentSubscription = Schemas['CommentSubscription'];
export type SetCommentReactionInput = Schemas['SetCommentReaction'];
export type SetCommentSubscriptionInput = Schemas['SetCommentSubscription'];
export type AdminCommentListQuery = NonNullable<operations['listAdminComments']['parameters']['query']>;
export type PostCommentListQuery = NonNullable<operations['listPostComments']['parameters']['query']>;
export type FeaturedMedia = Schemas['FeaturedMedia'];
export type FeaturedMediaItem = Schemas['FeaturedMediaItem'];
export type FeaturedMediaItemInput = Schemas['FeaturedMediaItemInput'];
export type ReplaceFeaturedMediaInput = Schemas['ReplaceFeaturedMedia'];
export type ActiveLanguage = Schemas['ActiveLanguage'];
export type LanguageMessageCatalog = Schemas['LanguageMessageCatalog'];
export type Notification = Schemas['Notification'];
export type NotificationPage = Schemas['NotificationPage'];
export type NotificationStateInput = Schemas['NotificationStateInput'];
export type NotificationReadAllInput = Schemas['NotificationReadAllInput'];
export type NotificationReadAllResult = Schemas['NotificationReadAllResult'];
export type ListNotificationsQuery = NonNullable<operations['listNotifications']['parameters']['query']>;
export type FormStatus = Schemas['FormStatus'];
export type FormSummary = Schemas['FormSummary'];
export type FormDefinition = Schemas['FormDefinition'];
export type FormConfirmation = Schemas['FormConfirmation'];
export type FormConfirmationCondition = Schemas['FormConfirmationCondition'];
export type FormConfirmationRule = Schemas['FormConfirmationRule'];
export type FormNotification = Schemas['FormNotification'];
export type FormWebhook = Schemas['FormWebhook'];
export type FormSubmissionExport = Schemas['FormSubmissionExport'];
export type FormSpamProtection = Schemas['FormSpamProtection'];
export type FormPage = Schemas['FormPage'];
export type CreateFormInput = Schemas['CreateForm'];
export type FormTemplatePage = Schemas['FormTemplatePage'];
export type FormTemplate = Schemas['FormTemplate'];
export type SaveFormTemplateInput = Schemas['SaveFormTemplate'];
export type UpdateFormInput = Schemas['UpdateForm'];
export type FormAnswer = Schemas['FormAnswer'];
export type SubmitFormInput = Schemas['SubmitForm'];
export type FormSubmissionReceipt = Schemas['FormSubmissionReceipt'];
export type FormDraft = Schemas['FormDraft'];
export type FormAttachment = Schemas['FormAttachment'];
export type FormDraftReceipt = Schemas['FormDraftReceipt'];
export type FormSubmissionSummary = Schemas['FormSubmissionSummary'];
export type FormSubmissionDetail = Schemas['FormSubmissionDetail'];
export type FormSubmissionPage = Schemas['FormSubmissionPage'];
export type FormDraftPage = Schemas['FormDraftPage'];
export type FormDraftSummary = FormDraftPage['items'][number];
export type FormSubmissionAuditEvent = Schemas['FormSubmissionAuditEvent'];
export type FormSubmissionAuditPage = Schemas['FormSubmissionAuditPage'];
export type AdminFormListQuery = NonNullable<operations['listAdminForms']['parameters']['query']>;
export type RoleCapabilityGroup = Schemas['RoleCapabilityGroup'];
export type RolePermissionState = Schemas['RolePermissionState'];
export type AdminScope = Schemas['AdminScope'];
export type AdminScopeType = Schemas['AdminScopeType'];
export type LifecycleDesiredState = Schemas['LifecycleDesiredState'];
export type LifecycleEffectiveState = Schemas['LifecycleEffectiveState'];
export type PluginKey = Schemas['PluginKey'];
export type AdminPlugin = Schemas['AdminPlugin'];
export type AdminPluginPage = Schemas['AdminPluginPage'];
export type UpdateAdminPluginStateInput = Schemas['UpdateAdminPluginState'];
export type AdminPluginListQuery = operations['listAdminPlugins']['parameters']['query'];
export type AdminPluginScopeQuery = operations['getAdminPlugin']['parameters']['query'];
export type ThemeKey = Schemas['ThemeKey'];
export type AdminTheme = Schemas['AdminTheme'];
export type AdminThemePage = Schemas['AdminThemePage'];
export type UpdateAdminThemeStateInput = Schemas['UpdateAdminThemeState'];
export type AdminThemeListQuery = operations['listAdminThemes']['parameters']['query'];
export type AdminThemeScopeQuery = operations['getAdminTheme']['parameters']['query'];
export type LanguageKey = Schemas['LanguageKey'];
export type AdminLanguage = Schemas['AdminLanguage'];
export type ExtensionUpdatePolicy = Schemas['ExtensionUpdatePolicy'];
export type ExtensionUpdatePolicyInput = Schemas['ExtensionUpdatePolicyInput'];
export type AdminLanguagePage = Schemas['AdminLanguagePage'];
export type UpdateAdminLanguageStateInput = Schemas['UpdateAdminLanguageState'];
export type AdminLanguageListQuery = operations['listAdminLanguages']['parameters']['query'];
export type AdminLanguageScopeQuery = operations['getAdminLanguage']['parameters']['query'];
export type AdminRoleSummary = Schemas['AdminRoleSummary'];
export type AdminRolePage = Schemas['AdminRolePage'];
export type AdminRole = Schemas['AdminRole'];
export type RoleKey = Schemas['RoleKey'];
export type RoleOverrideState = Schemas['RoleOverrideState'];
export type RoleCapabilityUpdate = Schemas['RoleCapabilityUpdate'];
export type UpdateAdminRoleInput = Schemas['UpdateAdminRole'];
export type CreateAdminRoleInput = Schemas['CreateAdminRole'];
export type BulkDeleteAdminRolesInput = Schemas['BulkDeleteAdminRoles'];
export type BulkDeleteAdminRolesResult = Schemas['BulkDeleteAdminRolesResult'];
export type BulkAssignAdminRoleInput = Schemas['BulkAssignAdminRole'];
export type BulkAssignAdminRoleResult = Schemas['BulkAssignAdminRoleResult'];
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
export type BackgroundTaskStatus = Schemas['BackgroundTaskStatus'];
export type BackgroundTaskSummary = Schemas['BackgroundTaskSummary'];
export type BackgroundTaskDetail = Schemas['BackgroundTaskDetail'];
export type BackgroundTaskPage = Schemas['BackgroundTaskPage'];
export type BackgroundQueueHealth = Schemas['BackgroundQueueHealth'];
export type BackgroundQueueWorkerControl = Schemas['BackgroundQueueWorkerControl'];
export type PlatformOperationalHealth = Schemas['PlatformOperationalHealth'];
export type AdminTaskListQuery = NonNullable<operations['listAdminTasks']['parameters']['query']>;
export type PlatformDashboard = Schemas['PlatformDashboard'];
export type NetworkSettings = Schemas['NetworkSettings'];
export type UpdateNetworkSettingsInput = Schemas['UpdateNetworkSettings'];
export type ChannelConfiguration = Schemas['ChannelConfiguration'];
export type ReplaceChannelConfigurationInput = Schemas['ReplaceChannelConfiguration'];
export type NotificationTransport = ChannelConfiguration['channel_type'];
export type ManagedChannelConnectionProvider = Schemas['ManagedChannelConnectionProvider'];
export type ManagedChannelConnectionState = Schemas['ManagedChannelConnectionState'];
export type ManagedChannelConnectionArtifact = Schemas['ManagedChannelConnectionArtifact'];
export type ManagedChannelConnectionStartResult = Schemas['ManagedChannelConnectionStartResult'];
export type ManagedChannelDisconnectResult = Schemas['ManagedChannelDisconnectResult'];
export type StartManagedChannelConnectionInput = Schemas['StartManagedChannelConnection'];
export type SiteSettings = Schemas['SiteSettings'];
export type UpdateSiteSettingsInput = Schemas['UpdateSiteSettings'];
export type SiteBehaviorSettings = Schemas['SiteBehaviorSettings'];
export type UpdateSiteBehaviorSettings = Schemas['UpdateSiteBehaviorSettings'];
export type SiteDesignSystem = Schemas['SiteDesignSystem'];
export type SiteDesignSystemInput = Schemas['SiteDesignSystemInput'];
export type SiteDesignSystemSources = Schemas['SiteDesignSystemSources'];
export type SitePresentation = Schemas['SitePresentation'];
export type SiteArchiveBases = Schemas['SiteArchiveBases'];
export type UpdateSitePresentation = Schemas['UpdateSitePresentation'];
export type SiteNavigationPlacement = Schemas['SiteNavigationPlacement'];
export type SiteWidgetPlacement = Schemas['SiteWidgetPlacement'];
export type SitePermalinkSettings = Schemas['SitePermalinkSettings'];
export type UpdateSitePermalinkSettingsInput = Schemas['UpdateSitePermalinkSettings'];
export type PageInfo = Schemas['PageInfo'];
export type PublishedPostArchiveContext = Schemas['PublishedPostArchiveContext'];
export type PlatformNetwork = Schemas['PlatformNetwork'];
export type PlatformSite = Schemas['PlatformSite'];
export type PlatformNetworkPage = Schemas['PlatformNetworkPage'];
export type PlatformSitePage = Schemas['PlatformSitePage'];
export type PlatformUserSummary = Schemas['PlatformUserSummary'];
export type PlatformUser = Schemas['PlatformUser'];
export type PlatformUserMembership = Schemas['PlatformUserMembership'];
export type UserSiteAccess = Schemas['UserSiteAccess'];
export type PlatformUserPage = Schemas['PlatformUserPage'];
export type PlatformUserListQuery = NonNullable<operations['listPlatformUsers']['parameters']['query']>;
export type NetworkAdminUserSummary = Schemas['NetworkAdminUserSummary'];
export type NetworkAdminUser = Schemas['NetworkAdminUser'];
export type NetworkAdminUserPage = Schemas['NetworkAdminUserPage'];
export type SiteAdminUserListQuery = NonNullable<operations['listSiteAdminUsers']['parameters']['query']>;
export type NetworkAdminUserListQuery = NonNullable<operations['listNetworkAdminUsers']['parameters']['query']>;
export type NetworkAdminUserScopeQuery = NonNullable<operations['getNetworkAdminUser']['parameters']['query']>;
export type UpdatePlatformUserInput = Schemas['UpdatePlatformUser'];
export type UpdateUserMembershipInput = Schemas['UpdateUserMembership'];
export type RegenerateMemberSlugInput = Schemas['RegenerateMemberSlug'];
export type MemberSlugResult = Schemas['MemberSlugResult'];
export type AssignUserRoleInput = Schemas['AssignUserRole'];
export type PlatformUserRoleOptionsQuery = NonNullable<operations['listPlatformUserRoleOptions']['parameters']['query']>;
export type CreateNetworkInput = Schemas['CreateNetwork'];
export type UpdateNetworkInput = Schemas['UpdateNetwork'];
export type SiteConfigurationInput = Schemas['SiteConfiguration'];
export type CreateSiteInput = Schemas['CreateSite'];
export type CreateNetworkSiteInput = Schemas['CreateNetworkSite'];
export type UpdateSiteInput = Schemas['UpdateSite'];
export type UpdateNetworkSiteInput = Schemas['UpdateNetworkSite'];
export type Resource = Schemas['Resource'];
export type NetworkSiteListQuery = NonNullable<operations['listNetworkSites']['parameters']['query']>;
export type DatabaseTableColumn = Schemas['DatabaseTableColumn'];
export type DatabaseTableIndex = Schemas['DatabaseTableIndex'];
export type DatabaseTableConstraint = Schemas['DatabaseTableConstraint'];
export type DatabaseTablePolicy = Schemas['DatabaseTablePolicy'];
export type DatabaseTableData = Schemas['DatabaseTableData'];
export type PlatformDatabaseReport = Schemas['PlatformDatabaseReport'];
export type MembershipEntitlement = Schemas['MembershipEntitlement'];
export type MembershipConditionGroup = Schemas['MembershipConditionGroup'];
export type MemberTypeDefinition = Schemas['MemberTypeDefinition'];
export type EffectiveMemberType = Schemas['EffectiveMemberType'];
export type SaveMemberTypeInput = Schemas['SaveMemberTypeInput'];
export type AssignMemberTypeInput = Schemas['AssignMemberTypeInput'];
export type NetworkPlan = Schemas['NetworkPlan'];
export type SaveNetworkPlanInput = Schemas['SaveNetworkPlanInput'];
export type NetworkSubscription = Schemas['NetworkSubscription'];
export type NetworkSubscriptionSummary = Schemas['NetworkSubscriptionSummary'];
export type NetworkSubscriptionPage = Schemas['NetworkSubscriptionPage'];
export type NetworkSubscriptionCommandInput = Schemas['NetworkSubscriptionCommandInput'];
export type UserMembershipPlan = Schemas['UserMembershipPlan'];
export type UserMembershipPlanPage = Schemas['UserMembershipPlanPage'];
export type UserMembershipPlanOptions = Schemas['UserMembershipPlanOptions'];
export type MembershipRoleOption = Schemas['MembershipRoleOption'];
export type MembershipEligibilityField = Schemas['MembershipEligibilityField'];
export type SaveUserMembershipPlanInput = Schemas['SaveUserMembershipPlanInput'];
export type UserMembership = Schemas['UserMembership'];
export type UserMembershipSummary = Schemas['UserMembershipSummary'];
export type UserMembershipPage = Schemas['UserMembershipPage'];
export type StartUserMembershipInput = Schemas['StartUserMembershipInput'];
export type EndUserMembershipInput = Schemas['EndUserMembershipInput'];
export type MarketplacePlugin = Schemas['MarketplacePlugin'];
export type MarketplacePluginPage = Schemas['MarketplacePluginPage'];
export type PluginMarketplaceInstallation = Schemas['PluginMarketplaceInstallation'];
export type PluginMarketplaceListQuery = NonNullable<operations['searchPluginMarketplace']['parameters']['query']>;
export type MarketplaceTheme = Schemas['MarketplaceTheme'];
export type MarketplaceThemePage = Schemas['MarketplaceThemePage'];
export type ThemeMarketplaceInstallation = Schemas['ThemeMarketplaceInstallation'];
export type ThemeMarketplaceListQuery = NonNullable<operations['searchThemeMarketplace']['parameters']['query']>;
export type MarketplaceLanguage = Schemas['MarketplaceLanguage'];
export type MarketplaceLanguagePage = Schemas['MarketplaceLanguagePage'];
export type LanguageInstallation = Schemas['LanguageInstallation'];
export type LanguageMarketplaceListQuery = NonNullable<operations['searchLanguageMarketplace']['parameters']['query']>;

const MAX_ACCESSIBLE_NETWORKS = 5_000;

const browserApi = new ApiClient({
  baseUrl: '',
  credentials: 'include',
  sitePath: () => (typeof window === 'undefined' ? undefined : window.location.pathname),
});

/**
 * Shared browser transport for feature areas that need a small, typed API
 * adapter but must retain the canonical timeout, Site-path, credentials, and
 * error behavior.
 */
export function apiRequest<T>(path: string, options?: RequestInit): Promise<T> {
  return browserApi.request<T>(path, options);
}

export function apiDownload(path: string, options: import('./transport.ts').ApiDownloadOptions): Promise<Blob> {
  return browserApi.download(path, options);
}

export const queryKeys = {
  info: ['api', 'info'] as const,
  activeThemeAssets: ['api', 'theme-assets'] as const,
  session: ['api', 'auth', 'session'] as const,
  authMethods: ['api', 'auth', 'methods'] as const,
  members: ['api', 'members'] as const,
  myConnections: ['api', 'members', 'me', 'connections'] as const,
  myConnectionsList: (query: ListMyConnectionsQuery = {}) => [
    'api', 'members', 'me', 'connections', query.status ?? '', query.limit ?? 30, query.offset ?? 0,
  ] as const,
  accessibleNetworks: ['api', 'networks', 'accessible'] as const,
  posts: ['api', 'posts'] as const,
  notifications: ['api', 'notifications'] as const,
  notificationList: (query: ListNotificationsQuery) => [
    'api', 'notifications', 'list', query.status ?? 'inbox', query.before_id ?? '', query.limit ?? 20,
  ] as const,
  activeLanguages: ['api', 'languages'] as const,
  sitePresentation: ['api', 'presentation'] as const,
  languageCatalog: (locale: string, textDomain: string = DEFAULT_LANGUAGE_TEXT_DOMAIN) => ['api', 'languages', locale, 'catalog', textDomain] as const,
  adminPosts: ['api', 'admin', 'posts'] as const,
  adminPostTypes: ['api', 'admin', 'post-types'] as const,
  sitePostTypes: ['api', 'admin', 'site', 'post-types'] as const,
  sitePostFields: (postType: string) => ['api', 'admin', 'site', 'post-types', postType, 'fields'] as const,
  adminPostFields: (postId: string) => ['api', 'admin', 'posts', postId, 'fields'] as const,
  adminPostList: (query: AdminPostListQuery) => [
    'api', 'admin', 'posts', 'list', query.post_type, query.status ?? '',
    query.search?.trim() ?? '', query.limit ?? 50, query.offset ?? 0,
  ] as const,
  adminPost: (postId: string) => ['api', 'admin', 'posts', 'detail', postId] as const,
  adminPostEditorOptions: (query: PostEditorOptionsQuery) => [
    'api', 'admin', 'posts', 'editor-options', query.post_type, query.locale ?? '',
    query.search?.trim() ?? '', query.exclude_post_id ?? '', query.limit ?? 20,
  ] as const,
  blockTypes: ['api', 'blocks', 'types'] as const,
  publicPostBlocks: (postId: string) => ['api', 'posts', postId, 'blocks'] as const,
  adminPostBlocks: (postId: string) => ['api', 'admin', 'posts', postId, 'blocks'] as const,
  adminBlockPatterns: (postId: string, locale: string, limit = 20, offset = 0) => ['api', 'admin', 'posts', postId, 'block-patterns', locale, limit, offset] as const,
  adminBlockPattern: (postId: string, patternId: string) => ['api', 'admin', 'posts', postId, 'block-patterns', patternId] as const,
  adminBlockNotes: (postId: string, clientId = '', limit = 50, offset = 0) => ['api', 'admin', 'posts', postId, 'block-notes', clientId, limit, offset] as const,
  adminBlockPreview: (postId: string) => ['api', 'admin', 'posts', postId, 'blocks', 'preview'] as const,
  adminPostFeaturedMedia: (postId: string) => ['api', 'admin', 'posts', postId, 'featured-media'] as const,
  adminPostAutosave: (postId: string) => ['api', 'admin', 'posts', postId, 'autosave'] as const,
  adminPostRevisions: (postId: string, limit = 20, offset = 0) => ['api', 'admin', 'posts', postId, 'revisions', limit, offset] as const,
  postComments: (postId: string, query: PostCommentListQuery = {}) => [
    'api', 'posts', postId, 'comments', query.parent_comment_id ?? '', query.after_id ?? '', query.limit ?? 20,
  ] as const,
  adminComments: ['api', 'admin', 'comments'] as const,
  adminCommentList: (query: AdminCommentListQuery = {}) => [
    'api', 'admin', 'comments', 'list', query.post_id ?? '', query.status ?? '',
    query.search?.trim() ?? '', query.limit ?? 20, query.offset ?? 0,
  ] as const,
  adminComment: (commentId: string) => ['api', 'admin', 'comments', commentId] as const,
  adminTerms: ['api', 'admin', 'terms'] as const,
  adminTermList: (query: AdminTermListQuery) => [
    'api', 'admin', 'terms', 'list', query.taxonomy, query.locale, query.status ?? '',
    query.search?.trim() ?? '', query.limit ?? 50, query.offset ?? 0,
  ] as const,
  adminTerm: (termId: string) => ['api', 'admin', 'terms', 'detail', termId] as const,
  postTermAssignment: (postId: string, taxonomy: Taxonomy) =>
    ['api', 'admin', 'posts', postId, 'terms', taxonomy] as const,
  adminEnvironment: ['api', 'admin', 'environment'] as const,
  adminPlugins: ['api', 'admin', 'plugins'] as const,
  adminPluginList: (query: AdminPluginListQuery) => extensionListQueryKey('plugins', query),
  allAdminPlugins: (query: Omit<AdminPluginListQuery, 'limit' | 'offset'>) => [
    'api', 'admin', 'plugins', 'all', query.scope_type, query.state ?? '',
    query.availability ?? '', query.search?.trim() ?? '',
  ] as const,
  adminPlugin: (pluginKey: string, scope: AdminPluginScopeQuery) =>
    ['api', 'admin', 'plugins', 'detail', pluginKey, scope.scope_type] as const,
  adminThemes: ['api', 'admin', 'themes'] as const,
  adminThemeList: (query: AdminThemeListQuery) => extensionListQueryKey('themes', query),
  adminTheme: (themeKey: string, scope: AdminThemeScopeQuery) =>
    ['api', 'admin', 'themes', 'detail', themeKey, scope.scope_type] as const,
  adminLanguages: ['api', 'admin', 'languages'] as const,
  adminLanguageList: (query: AdminLanguageListQuery) => extensionListQueryKey('languages', query),
  adminLanguage: (languageKey: string, scope: AdminLanguageScopeQuery) =>
    ['api', 'admin', 'languages', 'detail', languageKey, scope.scope_type] as const,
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
  networkSettings: ['api', 'admin', 'network', 'settings'] as const,
  platformChannels: ['api', 'admin', 'platform', 'channels'] as const,
  networkChannels: ['api', 'admin', 'network', 'channels'] as const,
  managedChannelConnection: (area: 'platform' | 'network', channelId: string, providerKey: string) =>
    ['api', 'admin', area, 'channels', channelId, 'connections', providerKey] as const,
  siteSettings: ['api', 'admin', 'site', 'settings'] as const,
  sitePermalinkSettings: ['api', 'admin', 'site', 'settings', 'permalinks'] as const,
  platformProfileFields: ['api', 'admin', 'platform', 'profile-fields'] as const,
  networkProfileFields: ['api', 'admin', 'network', 'profile-fields'] as const,
  networks: ['api', 'admin', 'networks'] as const,
  sites: ['api', 'admin', 'sites'] as const,
  networkSites: ['api', 'admin', 'network', 'sites'] as const,
  platformUsers: ['api', 'admin', 'platform', 'users'] as const,
  platformUser: (userId: string) => ['api', 'admin', 'platform', 'users', userId] as const,
  platformUserRoleOptions: (scope: PlatformUserRoleOptionsQuery) =>
    ['api', 'admin', 'platform', 'users', 'role-options', scope.scope_type, scope.network_id, scope.site_id ?? ''] as const,
  networkAdminUsers: ['api', 'admin', 'network', 'users'] as const,
  networkAdminUser: (userId: string) => ['api', 'admin', 'network', 'users', userId] as const,
  database: ['api', 'admin', 'database'] as const,
  adminTasks: ['api', 'admin', 'platform', 'tasks'] as const,
  adminQueueHealth: ['api', 'admin', 'platform', 'tasks', 'health'] as const,
  adminPlatformHealth: ['api', 'admin', 'platform', 'health'] as const,
  adminTaskList: (query: AdminTaskListQuery) => ['api', 'admin', 'platform', 'tasks', query.queue_key ?? '', query.task_type ?? '', query.status ?? '', query.limit ?? 50, query.offset ?? 0] as const,
  adminTask: (taskId: string) => ['api', 'admin', 'platform', 'tasks', taskId] as const,
  databaseTable: (table: string, limit: number, offset: number) =>
    ['api', 'admin', 'database', table, limit, offset] as const,
  platformMemberTypes: ['api', 'admin', 'platform', 'member-types'] as const,
  networkMemberTypes: ['api', 'admin', 'network', 'member-types'] as const,
  platformNetworkPlans: ['api', 'admin', 'platform', 'network-plans'] as const,
  platformNetworkSubscription: (networkId: string) =>
    ['api', 'admin', 'platform', 'networks', networkId, 'subscription'] as const,
  networkSubscription: ['api', 'admin', 'network', 'subscription'] as const,
  networkUserMembershipPlans: ['api', 'admin', 'network', 'user-membership-plans'] as const,
  pluginMarketplace: ['api', 'admin', 'platform', 'plugins', 'marketplace'] as const,
  pluginMarketplaceList: (query: PluginMarketplaceListQuery) => [
    'api', 'admin', 'platform', 'plugins', 'marketplace', query.search ?? '', query.limit ?? 20, query.offset ?? 0,
  ] as const,
  themeMarketplace: ['api', 'admin', 'platform', 'themes', 'marketplace'] as const,
  themeMarketplaceList: (query: ThemeMarketplaceListQuery) => [
    'api', 'admin', 'platform', 'themes', 'marketplace', query.search ?? '', query.limit ?? 20, query.offset ?? 0,
  ] as const,
  languageMarketplace: ['api', 'admin', 'platform', 'languages', 'marketplace'] as const,
  languageMarketplaceList: (query: LanguageMarketplaceListQuery) => [
    'api', 'admin', 'platform', 'languages', 'marketplace', query.search ?? '', query.limit ?? 20, query.offset ?? 0,
  ] as const,
};

function extensionListQueryKey(
  resource: 'plugins' | 'themes' | 'languages',
  query: AdminPluginListQuery | AdminThemeListQuery | AdminLanguageListQuery,
) {
  return [
    'api', 'admin', resource, 'list', query.scope_type, query.state ?? '',
    'availability' in query ? query.availability ?? '' : '',
    query.search?.trim() ?? '', query.limit ?? 50, query.offset ?? 0,
  ] as const;
}

export function useApiInfo(options?: Omit<UseQueryOptions<ApiInfo, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery({
    queryKey: queryKeys.info,
    queryFn: ({ signal }) => browserApi.request<ApiInfo>('/api/v1/info', { signal }),
    ...options,
  });
}

export function useActiveThemeAssets(
  options?: Omit<UseQueryOptions<ThemeAssetSnapshot, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.activeThemeAssets,
    queryFn: () => browserApi.request<ThemeAssetSnapshot>('/api/v1/theme-assets'),
    retry: false,
    ...options,
  });
}

export function usePublicSitePresentation(
  options?: Omit<UseQueryOptions<SitePresentation, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.sitePresentation,
    queryFn: () => browserApi.request<SitePresentation>('/api/v1/presentation'),
    ...options,
  });
}

export function useAuthSession(
  options?: Omit<UseQueryOptions<AuthSession, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.session,
    queryFn: ({ signal }) => browserApi.request<AuthSession>('/api/v1/auth/session', { signal }),
    retry: false,
    ...options,
  });
}

export function useAuthMethods(
  options?: Omit<UseQueryOptions<AuthMethods, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.authMethods,
    queryFn: () => browserApi.request<AuthMethods>('/api/v1/auth/methods'),
    staleTime: 30_000,
    ...options,
  });
}

export function useRequestOtp(
  options?: UseMutationOptions<Schemas['OtpResult'], ApiError, OtpRequestInput>,
) {
  return useMutation({
    mutationFn: (input) =>
      browserApi.request<Schemas['OtpResult']>('/api/v1/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify(input),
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
  options?: UseMutationOptions<
    AuthSession,
    ApiError,
    Omit<OtpVerifyInput, 'client_type'>
  >,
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

export function useVerifyPassword(
  options?: UseMutationOptions<
    AuthSession,
    ApiError,
    Omit<PasswordVerifyInput, 'client_type'>
  >,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) =>
      browserApi.request<AuthSession>('/api/v1/auth/password/verify', {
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

export function useMembers(
  query: ListMembersQuery = { limit: 30, offset: 0 },
) {
  const parameters = new URLSearchParams();
  parameters.set('limit', String(query.limit ?? 30));
  parameters.set('offset', String(query.offset ?? 0));
  if (query.search) parameters.set('search', query.search);
  return useQuery({
    queryKey: [...queryKeys.members, query.limit ?? 30, query.offset ?? 0, query.search ?? ''],
    queryFn: () =>
      browserApi.request<MemberPage>(
        `/api/v1/members?${parameters}`,
      ),
  });
}

export function useMemberProfile(memberId: string, options?: Omit<UseQueryOptions<MemberProfile, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery({
    queryKey: [...queryKeys.members, 'profile', memberId],
    queryFn: () => browserApi.request<MemberProfile>(`/api/v1/members/${encodeURIComponent(memberId)}`),
    ...options,
  });
}

export function useMyProfileFields(options?: Omit<UseQueryOptions<ProfileFieldValues, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery({
    queryKey: [...queryKeys.members, 'me', 'fields'],
    queryFn: () => browserApi.request<ProfileFieldValues>('/api/v1/members/me/fields'),
    ...options,
  });
}

export function useUpdateMyProfileFields(options?: UseMutationOptions<ProfileFieldValues, ApiError, UpdateProfileFieldValuesInput>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => browserApi.request<ProfileFieldValues>('/api/v1/members/me/fields', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    }),
    ...options,
    onSuccess: (...args) => {
      queryClient.setQueryData([...queryKeys.members, 'me', 'fields'], args[0]);
      options?.onSuccess?.(...args);
    },
  });
}

export function useMyProfileExport(options?: Omit<UseQueryOptions<ProfilePrivacyExport, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery({
    queryKey: [...queryKeys.members, 'me', 'profile-data'],
    queryFn: () => browserApi.request<ProfilePrivacyExport>('/api/v1/members/me/profile-data'),
    ...options,
  });
}

export function useEraseMyProfileData(options?: UseMutationOptions<ProfilePrivacyErasure, ApiError, EraseProfileDataInput>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => browserApi.request<ProfilePrivacyErasure>('/api/v1/members/me/profile-data', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    }),
    ...options,
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: [...queryKeys.members, 'me', 'fields'] });
      queryClient.invalidateQueries({ queryKey: [...queryKeys.members, 'me', 'profile-data'] });
      options?.onSuccess?.(...args);
    },
  });
}

export function useMyConnections(
  query: ListMyConnectionsQuery = { limit: 30, offset: 0 },
  options?: Omit<UseQueryOptions<ProfileConnectionPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const parameters = new URLSearchParams();
  parameters.set('limit', String(query.limit ?? 30));
  parameters.set('offset', String(query.offset ?? 0));
  if (query.status) parameters.set('status', query.status);
  return useQuery({
    queryKey: queryKeys.myConnectionsList(query),
    queryFn: () => browserApi.request<ProfileConnectionPage>(`/api/v1/members/me/connections?${parameters}`),
    ...options,
  });
}

export function useRequestMemberConnection(
  memberId: string,
  options?: UseMutationOptions<ProfileConnection, ApiError, ConnectionRequestInput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => browserApi.request<ProfileConnection>(`/api/v1/members/${encodeURIComponent(memberId)}/connection`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input),
    }),
    ...options,
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.myConnections });
      options?.onSuccess?.(...args);
    },
  });
}

export function useUpdateMemberConnection(
  memberId: string,
  options?: UseMutationOptions<ProfileConnection, ApiError, ConnectionUpdateInput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => browserApi.request<ProfileConnection>(`/api/v1/members/${encodeURIComponent(memberId)}/connection`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input),
    }),
    ...options,
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.myConnections });
      options?.onSuccess?.(...args);
    },
  });
}

export function useRemoveMemberConnection(
  memberId: string,
  options?: UseMutationOptions<ProfileConnection, ApiError, ConnectionRevisionInput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => browserApi.request<ProfileConnection>(`/api/v1/members/${encodeURIComponent(memberId)}/connection`, {
      method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input),
    }),
    ...options,
    onSuccess: (...args) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.myConnections });
      options?.onSuccess?.(...args);
    },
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
    staleTime: 5 * 60 * 1000,
  });
}

export function usePosts(
  query: ListPostsQuery = {},
  options?: Omit<UseQueryOptions<PublishedPostPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const parameters = new URLSearchParams();
  parameters.set('limit', String(query.limit ?? 30));
  parameters.set('offset', String(query.offset ?? 0));
  for (const name of ['locale', 'post_id', 'search', 'category', 'tag', 'author'] as const) {
    const value = query[name];
    if (value) parameters.set(name, value);
  }
  const queryString = parameters.toString();
  return useQuery({
    queryKey: [...queryKeys.posts, queryString],
    queryFn: ({ signal }) =>
      browserApi.request<PublishedPostPage>(
        `/api/v1/posts?${queryString}`,
        { signal },
      ),
    ...options,
  });
}

export function usePostComments(
  postId: string,
  query: PostCommentListQuery = {},
  options?: Omit<UseQueryOptions<CommentPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const parameters = new URLSearchParams();
  if (query.parent_comment_id) parameters.set('parent_comment_id', query.parent_comment_id);
  if (query.after_id) parameters.set('after_id', query.after_id);
  parameters.set('limit', String(query.limit ?? 20));
  return useQuery({
    queryKey: queryKeys.postComments(postId, query),
    queryFn: () => browserApi.request<CommentPage>(
      `/api/v1/posts/${encodeURIComponent(postId)}/comments?${parameters}`,
    ),
    enabled: Boolean(postId),
    ...options,
  });
}

export function useSubmitPostComment(
  options?: UseMutationOptions<Comment, ApiError, { postId: string; input: SubmitCommentInput }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ postId, input }) => browserApi.request<Comment>(
      `/api/v1/posts/${encodeURIComponent(postId)}/comments`,
      { method: 'POST', body: JSON.stringify(input) },
    ),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.invalidateQueries({ queryKey: ['api', 'posts', variables.postId, 'comments'] });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useEditOwnComment(
  options?: UseMutationOptions<Comment, ApiError, { commentId: string; input: EditCommentInput }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ commentId, input }) => browserApi.request<Comment>(
      `/api/v1/comments/${encodeURIComponent(commentId)}`,
      { method: 'PATCH', body: JSON.stringify(input) },
    ),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.invalidateQueries({ queryKey: ['api', 'posts', data.post_id, 'comments'] });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useSetCommentReaction(
  options?: UseMutationOptions<Comment, ApiError, { commentId: string; input: SetCommentReactionInput }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ commentId, input }) => browserApi.request<Comment>(
      `/api/v1/comments/${encodeURIComponent(commentId)}/reaction`,
      { method: 'PUT', body: JSON.stringify(input) },
    ),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.invalidateQueries({ queryKey: ['api', 'posts', data.post_id, 'comments'] });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useSetCommentSubscription(
  options?: UseMutationOptions<CommentSubscription, ApiError, { postId: string; input: SetCommentSubscriptionInput }>,
) {
  return useMutation({
    mutationFn: ({ postId, input }) => browserApi.request<CommentSubscription>(
      `/api/v1/posts/${encodeURIComponent(postId)}/comment-subscription`,
      { method: 'PUT', body: JSON.stringify(input) },
    ),
    ...options,
  });
}

export function useAdminComments(
  query: AdminCommentListQuery = {},
  options?: Omit<UseQueryOptions<AdminCommentPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const parameters = new URLSearchParams();
  if (query.post_id) parameters.set('post_id', query.post_id);
  if (query.status) parameters.set('status', query.status);
  if (query.search?.trim()) parameters.set('search', query.search.trim());
  parameters.set('limit', String(query.limit ?? 20));
  parameters.set('offset', String(query.offset ?? 0));
  return useQuery({
    queryKey: queryKeys.adminCommentList(query),
    queryFn: () => browserApi.request<AdminCommentPage>(`/api/v1/admin/comments?${parameters}`),
    ...options,
  });
}

export function useAdminComment(
  commentId: string,
  options?: Omit<UseQueryOptions<AdminComment, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.adminComment(commentId),
    queryFn: () => browserApi.request<AdminComment>(`/api/v1/admin/comments/${encodeURIComponent(commentId)}`),
    enabled: Boolean(commentId),
    ...options,
  });
}

export function useModerateAdminComment(
  options?: UseMutationOptions<AdminComment, ApiError, { commentId: string; input: ModerateCommentInput }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ commentId, input }) => browserApi.request<AdminComment>(
      `/api/v1/admin/comments/${encodeURIComponent(commentId)}/moderation`,
      { method: 'PUT', body: JSON.stringify(input) },
    ),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.setQueryData(queryKeys.adminComment(data.id), data);
      queryClient.invalidateQueries({ queryKey: queryKeys.adminComments });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useEditAdminComment(
  options?: UseMutationOptions<AdminComment, ApiError, { commentId: string; input: EditCommentInput }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ commentId, input }) => browserApi.request<AdminComment>(
      `/api/v1/admin/comments/${encodeURIComponent(commentId)}`,
      { method: 'PATCH', body: JSON.stringify(input) },
    ),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.setQueryData(queryKeys.adminComment(data.id), data);
      queryClient.invalidateQueries({ queryKey: queryKeys.adminComments });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useDeleteAdminComment(
  options?: UseMutationOptions<void, ApiError, { commentId: string; revision: string }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ commentId, revision }) => browserApi.request<void>(
      `/api/v1/admin/comments/${encodeURIComponent(commentId)}`,
      { method: 'DELETE', headers: { 'If-Match': `"${revision}"` } },
    ),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.removeQueries({ queryKey: queryKeys.adminComment(variables.commentId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminComments });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useActiveLanguages(
  options?: Omit<UseQueryOptions<ActiveLanguage[], ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.activeLanguages,
    queryFn: ({ signal }) => browserApi.request<ActiveLanguage[]>('/api/v1/languages', { signal }),
    staleTime: 5 * 60 * 1000,
    ...options,
  });
}

export function useLanguageCatalog(
  locale: string,
  options?: Omit<UseQueryOptions<LanguageMessageCatalog, ApiError>, 'queryKey' | 'queryFn'> & { textDomain?: string },
) {
  const { textDomain = DEFAULT_LANGUAGE_TEXT_DOMAIN, ...queryOptions } = options ?? {};
  return useQuery({
    queryKey: queryKeys.languageCatalog(locale, textDomain),
    queryFn: ({ signal }) => browserApi.request<LanguageMessageCatalog>(`/api/v1/languages/${encodeURIComponent(locale)}/catalog?text_domain=${encodeURIComponent(textDomain)}`, { signal }),
    enabled: Boolean(locale) && queryOptions.enabled !== false,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    ...queryOptions,
  });
}

export function useNotifications(
  query: ListNotificationsQuery = {},
  options?: Omit<UseQueryOptions<NotificationPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const parameters = new URLSearchParams();
  if (query.status) parameters.set('status', query.status);
  if (query.before_id) parameters.set('before_id', query.before_id);
  parameters.set('limit', String(query.limit ?? 20));
  return useQuery({
    queryKey: queryKeys.notificationList(query),
    queryFn: () => browserApi.request<NotificationPage>(`/api/v1/notifications?${parameters}`),
    retry: false,
    ...options,
  });
}

export function useUpdateNotificationState(
  options?: UseMutationOptions<
    Notification,
    ApiError,
    { notificationId: string; input: NotificationStateInput }
  >,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ notificationId, input }) => browserApi.request<Notification>(
      `/api/v1/notifications/${encodeURIComponent(notificationId)}/state`,
      { method: 'PUT', body: JSON.stringify(input) },
    ),
    ...options,
    onSuccess: (data, ...arguments_) => {
      queryClient.setQueriesData<NotificationPage>(
        { queryKey: queryKeys.notifications },
        (current) => current ? notificationPageWithState(current, data) : current,
      );
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
      options?.onSuccess?.(data, ...arguments_);
    },
    onError: (...arguments_) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
      options?.onError?.(...arguments_);
    },
  });
}

export function useMarkAllNotificationsRead(
  options?: UseMutationOptions<NotificationReadAllResult, ApiError, NotificationReadAllInput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => browserApi.request<NotificationReadAllResult>(
      '/api/v1/notifications/read-all',
      { method: 'PUT', body: JSON.stringify(input) },
    ),
    ...options,
    onSuccess: (data, input, ...arguments_) => {
      queryClient.setQueriesData<NotificationPage>(
        { queryKey: queryKeys.notifications },
        (current) => current ? notificationPageWithAllRead(current) : current,
      );
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
      options?.onSuccess?.(data, input, ...arguments_);
    },
    onError: (...arguments_) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications });
      options?.onError?.(...arguments_);
    },
  });
}

function notificationPageWithState(
  page: NotificationPage,
  notification: Notification,
): NotificationPage {
  const current = page.items.find((item) => item.id === notification.id);
  if (!current) return page;
  const unreadDelta = Number(notification.status === 'unread') - Number(current.status === 'unread');
  const unreadCount = page.unread_overflow
    ? page.unread_count
    : Math.max(0, Math.min(100, page.unread_count + unreadDelta));
  const items = notification.status === 'archived'
    ? page.items.filter((item) => item.id !== notification.id)
    : page.items.map((item) => item.id === notification.id ? notification : item);
  return {
    ...page,
    items,
    unread_count: unreadCount,
    unread_through_id: unreadCount === 0 ? null : page.unread_through_id,
  };
}

function notificationPageWithAllRead(
  page: NotificationPage,
): NotificationPage {
  return {
    ...page,
    items: page.items,
    unread_count: 0,
    unread_overflow: false,
    unread_through_id: null,
  };
}

export function useCreatePost(
  options?: UseMutationOptions<Post, ApiError, CreatePostInput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input) => {
      const created = await browserApi.request<Post>('/api/v1/admin/posts', { method: 'POST', body: JSON.stringify(input) });
      await validatePostResponse(created);
      return created;
    },
    ...options,
    onSuccess: (...arguments_) => {
      queryClient.setQueryData(queryKeys.adminPost(arguments_[0].id), arguments_[0]);
      queryClient.invalidateQueries({ queryKey: queryKeys.adminPosts });
      options?.onSuccess?.(...arguments_);
    },
  });
}

export function useAdminPosts(
  query: AdminPostListQuery,
  options?: Omit<UseQueryOptions<PostPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const normalized = { ...query, search: query.search?.trim() };
  const parameters = new URLSearchParams({ post_type: normalized.post_type });
  if (normalized.status) parameters.set('status', normalized.status);
  if (normalized.locale) parameters.set('locale', normalized.locale);
  if (normalized.search) parameters.set('search', normalized.search);
  parameters.set('limit', String(normalized.limit ?? 50));
  parameters.set('offset', String(normalized.offset ?? 0));
  return useQuery({
    queryKey: queryKeys.adminPostList(normalized),
    queryFn: ({ signal }) => browserApi.request<PostPage>(`/api/v1/admin/posts?${parameters}`, { signal }),
    ...options,
  });
}

export function useAdminPostTypes(
  options?: Omit<UseQueryOptions<PostTypeDefinitionPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.adminPostTypes,
    queryFn: () => browserApi.request<PostTypeDefinitionPage>('/api/v1/admin/post-types'),
    staleTime: 5 * 60 * 1000,
    ...options,
  });
}

export function useSitePostTypes(
  options?: Omit<UseQueryOptions<SitePostTypeConfigurationPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.sitePostTypes,
    queryFn: () => browserApi.request<SitePostTypeConfigurationPage>('/api/v1/admin/site/post-types'),
    ...options,
  });
}

export function usePutSitePostType(
  options?: UseMutationOptions<SitePostTypeConfiguration, ApiError, { postType: string; input: PutSitePostTypeInput }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ postType, input }) => browserApi.request<SitePostTypeConfiguration>(
      `/api/v1/admin/site/post-types/${encodeURIComponent(postType)}`,
      { method: 'PUT', body: JSON.stringify(input) },
    ),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sitePostTypes });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminPostTypes });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useResetSitePostType(
  options?: UseMutationOptions<void, ApiError, { postType: string; revision: string }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ postType, revision }) => browserApi.request<void>(
      `/api/v1/admin/site/post-types/${encodeURIComponent(postType)}?revision=${encodeURIComponent(revision)}`,
      { method: 'DELETE' },
    ),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.sitePostTypes });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminPostTypes });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useSitePostFields(
  postType: string,
  options?: Omit<UseQueryOptions<PostFieldSchema, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.sitePostFields(postType),
    queryFn: () => browserApi.request<PostFieldSchema>(`/api/v1/admin/site/post-types/${encodeURIComponent(postType)}/fields`),
    enabled: Boolean(postType),
    ...options,
  });
}

export function useUpdateSitePostFields(
  options?: UseMutationOptions<PostFieldSchema, ApiError, { postType: string; input: UpdatePostFieldSchemaInput }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ postType, input }) => browserApi.request<PostFieldSchema>(
      `/api/v1/admin/site/post-types/${encodeURIComponent(postType)}/fields`,
      { method: 'PUT', body: JSON.stringify(input) },
    ),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.setQueryData(queryKeys.sitePostFields(variables.postType), data);
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useAdminPostFields(
  postId: string,
  options?: Omit<UseQueryOptions<PostFieldValues, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.adminPostFields(postId),
    queryFn: async ({ signal }) => {
      const data = await browserApi.request<PostFieldValues>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/fields`, { signal });
      const validators: typeof import('./post-field-values.ts') = await import('./post-field-values.ts');
      signal.throwIfAborted(); validators.validatePostFieldValuesResponse(data);
      return data;
    },
    enabled: Boolean(postId),
    ...options,
  });
}

export function useUpdateAdminPostFields(
  options?: UseMutationOptions<PostFieldValues, ApiError, { postId: string; input: UpdatePostFieldValuesInput }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ postId, input }) => {
      const data = await browserApi.request<PostFieldValues>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/fields`, { method: 'PUT', body: JSON.stringify(input) });
      const validators: typeof import('./post-field-values.ts') = await import('./post-field-values.ts');
      validators.validatePostFieldValuesResponse(data);
      return data;
    },
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.setQueryData(queryKeys.adminPostFields(variables.postId), data);
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useAdminPost(
  postId: string,
  options?: Omit<UseQueryOptions<Post, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.adminPost(postId),
    queryFn: async ({ signal }) => {
      const post = await browserApi.request<Post>(`/api/v1/admin/posts/${encodeURIComponent(postId)}`, { signal });
      await validatePostResponse(post, postId, signal);
      return post;
    },
    enabled: Boolean(postId),
    ...options,
  });
}

export function useAdminPostRevisions(
  postId: string,
  options?: Omit<UseQueryOptions<components['schemas']['PostRevisionPage'], ApiError>, 'queryKey' | 'queryFn'>,
) {
  const limit = 20;
  const offset = 0;
  return useQuery({
    queryKey: queryKeys.adminPostRevisions(postId, limit, offset),
    queryFn: () => browserApi.request<components['schemas']['PostRevisionPage']>(
      `/api/v1/admin/posts/${encodeURIComponent(postId)}/revisions?limit=${limit}&offset=${offset}`,
    ),
    enabled: Boolean(postId),
    ...options,
  });
}

export function useAdminPostEditorOptions(
  query: PostEditorOptionsQuery,
  options?: Omit<UseQueryOptions<PostEditorOptions, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const normalized = { ...query, search: query.search?.trim() };
  const parameters = new URLSearchParams({ post_type: normalized.post_type });
  if (normalized.locale) parameters.set('locale', normalized.locale);
  if (normalized.search) parameters.set('search', normalized.search);
  if (normalized.exclude_post_id) parameters.set('exclude_post_id', normalized.exclude_post_id);
  parameters.set('limit', String(normalized.limit ?? 20));
  return useQuery({
    queryKey: queryKeys.adminPostEditorOptions(normalized),
    queryFn: () => browserApi.request<PostEditorOptions>(`/api/v1/admin/posts/editor-options?${parameters}`),
    ...options,
  });
}

export function useBlockTypes(
  options?: Omit<UseQueryOptions<BlockTypePage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.blockTypes,
    queryFn: () => browserApi.request<BlockTypePage>('/api/v1/blocks/types'),
    staleTime: 5 * 60 * 1000,
    ...options,
  });
}

export function usePublicPostBlocks(
  postId: string,
  options?: Omit<UseQueryOptions<PublicBlockTree, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.publicPostBlocks(postId),
    queryFn: ({ signal }) => browserApi.request<PublicBlockTree>(`/api/v1/posts/${encodeURIComponent(postId)}/blocks`, { signal }),
    enabled: Boolean(postId),
    ...options,
  });
}

export function useAdminPostBlocks(
  postId: string,
  options?: Omit<UseQueryOptions<BlockTree, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.adminPostBlocks(postId),
    queryFn: async ({ signal }) => {
      const result = await browserApi.request<BlockTree>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/blocks`, { signal });
      validateBlockTreeResponse(result, postId);
      return result;
    },
    enabled: Boolean(postId),
    ...options,
  });
}

export function useReplaceAdminPostBlocks(
  options?: UseMutationOptions<BlockTree, ApiError, { postId: string; input: ReplaceBlocks; signal?: AbortSignal }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ postId, input, signal }) => {
      const result = await browserApi.request<BlockTree>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/blocks`, { method: 'PUT', body: JSON.stringify(input), signal });
      validateBlockTreeResponse(result, postId);
      return result;
    },
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      if (variables.signal?.aborted) return;
      queryClient.setQueryData(queryKeys.adminPostBlocks(variables.postId), data);
      queryClient.invalidateQueries({ queryKey: queryKeys.publicPostBlocks(variables.postId) });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useAdminBlockPatterns(postId: string, query: { locale: string; limit?: number; offset?: number }, options?: Omit<UseQueryOptions<BlockPatternPage, ApiError>, 'queryKey' | 'queryFn'>) {
  const limit = query.limit ?? 20, offset = query.offset ?? 0;
  const params = new URLSearchParams({ locale: query.locale, limit: String(limit), offset: String(offset) });
  return useQuery({ queryKey: queryKeys.adminBlockPatterns(postId, query.locale, limit, offset), queryFn: ({ signal }) => browserApi.request<BlockPatternPage>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/block-patterns?${params}`, { signal }), enabled: Boolean(postId && query.locale), ...options });
}

export function useAdminBlockPattern(postId: string, patternId: string, options?: Omit<UseQueryOptions<BlockPattern, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery({ queryKey: queryKeys.adminBlockPattern(postId, patternId), queryFn: ({ signal }) => browserApi.request<BlockPattern>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/block-patterns/${encodeURIComponent(patternId)}`, { signal }), enabled: Boolean(postId && patternId), ...options });
}

export function useCreateAdminBlockPattern(options?: UseMutationOptions<BlockPattern, ApiError, { postId: string; input: CreateBlockPatternInput }>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: ({ postId, input }) => browserApi.request<BlockPattern>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/block-patterns`, { method: 'POST', body: JSON.stringify(input) }), ...options, onSuccess: (data, variables, ...rest) => { queryClient.invalidateQueries({ queryKey: ['api', 'admin', 'posts', variables.postId, 'block-patterns'] }); options?.onSuccess?.(data, variables, ...rest); } });
}

export function useUpdateAdminBlockPattern(options?: UseMutationOptions<BlockPattern, ApiError, { postId: string; patternId: string; input: UpdateBlockPatternInput }>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: ({ postId, patternId, input }) => browserApi.request<BlockPattern>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/block-patterns/${encodeURIComponent(patternId)}`, { method: 'PUT', body: JSON.stringify(input) }), ...options, onSuccess: (data, variables, ...rest) => { queryClient.setQueryData(queryKeys.adminBlockPattern(variables.postId, variables.patternId), data); queryClient.invalidateQueries({ queryKey: ['api', 'admin', 'posts', variables.postId, 'block-patterns'] }); options?.onSuccess?.(data, variables, ...rest); } });
}

export function usePublishAdminBlockPattern(options?: UseMutationOptions<BlockPattern, ApiError, { postId: string; patternId: string; input: BlockAuthoringRevisionInput }>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: ({ postId, patternId, input }) => browserApi.request<BlockPattern>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/block-patterns/${encodeURIComponent(patternId)}/publish`, { method: 'POST', body: JSON.stringify(input) }), ...options, onSuccess: (data, variables, ...rest) => { queryClient.setQueryData(queryKeys.adminBlockPattern(variables.postId, variables.patternId), data); queryClient.invalidateQueries({ queryKey: ['api', 'admin', 'posts', variables.postId, 'block-patterns'] }); options?.onSuccess?.(data, variables, ...rest); } });
}

export function useDeleteAdminBlockPattern(options?: UseMutationOptions<void, ApiError, { postId: string; patternId: string; revision: string }>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: ({ postId, patternId, revision }) => browserApi.request<void>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/block-patterns/${encodeURIComponent(patternId)}?revision=${encodeURIComponent(revision)}`, { method: 'DELETE' }), ...options, onSuccess: (data, variables, ...rest) => { queryClient.invalidateQueries({ queryKey: ['api', 'admin', 'posts', variables.postId, 'block-patterns'] }); options?.onSuccess?.(data, variables, ...rest); } });
}

export function useAdminBlockNotes(postId: string, query: { client_id?: string; limit?: number; offset?: number } = {}, options?: Omit<UseQueryOptions<BlockAuthoringNotePage, ApiError>, 'queryKey' | 'queryFn'>) {
  const limit = query.limit ?? 50, offset = query.offset ?? 0, clientId = query.client_id ?? '';
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) }); if (clientId) params.set('client_id', clientId);
  return useQuery({ queryKey: queryKeys.adminBlockNotes(postId, clientId, limit, offset), queryFn: ({ signal }) => browserApi.request<BlockAuthoringNotePage>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/block-notes?${params}`, { signal }), enabled: Boolean(postId), ...options });
}

export function useCreateAdminBlockNote(options?: UseMutationOptions<BlockAuthoringNote, ApiError, { postId: string; input: CreateBlockNoteInput }>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: ({ postId, input }) => browserApi.request<BlockAuthoringNote>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/block-notes`, { method: 'POST', body: JSON.stringify(input) }), ...options, onSuccess: (data, variables, ...rest) => { queryClient.invalidateQueries({ queryKey: ['api', 'admin', 'posts', variables.postId, 'block-notes'] }); options?.onSuccess?.(data, variables, ...rest); } });
}

export function useUpdateAdminBlockNote(options?: UseMutationOptions<BlockAuthoringNote, ApiError, { postId: string; noteId: string; input: UpdateBlockNoteInput }>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: ({ postId, noteId, input }) => browserApi.request<BlockAuthoringNote>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/block-notes/${encodeURIComponent(noteId)}`, { method: 'PUT', body: JSON.stringify(input) }), ...options, onSuccess: (data, variables, ...rest) => { queryClient.invalidateQueries({ queryKey: ['api', 'admin', 'posts', variables.postId, 'block-notes'] }); options?.onSuccess?.(data, variables, ...rest); } });
}

export function useDeleteAdminBlockNote(options?: UseMutationOptions<void, ApiError, { postId: string; noteId: string; revision: string }>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: ({ postId, noteId, revision }) => browserApi.request<void>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/block-notes/${encodeURIComponent(noteId)}?revision=${encodeURIComponent(revision)}`, { method: 'DELETE' }), ...options, onSuccess: (data, variables, ...rest) => { queryClient.invalidateQueries({ queryKey: ['api', 'admin', 'posts', variables.postId, 'block-notes'] }); options?.onSuccess?.(data, variables, ...rest); } });
}

export function usePreviewAdminPostBlocks(options?: UseMutationOptions<BlockPreview, ApiError, { postId: string; input: ReplaceBlocks; signal?: AbortSignal }>) {
  return useMutation({ mutationFn: ({ postId, input, signal }) => browserApi.request<BlockPreview>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/blocks/preview`, { method: 'POST', body: JSON.stringify(input), signal }), ...options });
}

export function useAdminPostFeaturedMedia(
  postId: string,
  options?: Omit<UseQueryOptions<FeaturedMedia | null, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.adminPostFeaturedMedia(postId),
    queryFn: () => browserApi.request<FeaturedMedia | null>(
      `/api/v1/admin/posts/${encodeURIComponent(postId)}/featured-media`,
    ),
    enabled: Boolean(postId),
    ...options,
  });
}

export function useReplaceAdminPostFeaturedMedia(
  options?: UseMutationOptions<FeaturedMedia, ApiError, { postId: string; input: ReplaceFeaturedMediaInput }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ postId, input }) => browserApi.request<FeaturedMedia>(
      `/api/v1/admin/posts/${encodeURIComponent(postId)}/featured-media`,
      { method: 'PUT', body: JSON.stringify(input) },
    ),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.setQueryData(queryKeys.adminPostFeaturedMedia(variables.postId), data);
      queryClient.invalidateQueries({ queryKey: queryKeys.posts });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useDeleteAdminPostFeaturedMedia(
  options?: UseMutationOptions<void, ApiError, { postId: string; revision: string }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ postId, revision }) => browserApi.request<void>(
      `/api/v1/admin/posts/${encodeURIComponent(postId)}/featured-media`,
      { method: 'DELETE', headers: { 'If-Match': `"${revision}"` } },
    ),
    ...options,
    onSuccess: (_data, variables, ...arguments_) => {
      queryClient.setQueryData(queryKeys.adminPostFeaturedMedia(variables.postId), null);
      queryClient.invalidateQueries({ queryKey: queryKeys.posts });
      options?.onSuccess?.(_data, variables, ...arguments_);
    },
  });
}

export function useUpdateAdminPost(
  options?: UseMutationOptions<Post, ApiError, { postId: string; input: UpdatePostInput; signal?: AbortSignal }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ postId, input, signal }) => {
      const original = queryClient.getQueryData<Post>(queryKeys.adminPost(postId));
      const site = queryClient.getQueryData<ApiInfo>(queryKeys.info);
      const saved = await browserApi.request<Post>(`/api/v1/admin/posts/${encodeURIComponent(postId)}`, { method: 'PUT', body: JSON.stringify(input), signal });
      // Inherited edits may create a Site-local override with a different ID.
      const overridden = original?.inherited === true && site !== undefined
        && saved?.network_id === site.network_id && saved?.site_id === site.site_id
        && saved?.origin_post_id === (original.origin_post_id ?? postId) && saved?.inherited !== true;
      await validatePostResponse(saved, overridden ? undefined : postId, signal);
      return saved;
    },
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.setQueryData(queryKeys.adminPost(data.id), data);
      queryClient.invalidateQueries({ queryKey: queryKeys.adminPosts });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminPostRevisions(data.id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.posts });
      if (variables.input.blocks) {
        queryClient.invalidateQueries({ queryKey: queryKeys.adminPostBlocks(data.id) });
        queryClient.invalidateQueries({ queryKey: queryKeys.publicPostBlocks(data.id) });
      }
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useAdminPostAutosave(postId: string, options?: Omit<UseQueryOptions<components['schemas']['PostAutosave'] | null, ApiError>, 'queryKey' | 'queryFn'>) {
  return useQuery({ queryKey: queryKeys.adminPostAutosave(postId), queryFn: () => browserApi.request<components['schemas']['PostAutosave'] | null>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/autosave`), enabled: Boolean(postId), ...options });
}

export function useReplaceAdminPostAutosave(options?: UseMutationOptions<components['schemas']['PostAutosave'], ApiError, { postId: string; input: components['schemas']['ReplacePostAutosave']; signal?: AbortSignal }>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: ({ postId, input, signal }) => browserApi.request<components['schemas']['PostAutosave']>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/autosave`, { method: 'PUT', body: JSON.stringify(input), signal }), ...options, onSuccess: (data, variables, ...args) => { queryClient.setQueryData(queryKeys.adminPostAutosave(variables.postId), data); options?.onSuccess?.(data, variables, ...args); } });
}

export function useDeleteAdminPostAutosave(options?: UseMutationOptions<void, ApiError, { postId: string }>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: ({ postId }) => browserApi.request<void>(`/api/v1/admin/posts/${encodeURIComponent(postId)}/autosave`, { method: 'DELETE' }), ...options, onSuccess: (_data, variables, ...args) => { queryClient.setQueryData(queryKeys.adminPostAutosave(variables.postId), null); options?.onSuccess?.(_data, variables, ...args); } });
}

export function useDeleteAdminPost(
  options?: UseMutationOptions<void, ApiError, { postId: string; revision: string }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ postId, revision }) => browserApi.request<void>(
      `/api/v1/admin/posts/${encodeURIComponent(postId)}?revision=${encodeURIComponent(revision)}`,
      { method: 'DELETE' },
    ),
    ...options,
    onSuccess: (_data, variables, ...arguments_) => {
      queryClient.removeQueries({ queryKey: queryKeys.adminPost(variables.postId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminPosts });
      queryClient.invalidateQueries({ queryKey: queryKeys.posts });
      options?.onSuccess?.(_data, variables, ...arguments_);
    },
  });
}

export function useAdminTerms(
  query: AdminTermListQuery,
  options?: Omit<UseQueryOptions<AdminTermPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const normalized = { ...query, search: query.search?.trim() };
  const parameters = new URLSearchParams({ taxonomy: normalized.taxonomy, locale: normalized.locale });
  if (normalized.status) parameters.set('status', normalized.status);
  if (normalized.search) parameters.set('search', normalized.search);
  parameters.set('limit', String(normalized.limit ?? 50));
  parameters.set('offset', String(normalized.offset ?? 0));
  return useQuery({
    queryKey: queryKeys.adminTermList(normalized),
    queryFn: ({ signal }) => browserApi.request<AdminTermPage>(`/api/v1/admin/terms?${parameters}`, { signal }),
    ...options,
  });
}

export function useAdminTerm(
  termId: string,
  options?: Omit<UseQueryOptions<AdminTerm, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.adminTerm(termId),
    queryFn: ({ signal }) => browserApi.request<AdminTerm>(`/api/v1/admin/terms/${encodeURIComponent(termId)}`, { signal }),
    enabled: Boolean(termId),
    ...options,
  });
}

export function useCreateAdminTerm(
  options?: UseMutationOptions<AdminTerm, ApiError, CreateAdminTermInput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => browserApi.request<AdminTerm>('/api/v1/admin/terms', { method: 'POST', body: JSON.stringify(input) }),
    ...options,
    onSuccess: (data, ...arguments_) => {
      queryClient.setQueryData(queryKeys.adminTerm(data.id), data);
      queryClient.invalidateQueries({ queryKey: queryKeys.adminTerms });
      options?.onSuccess?.(data, ...arguments_);
    },
  });
}

export function useUpdateAdminTerm(
  options?: UseMutationOptions<AdminTerm, ApiError, { termId: string; input: UpdateAdminTermInput }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ termId, input }) => browserApi.request<AdminTerm>(
      `/api/v1/admin/terms/${encodeURIComponent(termId)}`,
      { method: 'PUT', body: JSON.stringify(input) },
    ),
    ...options,
    onSuccess: (data, ...arguments_) => {
      queryClient.setQueryData(queryKeys.adminTerm(data.id), data);
      queryClient.invalidateQueries({ queryKey: queryKeys.adminTerms });
      options?.onSuccess?.(data, ...arguments_);
    },
  });
}

export function useDeleteAdminTerm(
  options?: UseMutationOptions<void, ApiError, { termId: string; revision: string }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ termId, revision }) => browserApi.request<void>(
      `/api/v1/admin/terms/${encodeURIComponent(termId)}?revision=${encodeURIComponent(revision)}`,
      { method: 'DELETE' },
    ),
    ...options,
    onSuccess: (_data, variables, ...arguments_) => {
      queryClient.removeQueries({ queryKey: queryKeys.adminTerm(variables.termId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminTerms });
      options?.onSuccess?.(_data, variables, ...arguments_);
    },
  });
}

export function usePostTermAssignment(
  postId: string,
  taxonomy: Taxonomy,
  options?: Omit<UseQueryOptions<PostTermAssignment, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.postTermAssignment(postId, taxonomy),
    queryFn: () => browserApi.request<PostTermAssignment>(
      `/api/v1/admin/posts/${encodeURIComponent(postId)}/terms?taxonomy=${encodeURIComponent(taxonomy)}`,
    ),
    enabled: Boolean(postId),
    ...options,
  });
}

export function useReplacePostTermAssignment(
  options?: UseMutationOptions<PostTermAssignment, ApiError, { postId: string; input: ReplacePostTermAssignmentInput }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ postId, input }) => browserApi.request<PostTermAssignment>(
      `/api/v1/admin/posts/${encodeURIComponent(postId)}/terms`,
      { method: 'PUT', body: JSON.stringify(input) },
    ),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.setQueryData(queryKeys.postTermAssignment(variables.postId, data.taxonomy), data);
      queryClient.invalidateQueries({ queryKey: queryKeys.adminPost(variables.postId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminPosts });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}


export function useAdminEnvironment() {
  return useQuery({
    queryKey: queryKeys.adminEnvironment,
    queryFn: ({ signal }) => browserApi.request<AdminEnvironment>('/api/v1/admin/environment', { signal }),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
}

export function useAdminPlugins(
  query: AdminPluginListQuery,
  options?: Omit<UseQueryOptions<AdminPluginPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const normalizedQuery = { ...query, search: query.search?.trim() };
  return useQuery({
    queryKey: queryKeys.adminPluginList(normalizedQuery),
    queryFn: () => browserApi.request<AdminPluginPage>(`/api/v1/admin/plugins?${adminLifecycleQuery(normalizedQuery)}`),
    ...options,
  });
}

const MAX_ALL_ADMIN_PLUGINS = 1_000;

/** Loads the complete enabled-plugin set used to build admin navigation. */
export function useAllAdminPlugins(
  query: Omit<AdminPluginListQuery, 'limit' | 'offset'>,
  options?: Omit<UseQueryOptions<AdminPluginPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const normalizedQuery = { ...query, search: query.search?.trim() };
  return useQuery({
    queryKey: queryKeys.allAdminPlugins(normalizedQuery),
    queryFn: async () => {
      const limit = 100;
      const firstPage = await browserApi.request<AdminPluginPage>(
        `/api/v1/admin/plugins?${adminLifecycleQuery({ ...normalizedQuery, limit, offset: 0 })}`,
      );
      if (firstPage.page.total > MAX_ALL_ADMIN_PLUGINS) {
        throw new ApiError(0, 'result_too_large', 'The enabled Plugin list is too large to load safely.');
      }
      const itemsByKey = new Map(firstPage.items.map((item) => [item.plugin_key, item]));
      let fetched = firstPage.items.length;
      while (fetched < firstPage.page.total) {
        const page = await browserApi.request<AdminPluginPage>(
          `/api/v1/admin/plugins?${adminLifecycleQuery({ ...normalizedQuery, limit, offset: fetched })}`,
        );
        if (page.items.length === 0) break;
        fetched += page.items.length;
        for (const item of page.items) itemsByKey.set(item.plugin_key, item);
      }
      if (itemsByKey.size !== firstPage.page.total) {
        throw new ApiError(0, 'inconsistent_page', 'The enabled Plugin list changed while it was loading. Try again.');
      }
      const items = [...itemsByKey.values()];
      return { items, page: { limit: items.length, offset: 0, total: items.length } } satisfies AdminPluginPage;
    },
    ...options,
  });
}

export function useAdminPlugin(
  pluginKey: string,
  scope: AdminPluginScopeQuery,
  options?: Omit<UseQueryOptions<AdminPlugin, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.adminPlugin(pluginKey, scope),
    queryFn: () => browserApi.request<AdminPlugin>(
      `/api/v1/admin/plugins/${encodeURIComponent(pluginKey)}?${adminScopeQuery(scope)}`,
    ),
    enabled: pluginKey !== '',
    ...options,
  });
}

export function useUpdateAdminPluginState(
  options?: UseMutationOptions<AdminPlugin, ApiError, { pluginKey: string; input: UpdateAdminPluginStateInput }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ pluginKey, input }) => browserApi.request<AdminPlugin>(
      `/api/v1/admin/plugins/${encodeURIComponent(pluginKey)}/state`,
      { method: 'PUT', body: JSON.stringify(input) },
    ),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.setQueryData(queryKeys.adminPlugin(variables.pluginKey, scopeToQuery(data.selected_scope)), data);
      // Plugin capabilities and filters affect public and Admin reads alike.
      queryClient.invalidateQueries({ queryKey: ['api'] });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useAdminThemes(
  query: AdminThemeListQuery,
  options?: Omit<UseQueryOptions<AdminThemePage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const normalizedQuery = { ...query, search: query.search?.trim() };
  return useQuery({
    queryKey: queryKeys.adminThemeList(normalizedQuery),
    queryFn: () => browserApi.request<AdminThemePage>(`/api/v1/admin/themes?${adminLifecycleQuery(normalizedQuery)}`),
    ...options,
  });
}

export function useAdminTheme(
  themeKey: string,
  scope: AdminThemeScopeQuery,
  options?: Omit<UseQueryOptions<AdminTheme, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.adminTheme(themeKey, scope),
    queryFn: () => browserApi.request<AdminTheme>(
      `/api/v1/admin/themes/${encodeURIComponent(themeKey)}?${adminScopeQuery(scope)}`,
    ),
    enabled: themeKey !== '',
    ...options,
  });
}

export function useUpdateAdminThemeState(
  options?: UseMutationOptions<AdminTheme, ApiError, { themeKey: string; input: UpdateAdminThemeStateInput }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ themeKey, input }) => browserApi.request<AdminTheme>(
      `/api/v1/admin/themes/${encodeURIComponent(themeKey)}/state`,
      { method: 'PUT', body: JSON.stringify(input) },
    ),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.setQueryData(queryKeys.adminTheme(variables.themeKey, scopeToQuery(data.selected_scope)), data);
      queryClient.invalidateQueries({ queryKey: queryKeys.adminThemes });
      queryClient.invalidateQueries({ queryKey: queryKeys.info });
      queryClient.invalidateQueries({ queryKey: queryKeys.activeThemeAssets });
      queryClient.invalidateQueries({ queryKey: queryKeys.sitePresentation });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useAdminLanguages(
  query: AdminLanguageListQuery,
  options?: Omit<UseQueryOptions<AdminLanguagePage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const normalizedQuery = { ...query, search: query.search?.trim() };
  return useQuery({
    queryKey: queryKeys.adminLanguageList(normalizedQuery),
    queryFn: () => browserApi.request<AdminLanguagePage>(`/api/v1/admin/languages?${adminLifecycleQuery(normalizedQuery)}`),
    ...options,
  });
}

export function useAdminLanguage(
  languageKey: string,
  scope: AdminLanguageScopeQuery,
  options?: Omit<UseQueryOptions<AdminLanguage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.adminLanguage(languageKey, scope),
    queryFn: () => browserApi.request<AdminLanguage>(
      `/api/v1/admin/languages/${encodeURIComponent(languageKey)}?${adminScopeQuery(scope)}`,
    ),
    enabled: languageKey !== '',
    ...options,
  });
}

export function useUpdateAdminLanguageState(
  options?: UseMutationOptions<AdminLanguage, ApiError, { languageKey: string; input: UpdateAdminLanguageStateInput }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ languageKey, input }) => browserApi.request<AdminLanguage>(
      `/api/v1/admin/languages/${encodeURIComponent(languageKey)}/state`,
      { method: 'PUT', body: JSON.stringify(input) },
    ),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.setQueryData(queryKeys.adminLanguage(variables.languageKey, scopeToQuery(data.selected_scope)), data);
      queryClient.invalidateQueries({ queryKey: queryKeys.adminLanguages });
      // This shared prefix covers the active-language list and every
      // locale-specific catalog, including catalogs configured as infinitely
      // fresh between lifecycle changes.
      queryClient.invalidateQueries({ queryKey: queryKeys.activeLanguages });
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

export function useCreateAdminRole(
  options?: UseMutationOptions<AdminRole, ApiError, CreateAdminRoleInput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => browserApi.request<AdminRole>('/api/v1/admin/roles', { method: 'POST', body: JSON.stringify(input) }),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.adminRoles });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useDeleteAdminRole(
  options?: UseMutationOptions<void, ApiError, { roleKey: RoleKey; scope: AdminRoleScopeQuery }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ roleKey, scope }) => browserApi.request<void>(`/api/v1/admin/roles/${encodeURIComponent(roleKey)}?${adminRoleScopeQuery(scope)}`, { method: 'DELETE' }),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.removeQueries({ queryKey: queryKeys.adminRole(variables.roleKey, variables.scope) });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminRoles });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useBulkDeleteAdminRoles(
  options?: UseMutationOptions<BulkDeleteAdminRolesResult, ApiError, BulkDeleteAdminRolesInput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => browserApi.request<BulkDeleteAdminRolesResult>('/api/v1/admin/roles/bulk-delete', { method: 'POST', body: JSON.stringify(input) }),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.adminRoles });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

export function useBulkAssignAdminRole(
  options?: UseMutationOptions<BulkAssignAdminRoleResult, ApiError, BulkAssignAdminRoleInput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => browserApi.request<BulkAssignAdminRoleResult>('/api/v1/admin/roles/assignments', { method: 'PUT', body: JSON.stringify(input) }),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.adminRoles });
      queryClient.invalidateQueries({ queryKey: queryKeys.networkAdminUsers });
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

function adminLifecycleQuery(
  query: AdminPluginListQuery | AdminThemeListQuery | AdminLanguageListQuery,
): URLSearchParams {
  const parameters = adminScopeQuery(query);
  if (query.state) parameters.set('state', query.state);
  if ('availability' in query && query.availability) parameters.set('availability', query.availability);
  if (query.search) parameters.set('search', query.search);
  if (query.limit !== undefined) parameters.set('limit', String(query.limit));
  if (query.offset !== undefined) parameters.set('offset', String(query.offset));
  return parameters;
}

function adminScopeQuery(scope: { scope_type: AdminScope['scope_type'] }): URLSearchParams {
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

function scopeToQuery(scope: AdminScope): { scope_type: AdminScope['scope_type'] } {
  return { scope_type: scope.scope_type };
}

export function usePlatformDashboard() {
  return useQuery({
    queryKey: queryKeys.dashboard,
    queryFn: () => browserApi.request<PlatformDashboard>('/api/v1/admin/platform/dashboard'),
  });
}

export function usePlatformProfileFields(
  options?: Omit<UseQueryOptions<ProfileFieldSchema, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.platformProfileFields,
    queryFn: () => browserApi.request<ProfileFieldSchema>('/api/v1/admin/platform/profile-fields'),
    ...options,
  });
}

export function useUpdatePlatformProfileFields(
  options?: UseMutationOptions<ProfileFieldSchema, ApiError, UpdateProfileFieldSchemaInput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => browserApi.request<ProfileFieldSchema>('/api/v1/admin/platform/profile-fields', {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
    ...options,
    onSuccess: (data, ...arguments_) => {
      queryClient.setQueryData(queryKeys.platformProfileFields, data);
      queryClient.invalidateQueries({ queryKey: queryKeys.networkProfileFields });
      options?.onSuccess?.(data, ...arguments_);
    },
  });
}

export function useNetworkProfileFields(
  options?: Omit<UseQueryOptions<NetworkProfileFieldSchema, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.networkProfileFields,
    queryFn: () => browserApi.request<NetworkProfileFieldSchema>('/api/v1/admin/network/profile-fields'),
    ...options,
  });
}

export function useUpdateNetworkProfileFields(
  options?: UseMutationOptions<NetworkProfileFieldSchema, ApiError, UpdateNetworkProfileFieldSchemaInput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => browserApi.request<NetworkProfileFieldSchema>('/api/v1/admin/network/profile-fields', {
      method: 'PUT',
      body: JSON.stringify(input),
    }),
    ...options,
    onSuccess: (data, ...arguments_) => {
      queryClient.setQueryData(queryKeys.networkProfileFields, data);
      options?.onSuccess?.(data, ...arguments_);
    },
  });
}

export function useSiteSettings(
  options?: Omit<UseQueryOptions<SiteSettings, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.siteSettings,
    queryFn: ({ signal }) => browserApi.request<SiteSettings>('/api/v1/admin/site/settings', { signal }),
    ...options,
  });
}

export function useSitePermalinkSettings(
  options?: Omit<UseQueryOptions<SitePermalinkSettings, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.sitePermalinkSettings,
    queryFn: () => browserApi.request<SitePermalinkSettings>('/api/v1/admin/site/settings/permalinks'),
    ...options,
  });
}

export function useUpdateSitePermalinkSettings(
  options?: UseMutationOptions<SitePermalinkSettings, ApiError, UpdateSitePermalinkSettingsInput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => browserApi.request<SitePermalinkSettings>('/api/v1/admin/site/settings/permalinks', {
      method: 'PUT', body: JSON.stringify(input),
    }),
    ...options,
    onSuccess: (data, ...arguments_) => {
      queryClient.setQueryData(queryKeys.sitePermalinkSettings, data);
      queryClient.invalidateQueries({ queryKey: queryKeys.sitePresentation });
      queryClient.invalidateQueries({ queryKey: queryKeys.posts });
      options?.onSuccess?.(data, ...arguments_);
    },
  });
}

export function useNetworkSettings(
  options?: Omit<UseQueryOptions<NetworkSettings, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.networkSettings,
    queryFn: () => browserApi.request<NetworkSettings>('/api/v1/admin/network/settings'),
    ...options,
  });
}

export function useUpdateNetworkSettings(
  options?: UseMutationOptions<NetworkSettings, ApiError, UpdateNetworkSettingsInput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) =>
      browserApi.request<NetworkSettings>('/api/v1/admin/network/settings', {
        method: 'PUT',
        body: JSON.stringify(input),
      }),
    ...options,
    onSuccess: (data, ...arguments_) => {
      queryClient.setQueryData(queryKeys.networkSettings, data);
      queryClient.invalidateQueries({ queryKey: queryKeys.adminEnvironment });
      queryClient.invalidateQueries({ queryKey: queryKeys.accessibleNetworks });
      options?.onSuccess?.(data, ...arguments_);
    },
  });
}

export function usePlatformChannels(
  options?: Omit<UseQueryOptions<ChannelConfiguration[], ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.platformChannels,
    queryFn: () => browserApi.request<ChannelConfiguration[]>('/api/v1/admin/platform/channels'),
    ...options,
  });
}

export function useNetworkChannels(
  options?: Omit<UseQueryOptions<ChannelConfiguration[], ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.networkChannels,
    queryFn: () => browserApi.request<ChannelConfiguration[]>('/api/v1/admin/network/channels'),
    ...options,
  });
}

type UpdateChannelVariables = {
  channelType: NotificationTransport;
  input: ReplaceChannelConfigurationInput;
};

export function useUpdatePlatformChannel(
  options?: UseMutationOptions<ChannelConfiguration, ApiError, UpdateChannelVariables>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ channelType, input }) => browserApi.request<ChannelConfiguration>(
      `/api/v1/admin/platform/channels/${encodeURIComponent(channelType)}`,
      { method: 'PUT', body: JSON.stringify(input) },
    ),
    ...options,
    onSuccess: (data, ...arguments_) => {
      queryClient.setQueryData<ChannelConfiguration[]>(queryKeys.platformChannels, (current) => (
        replaceChannelInList(current, data)
      ));
      queryClient.invalidateQueries({ queryKey: queryKeys.networkChannels });
      queryClient.invalidateQueries({ queryKey: queryKeys.authMethods });
      options?.onSuccess?.(data, ...arguments_);
    },
  });
}

export function useUpdateNetworkChannel(
  options?: UseMutationOptions<ChannelConfiguration, ApiError, UpdateChannelVariables>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ channelType, input }) => browserApi.request<ChannelConfiguration>(
      `/api/v1/admin/network/channels/${encodeURIComponent(channelType)}`,
      { method: 'PUT', body: JSON.stringify(input) },
    ),
    ...options,
    onSuccess: (data, ...arguments_) => {
      queryClient.setQueryData<ChannelConfiguration[]>(queryKeys.networkChannels, (current) => (
        replaceChannelInList(current, data)
      ));
      queryClient.invalidateQueries({ queryKey: queryKeys.authMethods });
      options?.onSuccess?.(data, ...arguments_);
    },
  });
}

export function useDeleteNetworkChannel(
  options?: UseMutationOptions<ChannelConfiguration, ApiError, {
    channelType: NotificationTransport;
    revision: string;
  }>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ channelType, revision }) => browserApi.request<ChannelConfiguration>(
      `/api/v1/admin/network/channels/${encodeURIComponent(channelType)}?revision=${encodeURIComponent(revision)}`,
      { method: 'DELETE' },
    ),
    ...options,
    onSuccess: (data, ...arguments_) => {
      queryClient.setQueryData<ChannelConfiguration[]>(queryKeys.networkChannels, (current) => (
        replaceChannelInList(current, data)
      ));
      queryClient.invalidateQueries({ queryKey: queryKeys.authMethods });
      options?.onSuccess?.(data, ...arguments_);
    },
  });
}

type ManagedChannelConnectionIdentity = {
  channelId: string;
  providerKey: string;
};

function managedChannelConnectionPath(
  area: 'platform' | 'network',
  identity: ManagedChannelConnectionIdentity,
): string {
  return `/api/v1/admin/${area}/channels/${encodeURIComponent(identity.channelId)}/connections/${encodeURIComponent(identity.providerKey)}`;
}

export function useManagedChannelConnection(
  area: 'platform' | 'network',
  identity: ManagedChannelConnectionIdentity,
  options?: Omit<UseQueryOptions<ManagedChannelConnectionState, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.managedChannelConnection(area, identity.channelId, identity.providerKey),
    queryFn: () => browserApi.request<ManagedChannelConnectionState>(
      managedChannelConnectionPath(area, identity),
    ),
    retry: false,
    ...options,
  });
}

type StartManagedChannelConnectionVariables = ManagedChannelConnectionIdentity & {
  input: StartManagedChannelConnectionInput;
};

export function useStartManagedChannelConnection(
  area: 'platform' | 'network',
  options?: UseMutationOptions<ManagedChannelConnectionStartResult, ApiError, StartManagedChannelConnectionVariables>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ channelId, providerKey, input }) => browserApi.request<ManagedChannelConnectionStartResult>(
      managedChannelConnectionPath(area, { channelId, providerKey }),
      { method: 'POST', body: JSON.stringify(input) },
    ),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      if (data.status === 'connected') queryClient.setQueryData(
        queryKeys.managedChannelConnection(area, data.channel_id, variables.providerKey), data,
      );
      queryClient.invalidateQueries({
        queryKey: queryKeys.managedChannelConnection(area, variables.channelId, variables.providerKey),
      });
      if (data.channel_id !== variables.channelId) queryClient.invalidateQueries({
        queryKey: queryKeys.managedChannelConnection(area, data.channel_id, variables.providerKey),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.platformChannels });
      queryClient.invalidateQueries({ queryKey: queryKeys.networkChannels });
      queryClient.invalidateQueries({ queryKey: queryKeys.authMethods });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

type DisconnectManagedChannelConnectionVariables = ManagedChannelConnectionIdentity & {
  revision: string;
};

export function useRecoverManagedChannelConnection(
  area: 'platform' | 'network',
  options?: UseMutationOptions<ManagedChannelConnectionStartResult, ApiError, ManagedChannelConnectionIdentity>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (identity) => browserApi.request<ManagedChannelConnectionStartResult>(
      `${managedChannelConnectionPath(area, identity)}/recover`, { method: 'POST', body: '{}' },
    ),
    retry: false,
    ...options,
    onSuccess: (data, identity, ...arguments_) => {
      const state: ManagedChannelConnectionState = {
        channel_id: data.channel_id, status: data.status, source: data.source,
        inherited: data.inherited, available: data.available, revision: data.revision,
        ...(data.status === 'awaiting_artifact' ? {
          artifact_kind: data.artifact_kind, expires_at: data.expires_at, poll_after_ms: data.poll_after_ms,
        } : {}),
      };
      queryClient.setQueryData(queryKeys.managedChannelConnection(area, data.channel_id, identity.providerKey), state);
      queryClient.invalidateQueries({ queryKey: queryKeys.managedChannelConnection(area, data.channel_id, identity.providerKey) });
      queryClient.invalidateQueries({ queryKey: area === 'platform' ? queryKeys.platformChannels : queryKeys.networkChannels });
      options?.onSuccess?.(data, identity, ...arguments_);
    },
  });
}

export function useDisconnectManagedChannelConnection(
  area: 'platform' | 'network',
  options?: UseMutationOptions<ManagedChannelDisconnectResult, ApiError, DisconnectManagedChannelConnectionVariables>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ channelId, providerKey, revision }) => browserApi.request<ManagedChannelDisconnectResult>(
      `${managedChannelConnectionPath(area, { channelId, providerKey })}?revision=${encodeURIComponent(revision)}`,
      { method: 'DELETE' },
    ),
    ...options,
    onSuccess: (data, variables, ...arguments_) => {
      queryClient.setQueryData(
        queryKeys.managedChannelConnection(area, variables.channelId, variables.providerKey),
        data,
      );
      queryClient.invalidateQueries({ queryKey: queryKeys.platformChannels });
      queryClient.invalidateQueries({ queryKey: queryKeys.networkChannels });
      queryClient.invalidateQueries({ queryKey: queryKeys.authMethods });
      options?.onSuccess?.(data, variables, ...arguments_);
    },
  });
}

function replaceChannelInList(
  current: ChannelConfiguration[] | undefined,
  saved: ChannelConfiguration,
): ChannelConfiguration[] | undefined {
  return current?.map((channel) => (
    channel.channel_type === saved.channel_type ? saved : channel
  ));
}

export function useUpdateSiteSettings(
  options?: UseMutationOptions<SiteSettings, ApiError, UpdateSiteSettingsInput>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) =>
      browserApi.request<SiteSettings>('/api/v1/admin/site/settings', {
        method: 'PUT',
        body: JSON.stringify(input),
      }),
    ...options,
    onSuccess: (data, ...arguments_) => {
      queryClient.setQueryData(queryKeys.siteSettings, data);
      queryClient.setQueryData(queryKeys.sitePresentation, data.presentation);
      queryClient.invalidateQueries({ queryKey: queryKeys.adminEnvironment });
      queryClient.invalidateQueries({ queryKey: queryKeys.accessibleNetworks });
      options?.onSuccess?.(data, ...arguments_);
    },
  });
}

export function usePlatformNetworks(
  page: { limit: number; offset: number; search?: string; eligibleParentFor?: string } = { limit: 100, offset: 0 },
  options?: Omit<UseQueryOptions<PlatformNetworkPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const search = page.search?.trim() ?? '';
  const eligibleParentFor = page.eligibleParentFor?.trim() ?? '';
  return useQuery({
    queryKey: [...queryKeys.networks, page.limit, page.offset, search, eligibleParentFor],
    queryFn: () =>
      browserApi.request<PlatformNetworkPage>(
        `/api/v1/admin/platform/networks?limit=${page.limit}&offset=${page.offset}&search=${encodeURIComponent(search)}${eligibleParentFor ? `&eligible_parent_for=${encodeURIComponent(eligibleParentFor)}` : ''}`,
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

// This current-Network contract is reusable by Network administration
// workspaces, including per-user Site access views. Network identity always
// comes from the resolved request URL and is intentionally not an argument.
export function useNetworkSites(
  page: NetworkSiteListQuery = { limit: 100, offset: 0 },
  options?: Omit<UseQueryOptions<PlatformSitePage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const search = page.search?.trim() ?? '';
  const query = new URLSearchParams({
    limit: String(page.limit ?? 100),
    offset: String(page.offset ?? 0),
    search,
  });
  return useQuery({
    queryKey: [
      ...queryKeys.networkSites,
      page.limit ?? 100,
      page.offset ?? 0,
      search,
    ],
    queryFn: () =>
      browserApi.request<PlatformSitePage>(`/api/v1/admin/network/sites?${query}`),
    staleTime: 5 * 60 * 1000,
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

export function usePlatformUserRoleOptions(
  scope: PlatformUserRoleOptionsQuery,
  options?: Omit<UseQueryOptions<AdminRolePage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const query = new URLSearchParams({ scope_type: scope.scope_type, network_id: scope.network_id });
  if (scope.site_id) query.set('site_id', scope.site_id);
  return useQuery({
    queryKey: queryKeys.platformUserRoleOptions(scope),
    queryFn: () => browserApi.request<AdminRolePage>(`/api/v1/admin/platform/users/role-options?${query}`),
    enabled: scope.network_id !== '' && (scope.scope_type === 'network' || Boolean(scope.site_id)),
    ...options,
  });
}

export function useNetworkAdminUsers(
	page: NetworkAdminUserListQuery = { limit: 100, offset: 0, scope_type: 'network' },
  options?: Omit<UseQueryOptions<NetworkAdminUserPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const search = page.search?.trim() ?? '';
  const query = new URLSearchParams({
    limit: String(page.limit),
    offset: String(page.offset),
    search,
  });
	if (page.scope_type !== 'site') query.set('scope_type', page.scope_type ?? 'network');
	const path = page.scope_type === 'site' ? '/api/v1/admin/site/users' : '/api/v1/admin/network/users';
  return useQuery({
		queryKey: [...queryKeys.networkAdminUsers, page.scope_type ?? 'network', page.limit, page.offset, search],
    queryFn: () =>
      browserApi.request<NetworkAdminUserPage>(`${path}?${query}`),
    ...options,
  });
}

export function useNetworkAdminUser(
  userId: string,
	scope: NetworkAdminUserScopeQuery = { scope_type: 'network' },
  options?: Omit<UseQueryOptions<NetworkAdminUser, ApiError>, 'queryKey' | 'queryFn'>,
) {
	const path = scope.scope_type === 'site' ? '/api/v1/admin/site/users' : '/api/v1/admin/network/users';
  return useQuery({
		queryKey: [...queryKeys.networkAdminUser(userId), scope.scope_type ?? 'network'],
		queryFn: () => browserApi.request<NetworkAdminUser>(scope.scope_type === 'site'
			? `${path}/${encodeURIComponent(userId)}`
			: `${path}/${encodeURIComponent(userId)}?scope_type=${encodeURIComponent(scope.scope_type ?? 'network')}`),
    enabled: userId !== '',
    ...options,
  });
}

function invalidatePlatformUsers(queryClient: ReturnType<typeof useQueryClient>) {
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.platformUsers });
}

function invalidateNetworkUsers(queryClient: ReturnType<typeof useQueryClient>) {
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.networkAdminUsers });
}

export function useUpdatePlatformUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, input }: { userId: string; input: UpdatePlatformUserInput }) =>
      browserApi.request<PlatformUser>(`/api/v1/admin/platform/users/${encodeURIComponent(userId)}`, {
        method: 'PATCH', body: JSON.stringify(input),
      }),
    onSuccess: invalidatePlatformUsers(queryClient),
  });
}

export function useUpdatePlatformUserMembership() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, networkId, input }: { userId: string; networkId: string; input: UpdateUserMembershipInput }) =>
      browserApi.request<Schemas['Resource']>(`/api/v1/admin/platform/users/${encodeURIComponent(userId)}/memberships/${encodeURIComponent(networkId)}`, {
        method: 'PATCH', body: JSON.stringify(input),
      }),
    onSuccess: invalidatePlatformUsers(queryClient),
  });
}

export function useRegeneratePlatformUserMemberSlug() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, networkId, input }: { userId: string; networkId: string; input: RegenerateMemberSlugInput }) =>
      browserApi.request<MemberSlugResult>(`/api/v1/admin/platform/users/${encodeURIComponent(userId)}/memberships/${encodeURIComponent(networkId)}/member-slug`, {
        method: 'POST', body: JSON.stringify(input),
      }),
    onSuccess: invalidatePlatformUsers(queryClient),
  });
}

export function useAssignPlatformUserNetworkRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, networkId, input }: { userId: string; networkId: string; input: AssignUserRoleInput }) =>
      browserApi.request<BulkAssignAdminRoleResult>(`/api/v1/admin/platform/users/${encodeURIComponent(userId)}/memberships/${encodeURIComponent(networkId)}/role`, {
        method: 'PUT', body: JSON.stringify(input),
      }),
    onSuccess: invalidatePlatformUsers(queryClient),
  });
}

export function useAssignPlatformUserSiteRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, networkId, siteId, input }: { userId: string; networkId: string; siteId: string; input: AssignUserRoleInput }) =>
      browserApi.request<BulkAssignAdminRoleResult>(`/api/v1/admin/platform/users/${encodeURIComponent(userId)}/memberships/${encodeURIComponent(networkId)}/sites/${encodeURIComponent(siteId)}/role`, {
        method: 'PUT', body: JSON.stringify(input),
      }),
    onSuccess: invalidatePlatformUsers(queryClient),
  });
}

export function useUpdateNetworkUserMembership() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, input }: { userId: string; input: UpdateUserMembershipInput }) =>
      browserApi.request<Schemas['Resource']>(`/api/v1/admin/network/users/${encodeURIComponent(userId)}`, {
        method: 'PATCH', body: JSON.stringify(input),
      }),
    onSuccess: invalidateNetworkUsers(queryClient),
  });
}

export function useRegenerateNetworkUserMemberSlug() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, input }: { userId: string; input: RegenerateMemberSlugInput }) =>
      browserApi.request<MemberSlugResult>(`/api/v1/admin/network/users/${encodeURIComponent(userId)}/member-slug`, {
        method: 'POST', body: JSON.stringify(input),
      }),
    onSuccess: invalidateNetworkUsers(queryClient),
  });
}

export function useAssignUserSiteRole(area: 'network' | 'site') {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, siteId, input }: { userId: string; siteId: string; input: AssignUserRoleInput }) =>
      browserApi.request<BulkAssignAdminRoleResult>(area === 'site'
        ? `/api/v1/admin/site/users/${encodeURIComponent(userId)}/role`
        : `/api/v1/admin/network/users/${encodeURIComponent(userId)}/sites/${encodeURIComponent(siteId)}/role`, {
        method: 'PUT', body: JSON.stringify(input),
      }),
    onSuccess: invalidateNetworkUsers(queryClient),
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
    queryClient.invalidateQueries({ queryKey: queryKeys.accessibleNetworks });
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

export function useUpdatePlatformNetwork() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ networkId, input }: { networkId: string; input: UpdateNetworkInput }) =>
      browserApi.request<Schemas['Resource']>(`/api/v1/admin/platform/networks/${encodeURIComponent(networkId)}`, {
        method: 'PUT',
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

export function useDeletePlatformSite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (siteId: string) =>
      browserApi.request<void>(`/api/v1/admin/platform/sites/${encodeURIComponent(siteId)}`, {
        method: 'DELETE',
      }),
    onSuccess: invalidatePlatform(queryClient),
  });
}

function invalidateNetworkSites(queryClient: ReturnType<typeof useQueryClient>) {
  return () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.networkSites });
    queryClient.invalidateQueries({ queryKey: queryKeys.sites });
    queryClient.invalidateQueries({ queryKey: queryKeys.accessibleNetworks });
    queryClient.invalidateQueries({ queryKey: queryKeys.adminEnvironment });
  };
}

export function useCreateNetworkSite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateNetworkSiteInput) =>
      browserApi.request<Schemas['Resource']>('/api/v1/admin/network/sites', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: invalidateNetworkSites(queryClient),
  });
}

export function useUpdateNetworkSite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ siteId, input }: { siteId: string; input: UpdateNetworkSiteInput }) =>
      browserApi.request<Schemas['Resource']>(
        `/api/v1/admin/network/sites/${encodeURIComponent(siteId)}`,
        { method: 'PATCH', body: JSON.stringify(input) },
      ),
    onSuccess: invalidateNetworkSites(queryClient),
  });
}

export function useDeleteNetworkSite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (siteId: string) =>
      browserApi.request<void>(
        `/api/v1/admin/network/sites/${encodeURIComponent(siteId)}`,
        { method: 'DELETE' },
      ),
    onSuccess: invalidateNetworkSites(queryClient),
  });
}

export function usePlatformDatabaseReport() {
  return useQuery({
    queryKey: queryKeys.database,
    queryFn: () => browserApi.request<PlatformDatabaseReport>('/api/v1/admin/platform/database'),
  });
}

export function useAdminTasks(
  query: AdminTaskListQuery = {},
  options?: Omit<UseQueryOptions<BackgroundTaskPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  const parameters = new URLSearchParams();
  if (query.queue_key) parameters.set('queue_key', query.queue_key);
  if (query.task_type) parameters.set('task_type', query.task_type);
  if (query.status) parameters.set('status', query.status);
  parameters.set('limit', String(query.limit ?? 50));
  parameters.set('offset', String(query.offset ?? 0));
  return useQuery({
    queryKey: queryKeys.adminTaskList(query),
    queryFn: () => browserApi.request<BackgroundTaskPage>(`/api/v1/admin/platform/tasks?${parameters}`),
    ...options,
  });
}

export function useAdminQueueHealth(
  options?: Omit<UseQueryOptions<BackgroundQueueHealth, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.adminQueueHealth,
    queryFn: () => browserApi.request<BackgroundQueueHealth>('/api/v1/admin/platform/tasks/health'),
    refetchInterval: 15_000,
    ...options,
  });
}

export function useAdminPlatformHealth(
  options?: Omit<UseQueryOptions<PlatformOperationalHealth, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.adminPlatformHealth,
    queryFn: () => browserApi.request<PlatformOperationalHealth>('/api/v1/admin/platform/health'),
    refetchInterval: 15_000,
    ...options,
  });
}

export function useShutdownAdminTaskWorker() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => browserApi.request<BackgroundQueueWorkerControl>('/api/v1/admin/platform/tasks/worker/shutdown', { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.adminQueueHealth }),
  });
}

export function useAdminTask(
  taskId: string,
  options?: Omit<UseQueryOptions<BackgroundTaskDetail, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.adminTask(taskId),
    queryFn: () => browserApi.request<BackgroundTaskDetail>(`/api/v1/admin/platform/tasks/${encodeURIComponent(taskId)}`),
    enabled: Boolean(taskId),
    ...options,
  });
}

export function useRetryAdminTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (taskId: string) => browserApi.request<BackgroundTaskSummary>(`/api/v1/admin/platform/tasks/${encodeURIComponent(taskId)}/retry`, { method: 'POST' }),
    onSuccess: (task) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.adminTasks });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminTask(task.id) });
    },
  });
}

export function useReplayAdminTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (taskId: string) => browserApi.request<BackgroundTaskSummary>(`/api/v1/admin/platform/tasks/${encodeURIComponent(taskId)}/replay`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.adminTasks }),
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

export function usePluginMarketplace(
  query: PluginMarketplaceListQuery = {},
  options?: Omit<UseQueryOptions<MarketplacePluginPage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.pluginMarketplaceList(query),
    queryFn: () => browserApi.request<MarketplacePluginPage>(`/api/v1/admin/platform/plugins/marketplace?${catalogSearch(query)}`),
    ...options,
  });
}

export function useInstallPluginMarketplaceRelease() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ slug, releaseId }: { slug: string; releaseId: string }) => browserApi.request<PluginMarketplaceInstallation>(
      `/api/v1/admin/platform/plugins/marketplace/${encodeURIComponent(slug)}/install`,
      { method: 'PUT', body: JSON.stringify({ release_id: releaseId }) },
    ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.pluginMarketplace });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminPlugins });
    },
  });
}

export function useUpdatePluginUpdatePolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ pluginKey, input }: { pluginKey: string; input: ExtensionUpdatePolicyInput }) => browserApi.request<ExtensionUpdatePolicy>(`/api/v1/admin/platform/plugins/${encodeURIComponent(pluginKey)}/update-policy`, { method: 'PUT', body: JSON.stringify(input) }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: queryKeys.pluginMarketplace }); queryClient.invalidateQueries({ queryKey: queryKeys.adminPlugins }); },
  });
}

export function useThemeMarketplace(
  query: ThemeMarketplaceListQuery = {},
  options?: Omit<UseQueryOptions<MarketplaceThemePage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.themeMarketplaceList(query),
    queryFn: () => browserApi.request<MarketplaceThemePage>(`/api/v1/admin/platform/themes/marketplace?${catalogSearch(query)}`),
    ...options,
  });
}

export function useInstallThemeMarketplaceRelease() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ slug, releaseId }: { slug: string; releaseId: string }) => browserApi.request<ThemeMarketplaceInstallation>(
      `/api/v1/admin/platform/themes/marketplace/${encodeURIComponent(slug)}/install`,
      { method: 'PUT', body: JSON.stringify({ release_id: releaseId }) },
    ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.themeMarketplace });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminThemes });
      queryClient.invalidateQueries({ queryKey: queryKeys.info });
      queryClient.invalidateQueries({ queryKey: queryKeys.activeThemeAssets });
      queryClient.invalidateQueries({ queryKey: queryKeys.sitePresentation });
    },
  });
}

export function useUpdateThemeUpdatePolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ themeKey, input }: { themeKey: string; input: ExtensionUpdatePolicyInput }) => browserApi.request<ExtensionUpdatePolicy>(`/api/v1/admin/platform/themes/${encodeURIComponent(themeKey)}/update-policy`, { method: 'PUT', body: JSON.stringify(input) }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: queryKeys.themeMarketplace }); queryClient.invalidateQueries({ queryKey: queryKeys.adminThemes }); },
  });
}

export function useLanguageMarketplace(
  query: LanguageMarketplaceListQuery = {},
  options?: Omit<UseQueryOptions<MarketplaceLanguagePage, ApiError>, 'queryKey' | 'queryFn'>,
) {
  return useQuery({
    queryKey: queryKeys.languageMarketplaceList(query),
    queryFn: () => browserApi.request<MarketplaceLanguagePage>(`/api/v1/admin/platform/languages/marketplace?${catalogSearch(query)}`),
    ...options,
  });
}

export function useInstallLanguageMarketplaceRelease() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ slug, releaseId }: { slug: string; releaseId: string }) => browserApi.request<LanguageInstallation>(
      `/api/v1/admin/platform/languages/marketplace/${encodeURIComponent(slug)}/install`,
      { method: 'PUT', body: JSON.stringify({ release_id: releaseId }) },
    ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.languageMarketplace });
      queryClient.invalidateQueries({ queryKey: queryKeys.adminLanguages });
      queryClient.invalidateQueries({ queryKey: queryKeys.activeLanguages });
    },
  });
}

export function useUpdateLanguageUpdatePolicy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ languageKey, input }: { languageKey: string; input: ExtensionUpdatePolicyInput }) => browserApi.request<ExtensionUpdatePolicy>(`/api/v1/admin/platform/languages/${encodeURIComponent(languageKey)}/update-policy`, { method: 'PUT', body: JSON.stringify(input) }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: queryKeys.languageMarketplace }); queryClient.invalidateQueries({ queryKey: queryKeys.adminLanguages }); queryClient.invalidateQueries({ queryKey: queryKeys.activeLanguages }); },
  });
}

export { createFormCreationCommandKey, formCreationCommandExpiry, formCreationCommandPolicy } from './form-creation-command.ts';

function catalogSearch(
  query: PluginMarketplaceListQuery | ThemeMarketplaceListQuery | LanguageMarketplaceListQuery,
): string {
  const parameters = new URLSearchParams();
  if (query.search) parameters.set('search', query.search);
  if (query.limit !== undefined) parameters.set('limit', String(query.limit));
  if (query.offset !== undefined) parameters.set('offset', String(query.offset));
  return parameters.toString();
}
