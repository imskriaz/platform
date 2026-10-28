import { formAttachmentResponse } from './form-attachment-response.ts';
import { postMutationBodyLimitBytes } from '@platform/api-client/post-creation-command';
import type {
  AuthUser,
  AdminPluginListQuery,
  AdminThemeListQuery,
  AdminLanguageListQuery,
  CreateNetworkInput,
  UpdateNetworkInput,
  CreateNetworkSiteInput,
  CreateSiteInput,
  BulkDeleteAdminRolesInput,
  BulkAssignAdminRoleInput,
  UpdateNetworkSiteInput,
  UpdateSiteInput,
  UpdateAdminAssetInput,
  UpdateAdminAssetStateInput,
  CreatePostInput,
  UpdatePostInput,
  ReplacePostTermAssignmentInput,
  AssignUserRoleInput,
  RegenerateMemberSlugInput,
  UpdatePlatformUserInput,
  UpdateUserMembershipInput,
  UpdateNetworkSettingsInput,
  UpdateSitePermalinkSettingsInput,
  UpdateSiteSettingsInput,
  UpdateProfileFieldSchemaInput,
  UpdateNetworkProfileFieldSchemaInput,
  ReplaceBlocks,
  ReplaceChannelConfigurationInput,
  ChannelConfiguration as ApiChannelConfiguration,
  SaveMemberTypeInput,
  AssignMemberTypeInput,
  SaveNetworkPlanInput,
  NetworkSubscriptionCommandInput,
  SaveUserMembershipPlanInput,
  StartUserMembershipInput,
  EndUserMembershipInput,
  PutSitePostTypeInput,
  UpdatePostFieldSchemaInput,
  UpdatePostFieldValuesInput,
} from '@platform/api-client';
import { Readable } from 'node:stream';
import { authenticatedPrincipal, principalTransactionContext } from '../core/auth/principal.ts';
import { sessionCredential } from '../core/auth/credentials.ts';
import { hashToken } from '../core/auth/crypto.ts';
import type { PublicRuntime } from '../core/public-runtime.ts';
import type { AuthenticationServiceContract } from '../core/auth/service.ts';
import { AdminContentCapacityError, InvalidAdminContentInputError, InheritedBlockPatternReferenceError, AdminContentForbiddenError, AdminContentConflictError, AdminContentNotFoundError, AdminContentInUseError } from '../core/admin-content/index.ts';
import { InvalidSettingsError, NetworkSettingsRevisionConflictError, SiteBehaviorRevisionConflictError, SitePresentationRevisionConflictError } from '../core/settings/index.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import { readStrictJSONObject, readStrictMultipart, InvalidRequestError, RequestBodyTooLargeError } from './input.ts';
import { readOperationQuery, validateOperationRequest } from '@platform/api-client/validation';
import { routeAdminTermOperation, isAdminTermOperation } from './admin-term-routes.ts';
import { routeAdminBlockAuthoringOperation, isAdminBlockAuthoringOperation } from './admin-block-routes.ts';
import { requestErrorResponse } from './errors.ts';
import type { RequestLifetime } from '../core/platform/request-lifetime.ts';
import { assertNoQuery, InvalidQueryError, MAXIMUM_OFFSET } from './query.ts';
import { readKnownQuery } from './query.ts';
import { apiError, jsonResponse } from './response.ts';
import { adminEnvironment } from '../core/settings/environment.ts';
import { configuredPlatformURL } from '../core/platform/readiness.ts';
import { AssetContentUnavailableError, AssetNotFoundError, AssetRangeNotSatisfiableError, AssetRevisionConflictError, AssetStateConflictError, AssetTooLargeError, InvalidAssetInputError, UnsupportedAssetError, MAX_ASSET_BYTES, contentDisposition, publicAsset } from '../core/admin-assets-network/index.ts';
import { AdminPolicyConflictError, AdminPolicyDependencyError, AdminPolicyForbiddenError, AdminPolicyInputError, AdminPolicyNotFoundError } from '../core/admin-control/index.ts';
import { DatabaseReportForbiddenError, DatabaseReportInputError, DatabaseTableNotFoundError } from '../core/admin-platform/database-report.ts';
import { NetworkHierarchyConflictError, NetworkManagementForbiddenError, NetworkManagementInputError, NetworkManagementNotFoundError, NetworkManagementRevisionConflictError, NetworkReparentBlockedError } from '../core/admin-platform/network-management.ts';
import { PlatformUserNotFoundError, PlatformUsersConflictError, PlatformUsersForbiddenError, PlatformUsersInputError } from '../core/admin-platform/users.ts';
import {
  InvalidMemberTypeInputError,
  InvalidProfileFieldInputError,
  MemberTypeConflictError,
  MemberTypeForbiddenError,
  MemberTypeNotFoundError,
  ProfileFieldDefinitionConflictError,
  ProfileFieldForbiddenError,
  ProfileFieldRevisionConflictError,
  ProfileInactiveError,
} from '../plugins/profile/index.ts';
import { InvalidFieldSourceError, InvalidFieldSubmissionError } from '@platform/field';
import { FormAttachmentNotFoundError, FormAttachmentUnavailableError, FormNotFoundError, FormRevisionConflictError, FormCreationConflictError, FormCreationCapacityError, FormTemplateConflictError, FormTemplateCapacityError, FormsForbiddenError, FormsInactiveError, InvalidFormInputError, FormSubmissionNotFoundError } from '@platform/forms';
import { FormExportCapacityError } from '@platform/forms/server/export';
import { BlockForbiddenError, BlockNotFoundError, BlockRevisionConflictError, InvalidBlockInputError,
  BlockPatternConflictError, BlockPatternNotFoundError, BlockPatternReferencedError, BlockPatternCapacityError, InvalidBlockPatternError,
  BlockNoteConflictError, BlockNoteNotFoundError, BlockNoteCapacityError, InvalidBlockNoteError } from '../core/blocks/index.ts';
import {
  InvalidNotificationError,
  NotificationRevisionConflictError,
  type ChannelConfiguration,
  type ChannelConfigurationScope,
  type CoreNotificationTransport,
} from '../core/channels/index.ts';
import {
  InvalidMembershipInputError,
  MembershipConflictError,
  MembershipForbiddenError,
  MembershipIneligibleError,
  MembershipNotFoundError,
  MembershipsInactiveError,
} from '../plugins/memberships/index.ts';
import {
  CommentConflictError,
  CommentForbiddenError,
  CommentInUseError,
  CommentNotFoundError,
  InvalidCommentInputError,
  adminCommentListInput,
  commentMeta,
  editCommentInput,
  metaKey,
  moderateCommentInput,
} from '../core/comments/index.ts';
import {
  FeaturedMediaAssetError,
  FeaturedMediaForbiddenError,
  FeaturedMediaNotFoundError,
  FeaturedMediaRevisionConflictError,
  FeaturedMediaUnsupportedError,
  InvalidFeaturedMediaInputError,
  type ReplaceFeaturedMediaInput,
} from '../core/featured-media/index.ts';
import {
  InvalidSitePostTypeInputError,
  SitePostFieldConflictError,
  SitePostTypeInUseError,
  SitePostTypeNotFoundError,
  SitePostTypeRevisionConflictError,
  PostFieldValuesForbiddenError,
  PostFieldValuesNotFoundError,
  PostFieldValuesRevisionConflictError,
} from '../core/post-type/index.ts';

type AdminOperation =
  | 'queryAdminFormFieldSource' | 'queryAdminPostFieldSource' | 'exportAdminFormSubmissions'
  | 'getAdminEnvironment' | 'getSiteSettings' | 'updateSiteSettings'
  | 'getSitePermalinkSettings' | 'updateSitePermalinkSettings'
  | 'getNetworkSettings' | 'updateNetworkSettings'
  | 'listPlatformChannels' | 'updatePlatformChannel'
  | 'listNetworkChannels' | 'updateNetworkChannel' | 'deleteNetworkChannel'
  | 'getPlatformProfileFields' | 'updatePlatformProfileFields' | 'getNetworkProfileFields' | 'updateNetworkProfileFields'
  | 'listPlatformMemberTypes' | 'updatePlatformMemberType' | 'deletePlatformMemberType' | 'listNetworkMemberTypes' | 'updateNetworkMemberType' | 'deleteNetworkMemberType' | 'assignNetworkUserMemberType'
  | 'listPlatformNetworkPlans' | 'updatePlatformNetworkPlan' | 'getPlatformNetworkSubscription' | 'updatePlatformNetworkSubscription' | 'getNetworkSubscription' | 'listPlatformNetworkSubscriptions'
  | 'listNetworkUserMembershipPlans' | 'getNetworkUserMembershipPlanOptions' | 'getNetworkUserMembershipPlan' | 'updateNetworkUserMembershipPlan' | 'deleteNetworkUserMembershipPlan'
  | 'listNetworkUserMemberships' | 'getNetworkUserMembership' | 'updateNetworkUserMembershipPlanAssignment' | 'endNetworkUserMembership'
  | 'getAdminFormAttachmentContent'
  | 'listAdminForms' | 'listAdminFormTemplates' | 'createAdminFormTemplate' | 'deleteAdminFormTemplate' | 'createAdminForm' | 'getAdminFormCreation' | 'duplicateAdminForm' | 'getAdminForm' | 'updateAdminForm' | 'listAdminFormSubmissions' | 'listAdminFormDrafts' | 'deleteAdminFormDraft' | 'getAdminFormSubmission' | 'deleteAdminFormSubmission' | 'getAdminFormSubmissionAudit'
  | 'listAdminPosts' | 'createAdminPost' | 'getAdminPostEditorOptions' | 'listAdminPostTypes' | 'listSitePostTypes' | 'putSitePostType' | 'resetSitePostType' | 'getSitePostFields' | 'updateSitePostFields' | 'getAdminPostFields' | 'updateAdminPostFields' | 'listAdminTerms' | 'createAdminTerm' | 'getAdminPost' | 'updateAdminPost' | 'deleteAdminPost' | 'listAdminPostRevisions' | 'getAdminPostAutosave' | 'replaceAdminPostAutosave' | 'deleteAdminPostAutosave' | 'getPostTermAssignment' | 'replacePostTermAssignment' | 'getAdminPostBlocks' | 'replaceAdminPostBlocks' | 'getAdminTerm' | 'updateAdminTerm' | 'deleteAdminTerm'
  | 'listAdminComments' | 'getAdminComment' | 'editAdminComment' | 'deleteAdminComment' | 'moderateAdminComment' | 'setAdminCommentMeta' | 'deleteAdminCommentMeta'
  | 'getAdminPostFeaturedMedia' | 'replaceAdminPostFeaturedMedia' | 'deleteAdminPostFeaturedMedia'
  | 'previewAdminPostBlocks' | 'listAdminBlockPatterns' | 'getAdminBlockPattern' | 'createAdminBlockPattern' | 'updateAdminBlockPattern' | 'publishAdminBlockPattern' | 'deleteAdminBlockPattern' | 'listAdminBlockNotes' | 'createAdminBlockNote' | 'updateAdminBlockNote' | 'deleteAdminBlockNote'
  | 'getPlatformDashboard' | 'listAdminAssets' | 'uploadAdminAsset' | 'updateAdminAssetState' | 'updateAdminAsset' | 'deleteAdminAsset' | 'getAssetContent'
  | 'listPlatformNetworks' | 'listPlatformSites' | 'listNetworkSites'
  | 'listAdminRoles' | 'getAdminRole' | 'createAdminRole' | 'updateAdminRole' | 'deleteAdminRole' | 'bulkDeleteAdminRoles' | 'bulkAssignAdminRole'
  | 'listAdminPlugins' | 'getAdminPlugin' | 'updateAdminPluginState'
  | 'listAdminThemes' | 'getAdminTheme' | 'updateAdminThemeState'
  | 'listAdminLanguages' | 'getAdminLanguage' | 'updateAdminLanguageState'
  | 'getPlatformDatabaseReport' | 'getPlatformDatabaseTable'
  | 'listPlatformUsers' | 'listPlatformUserRoleOptions' | 'getPlatformUser' | 'updatePlatformUser' | 'updatePlatformUserMembership' | 'regeneratePlatformUserMemberSlug' | 'assignPlatformUserNetworkRole' | 'assignPlatformUserSiteRole'
  | 'listNetworkAdminUsers' | 'getNetworkAdminUser' | 'updateNetworkUserMembership' | 'regenerateNetworkUserMemberSlug' | 'assignNetworkUserSiteRole'
  | 'listSiteAdminUsers' | 'getSiteAdminUser' | 'assignSiteAdminUserRole'
  | 'createPlatformNetwork' | 'updatePlatformNetwork' | 'createPlatformSite' | 'updatePlatformSite' | 'deletePlatformSite' | 'createNetworkSite' | 'updateNetworkSite' | 'deleteNetworkSite';

export type AdminRuntime = Omit<PublicRuntime, 'authentication'> & {
  authentication: Pick<AuthenticationServiceContract, 'session'>;
};

export async function routeAdminOperation(
  operationId: string,
  request: Request,
  tenant: TenantContext,
  pathParameters: Readonly<Record<string, string>> = {},
  runtime: AdminRuntime,
  lifetime?: RequestLifetime,
): Promise<Response> {
  try {
    if (operationId === 'getAssetContent') {
      assertNoQuery(request);
      if (tenant.status === 'private') {
        await authenticatedPrincipal(request, tenant, runtime.authentication, lifetime);
      }
      return assetResponse(await runtime.assets.streamContent(tenant, pathParameters.assetId ?? '', parseAssetRange(request.headers.get('range'))));
    }
    const principal = await authenticatedPrincipal(request, tenant, runtime.authentication, lifetime);
    const actor = actorFor(principal, tenant);
    if (isAdminBlockAuthoringOperation(operationId)) {
      const transactionContext = { ...principalTransactionContext(tenant, principal, lifetime), signal: lifetime?.signal ?? request.signal };
      return await routeAdminBlockAuthoringOperation(operationId, request, { tenant, actor, transactionContext, signal: transactionContext.signal }, pathParameters.postId ?? '', pathParameters.patternId, pathParameters.noteId, runtime);
    }
    if (isAdminTermOperation(operationId)) {
      const transactionContext = { ...principalTransactionContext(tenant, principal, lifetime), signal: lifetime?.signal ?? request.signal };
      return await routeAdminTermOperation(operationId, request, { tenant, actor, transactionContext,
        ...(lifetime ? { requestId: lifetime.requestId, deadlineAt: lifetime.deadlineAt, diagnostics: lifetime.diagnostics } : {}) },
      pathParameters, runtime.adminTerms);
    }
    switch (operationId as AdminOperation) {
      case 'getAdminEnvironment':
        assertNoQuery(request);
        return jsonResponse(adminEnvironment({
          tenant,
          user: principal,
          platformUrl: principal.platform_admin ? (tenant.platform_site ? tenant.url : (process.env.PLATFORM_URL ?? null)) : null,
          siteAdmin: await runtime.authorization.allowed(actor, siteScope(tenant), 'core.settings', 'view', principalTransactionContext(tenant, principal)),
        }));
      case 'getSiteSettings':
        await requireCapability(runtime, actor, tenant, 'site', 'view', principal);
        return jsonResponse(await runtime.settings.getSite(settingsTenant(tenant, principal, true, request, lifetime)));
      case 'updateSiteSettings':
        await requireCapability(runtime, actor, tenant, 'site', 'manage', principal);
        return jsonResponse(await runtime.settings.updateSite(
          settingsTenant(tenant, principal, true, request, lifetime),
          await readBody<UpdateSiteSettingsInput>(request, ['site_title', 'tagline', 'administration_email', 'phone', 'status', 'primary_locale', 'language_paths', 'timezone', 'date_format', 'icon_asset_id', 'browser_locale_fallback', 'design_system', 'presentation', 'behavior']),
        ));
      case 'getSitePermalinkSettings':
        await requireCapability(runtime, actor, tenant, 'site', 'view', principal);
        return jsonResponse(await runtime.settings.getPermalinks(settingsTenant(tenant, principal, true, request, lifetime)));
      case 'updateSitePermalinkSettings':
        await requireCapability(runtime, actor, tenant, 'site', 'manage', principal);
        return jsonResponse(await runtime.settings.updatePermalinks(
          settingsTenant(tenant, principal, true, request, lifetime),
          await readBody<UpdateSitePermalinkSettingsInput>(request, ['structure', 'category_base', 'tag_base', 'revision']),
        ));
      case 'getNetworkSettings':
        await requireCapability(runtime, actor, tenant, 'network', 'view', principal);
        return jsonResponse(await runtime.settings.getNetwork(settingsTenant(tenant, principal, false, request, lifetime)));
      case 'updateNetworkSettings':
        await requireCapability(runtime, actor, tenant, 'network', 'manage', principal);
        return jsonResponse(await runtime.settings.updateNetwork(
          settingsTenant(tenant, principal, true, request, lifetime),
          await readBody<UpdateNetworkSettingsInput>(request, ['network_name', 'phone', 'locale', 'timezone', 'revision']),
        ));
      case 'listPlatformChannels':
        assertNoQuery(request);
        return jsonResponse(channelConfigurations(await runtime.channelConfigurations.list(
          channelConfigurationScope('platform', tenant, principal),
        )));
      case 'updatePlatformChannel':
        assertNoQuery(request);
        return jsonResponse(channelConfiguration(await runtime.channelConfigurations.replace(
          channelConfigurationScope('platform', tenant, principal),
          await channelConfigurationInput(request, pathParameters.channelType),
        )));
      case 'listNetworkChannels':
        assertNoQuery(request);
        return jsonResponse(channelConfigurations(await runtime.channelConfigurations.list(
          channelConfigurationScope('network', tenant, principal),
        )));
      case 'updateNetworkChannel':
        assertNoQuery(request);
        return jsonResponse(channelConfiguration(await runtime.channelConfigurations.replace(
          channelConfigurationScope('network', tenant, principal),
          await channelConfigurationInput(request, pathParameters.channelType),
        )));
      case 'deleteNetworkChannel':
        return jsonResponse(channelConfiguration(await runtime.channelConfigurations.inherit(
          channelConfigurationScope('network', tenant, principal),
          notificationTransport(pathParameters.channelType),
          channelRevision(request),
        )));
      case 'getPlatformProfileFields':
        assertNoQuery(request);
        await runtime.profileActivation.assertActive({ scopeType: 'platform' });
        return jsonResponse(await runtime.profileFields.getPlatform(tenant, networkActor(principal)));
      case 'updatePlatformProfileFields':
        assertNoQuery(request);
        await runtime.profileActivation.assertActive({ scopeType: 'platform' });
        return jsonResponse(await runtime.profileFields.updatePlatform(
          tenant,
          networkActor(principal),
          await readBody<UpdateProfileFieldSchemaInput>(request, ['revision', 'groups'], 1_000_000),
        ));
      case 'getNetworkProfileFields':
        assertNoQuery(request);
        await runtime.profileActivation.assertActive({ scopeType: 'network', networkId: tenant.network_id });
        await requireCapability(runtime, actor, tenant, 'network', 'view', principal, 'profile.fields');
        return jsonResponse(await runtime.profileFields.getNetwork(tenant, networkActor(principal)));
      case 'updateNetworkProfileFields':
        assertNoQuery(request);
        await runtime.profileActivation.assertActive({ scopeType: 'network', networkId: tenant.network_id });
        await requireCapability(runtime, actor, tenant, 'network', 'manage', principal, 'profile.fields');
        return jsonResponse(await runtime.profileFields.updateNetwork(
          tenant,
          networkActor(principal),
          await readBody<UpdateNetworkProfileFieldSchemaInput>(request, ['revision', 'groups', 'overrides'], 1_000_000),
        ));
      case 'listPlatformMemberTypes':
        assertNoQuery(request);
        await runtime.profileActivation.assertActive({ scopeType: 'platform' });
        return jsonResponse(await runtime.memberTypes.list(
          { scope_type: 'platform' },
          membershipActor(principal, tenant),
        ));
      case 'updatePlatformMemberType':
        assertNoQuery(request);
        await runtime.profileActivation.assertActive({ scopeType: 'platform' });
        return jsonResponse(await runtime.memberTypes.save(
          { scope_type: 'platform' },
          membershipActor(principal, tenant),
          await readBody<SaveMemberTypeInput>(request, memberTypeInputKeys),
        ));
      case 'deletePlatformMemberType':
        await runtime.profileActivation.assertActive({ scopeType: 'platform' });
        await runtime.memberTypes.delete(
          { scope_type: 'platform' }, membershipActor(principal, tenant),
          pathParameters.memberTypeKey ?? '', requiredRevision(request),
        );
        return new Response(null, { status: 204 });
      case 'listNetworkMemberTypes':
        assertNoQuery(request);
        await runtime.profileActivation.assertActive({ scopeType: 'network', networkId: tenant.network_id });
        return jsonResponse(await runtime.memberTypes.listEffective(
          tenant.network_id,
          membershipActor(principal, tenant),
        ));
      case 'updateNetworkMemberType':
        assertNoQuery(request);
        await runtime.profileActivation.assertActive({ scopeType: 'network', networkId: tenant.network_id });
        return jsonResponse(await runtime.memberTypes.save(
          { scope_type: 'network', network_id: tenant.network_id },
          membershipActor(principal, tenant),
          await readBody<SaveMemberTypeInput>(request, memberTypeInputKeys),
        ));
      case 'deleteNetworkMemberType':
        await runtime.profileActivation.assertActive({ scopeType: 'network', networkId: tenant.network_id });
        await runtime.memberTypes.delete(
          { scope_type: 'network', network_id: tenant.network_id }, membershipActor(principal, tenant),
          pathParameters.memberTypeKey ?? '', requiredRevision(request),
        );
        return new Response(null, { status: 204 });
      case 'assignNetworkUserMemberType': {
        assertNoQuery(request);
        await runtime.profileActivation.assertActive({ scopeType: 'network', networkId: tenant.network_id });
        const input = await readBody<AssignMemberTypeInput>(request, ['member_type_key']);
        await runtime.memberTypes.assign(
          tenant.network_id,
          pathParameters.userId ?? '',
          membershipActor(principal, tenant),
          input.member_type_key,
        );
        return new Response(null, { status: 204 });
      }
      case 'listPlatformNetworkPlans':
        assertNoQuery(request);
        return jsonResponse(await runtime.networkPlans.list(membershipActor(principal, tenant)));
      case 'updatePlatformNetworkPlan':
        assertNoQuery(request);
        return jsonResponse(await runtime.networkPlans.save(
          membershipActor(principal, tenant),
          await readBody<SaveNetworkPlanInput>(request, ['plan_key', 'name', 'description', 'status', 'entitlements']),
        ));
      case 'getPlatformNetworkSubscription':
        assertNoQuery(request);
        return membershipResponse(await runtime.networkSubscriptions.get(
          membershipActor(principal, tenant),
          pathParameters.networkId ?? '',
        ));
      case 'updatePlatformNetworkSubscription': {
        assertNoQuery(request);
        const input = await readBody<NetworkSubscriptionCommandInput>(request, ['command_key', 'network_plan_id', 'action', 'effective_at']);
        return jsonResponse(await runtime.networkSubscriptions.apply(membershipActor(principal, tenant), {
          ...input,
          network_id: pathParameters.networkId ?? '',
        }));
      }
      case 'getNetworkSubscription':
        assertNoQuery(request);
        return membershipResponse(await runtime.networkSubscriptions.get(
          membershipActor(principal, tenant),
          tenant.network_id,
        ));
      case 'listPlatformNetworkSubscriptions':
        return jsonResponse(await runtime.networkSubscriptions.list(
          membershipActor(principal, tenant),
          membershipListQuery(request, ['trialing', 'active', 'past_due', 'suspended', 'cancelled', 'expired']),
        ));
      case 'listNetworkUserMembershipPlans':
        return jsonResponse(await runtime.userMembershipPlans.list(
          membershipActor(principal, tenant),
          tenant.network_id,
          membershipListQuery(request, ['draft', 'active', 'archived']),
        ));
      case 'getNetworkUserMembershipPlanOptions':
        assertNoQuery(request);
        return jsonResponse(await runtime.userMembershipPlans.options(membershipActor(principal, tenant), tenant.network_id));
      case 'getNetworkUserMembershipPlan':
        assertNoQuery(request);
        return jsonResponse(await runtime.userMembershipPlans.get(
          membershipActor(principal, tenant),
          tenant.network_id,
          pathParameters.planKey ?? '',
        ));
      case 'updateNetworkUserMembershipPlan':
        assertNoQuery(request);
        return jsonResponse(await runtime.userMembershipPlans.save(
          membershipActor(principal, tenant),
          tenant.network_id,
          await readBody<SaveUserMembershipPlanInput>(request, [
            'plan_key', 'name', 'description', 'status', 'allow_self_enrollment',
            'eligibility_conditions', 'duration_days', 'assigned_role_key', 'exit_role_key', 'entitlements', 'revision',
          ], 1_000_000),
        ));
      case 'deleteNetworkUserMembershipPlan':
        await runtime.userMembershipPlans.delete(
          membershipActor(principal, tenant),
          tenant.network_id,
          pathParameters.planKey ?? '',
          requiredRevision(request),
        );
        return new Response(null, { status: 204 });
      case 'listNetworkUserMemberships':
        return jsonResponse(await runtime.userMemberships.list(
          membershipActor(principal, tenant),
          tenant.network_id,
          membershipListQuery(request, ['pending', 'active', 'cancelled', 'expired']),
        ));
      case 'getNetworkUserMembership':
        assertNoQuery(request);
        return jsonResponse(await runtime.userMemberships.get(
          membershipActor(principal, tenant),
          tenant.network_id,
          pathParameters.membershipId ?? '',
        ));
      case 'updateNetworkUserMembershipPlanAssignment': {
        assertNoQuery(request);
        const input = await readBody<StartUserMembershipInput>(request, ['command_key', 'user_membership_plan_key', 'effective_at']);
        const membership = await runtime.userMemberships.start(membershipActor(principal, tenant), {
          command_key: input.command_key,
          user_membership_plan_key: input.user_membership_plan_key,
          effective_at: input.effective_at,
          network_id: tenant.network_id,
          user_id: pathParameters.userId ?? '',
        });
        return jsonResponse(await runtime.userMemberships.get(
          membershipActor(principal, tenant), tenant.network_id, membership.id,
        ));
      }
      case 'endNetworkUserMembership': {
        assertNoQuery(request);
        const input = await readBody<EndUserMembershipInput>(request, ['command_key', 'action', 'effective_at']);
        const membership = await runtime.userMemberships.end(membershipActor(principal, tenant), {
          ...input,
          network_id: tenant.network_id,
          user_id: pathParameters.userId ?? '',
        });
        return jsonResponse(await runtime.userMemberships.get(
          membershipActor(principal, tenant), tenant.network_id, membership.id,
        ));
      }
      case 'getAdminFormAttachmentContent':
        assertNoQuery(request);
        return formAttachmentResponse(await runtime.forms.attachmentContent(tenant, formsActor(principal), pathParameters.formId ?? '', pathParameters.attachmentId ?? '', true));
      case 'listAdminForms':
        return jsonResponse(await runtime.forms.list(tenant, formsActor(principal), formsListQuery(request)));
      case 'listAdminFormTemplates':
        assertNoQuery(request);
        return jsonResponse(await runtime.forms.listTemplates(tenant, formsActor(principal)));
      case 'createAdminFormTemplate':
        assertNoQuery(request);
        return jsonResponse(await runtime.forms.saveTemplate(tenant, formsActor(principal), await readBody(request, ['name', 'description', 'schema'], 1_000_000)), 201);
      case 'deleteAdminFormTemplate':
        assertNoQuery(request);
        return jsonResponse(await runtime.forms.deleteTemplate(tenant, formsActor(principal), pathParameters.templateKey ?? ''));
      case 'createAdminForm':
        assertNoQuery(request);
        return jsonResponse(await runtime.forms.create(
          tenant,
          formsActor(principal),
          await readBody(request, ['name','command_key','template_key'],4096),
        ), 201);
      case 'getAdminFormCreation':
        assertNoQuery(request);
        return jsonResponse(await runtime.forms.getCreation(tenant,formsActor(principal),pathParameters.commandKey??''));
      case 'duplicateAdminForm':
        assertNoQuery(request);
        return jsonResponse(await runtime.forms.duplicate(tenant,formsActor(principal),pathParameters.formId??'',await readBody(request,['command_key'],1024)));
      case 'getAdminForm':
        assertNoQuery(request);
        return jsonResponse(await runtime.forms.get(tenant, formsActor(principal), pathParameters.formId ?? ''));
      case 'updateAdminForm':
        assertNoQuery(request);
        return jsonResponse(await runtime.forms.replace(
          tenant,
          formsActor(principal),
          pathParameters.formId ?? '',
          await readBody(request, ['revision', 'name', 'status', 'description', 'submit_label', 'save_and_continue', 'confirmation_message', 'confirmation', 'confirmations', 'notifications', 'webhooks', 'spam_protection', 'schema', 'opens_at', 'closes_at', 'response_limit', 'retention_days'], 1_000_000),
        ));
      case 'queryAdminFormFieldSource': {
        assertNoQuery(request);
        const input = await readBody<{schema: unknown; query: import('@platform/field').FieldSourceQueryInput}>(request, ['schema', 'query'], 1_000_000);
        return jsonResponse(await runtime.forms.previewSource(tenant, formsActor(principal), pathParameters.formId ?? '', input, request.signal));
      }
      case 'exportAdminFormSubmissions': {
        const query = readKnownQuery(request, ['search']);
        return jsonResponse(await runtime.forms.exportSubmissions(tenant, formsActor(principal), pathParameters.formId ?? '', query.has('search') ? boundedSearch(query) : undefined, request.signal));
      }
      case 'listAdminFormSubmissions':
        return jsonResponse(await runtime.forms.listSubmissions(
          tenant,
          formsActor(principal),
          pathParameters.formId ?? '',
          formsPageQuery(request),
        ));
      case 'getAdminFormSubmission':
        assertNoQuery(request);
        return jsonResponse(await runtime.forms.getSubmission(
          tenant,
          formsActor(principal),
          pathParameters.formId ?? '',
          pathParameters.submissionKey ?? '',
        ));
      case 'listAdminFormDrafts':
        return jsonResponse(await runtime.forms.listDrafts(tenant, formsActor(principal), pathParameters.formId ?? '', formsPageQuery(request)));
      case 'deleteAdminFormDraft':
        assertNoQuery(request);
        return jsonResponse(await runtime.forms.deleteDraft(tenant, formsActor(principal), pathParameters.formId ?? '', pathParameters.draftId ?? ''));
      case 'deleteAdminFormSubmission':
        assertNoQuery(request);
        return jsonResponse(await runtime.forms.redactSubmission(
          tenant,
          formsActor(principal),
          pathParameters.formId ?? '',
          pathParameters.submissionKey ?? '',
        ));
      case 'getAdminFormSubmissionAudit':
        return jsonResponse(await runtime.forms.listSubmissionAudit(
          tenant,
          formsActor(principal),
          pathParameters.formId ?? '',
          pathParameters.submissionKey ?? '',
          formsPageQuery(request),
        ));
      case 'listAdminComments':
        return jsonResponse(await runtime.comments.adminList(
          tenant,
          commentActor(tenant, principal),
          actor,
          adminCommentQuery(request),
        ));
      case 'getAdminComment':
        assertNoQuery(request);
        return jsonResponse(await runtime.comments.adminGet(
          tenant,
          commentActor(tenant, principal),
          actor,
          pathParameters.commentId ?? '',
        ));
      case 'editAdminComment': {
        assertNoQuery(request);
        const input = await readBody(request, ['attachment_asset_id', 'body_markdown', 'revision']);
        return jsonResponse(await runtime.comments.adminEdit(
          tenant,
          commentActor(tenant, principal),
          actor,
          pathParameters.commentId ?? '',
          editCommentInput(input),
        ));
      }
      case 'moderateAdminComment': {
        assertNoQuery(request);
        const input = await readBody(request, ['status', 'revision']);
        return jsonResponse(await runtime.comments.adminModerate(
          tenant,
          commentActor(tenant, principal),
          actor,
          pathParameters.commentId ?? '',
          moderateCommentInput(input),
        ));
      }
      case 'deleteAdminComment':
        assertNoQuery(request);
        await runtime.comments.adminDelete(
          tenant,
          commentActor(tenant, principal),
          actor,
          pathParameters.commentId ?? '',
          requiredEntityTag(request),
        );
        return new Response(null, { status: 204 });
      case 'setAdminCommentMeta': {
        assertNoQuery(request);
        const input = await readBody(request, ['key', 'value']);
        return jsonResponse(await runtime.comments.setMeta(
          tenant,
          commentActor(tenant, principal),
          actor,
          pathParameters.commentId ?? '',
          commentMeta(input),
        ));
      }
      case 'deleteAdminCommentMeta':
        assertNoQuery(request);
        return jsonResponse(await runtime.comments.deleteMeta(
          tenant,
          commentActor(tenant, principal),
          actor,
          pathParameters.commentId ?? '',
          metaKey(pathParameters.metaKey),
        ));
      case 'listAdminPosts':
        return jsonResponse(await runtime.adminPosts.list(tenant, actor, adminPostQuery(request)));
      case 'createAdminPost':
        assertNoQuery(request);
        request.signal.throwIfAborted();
        return jsonResponse(await runtime.adminPosts.create(tenant, actor, await readBody<CreatePostInput>(request, ['command_key', 'post_type', 'locale', 'parent_post_id', 'menu_order', 'template_key', 'post_format', 'title', 'slug', 'excerpt', 'body_markdown', 'visibility', 'category_term_ids', 'tag_term_ids', 'distribution_site_ids', 'translation_post_id'], postMutationBodyLimitBytes), request.signal), 201);
      case 'getAdminPostEditorOptions':
        return jsonResponse(await runtime.adminPosts.editorOptions(tenant, actor, editorOptionsQuery(request)));
      case 'listAdminPostTypes':
        assertNoQuery(request);
        return jsonResponse(await runtime.adminPosts.listTypes(tenant, actor));
      case 'listSitePostTypes':
        assertNoQuery(request);
        await requireCapability(runtime, actor, tenant, 'site', 'view', principal);
        return jsonResponse(await runtime.sitePostTypes.list(tenant));
      case 'putSitePostType':
        assertNoQuery(request);
        await requireCapability(runtime, actor, tenant, 'site', 'manage', principal);
        return jsonResponse(await runtime.sitePostTypes.put(
          tenant,
          actor,
          pathParameters.postType ?? '',
          await readBody<PutSitePostTypeInput>(request, ['revision', 'active', 'labels', 'description', 'public', 'hierarchical', 'rewrite_base', 'editor_features', 'taxonomies', 'menu_order', 'show_ui', 'show_in_menu', 'show_in_nav_menus', 'show_in_admin_bar', 'show_in_rest', 'rest_base', 'menu_icon', 'has_archive']),
        ));
      case 'resetSitePostType':
        await requireCapability(runtime, actor, tenant, 'site', 'manage', principal);
        await runtime.sitePostTypes.reset(tenant, actor, pathParameters.postType ?? '', requiredRevision(request));
        return new Response(null, { status: 204 });
      case 'getSitePostFields':
        assertNoQuery(request);
        await requireCapability(runtime, actor, tenant, 'site', 'view', principal);
        return jsonResponse(await runtime.sitePostTypes.fieldSchema(tenant, pathParameters.postType ?? ''));
      case 'updateSitePostFields': {
        assertNoQuery(request);
        await requireCapability(runtime, actor, tenant, 'site', 'manage', principal);
        const input = await readBody<UpdatePostFieldSchemaInput>(request, ['revision', 'groups']);
        return jsonResponse(await runtime.sitePostTypes.replaceFieldSchema(tenant, actor, pathParameters.postType ?? '', input.revision, input.groups));
      }
      case 'queryAdminPostFieldSource': {
        assertNoQuery(request);
        const input = await readBody<import('@platform/field').FieldSourceQueryInput>(request, ['revision', 'field_key', 'purpose', 'search', 'selected', 'occurrence_path', 'answers'], 300_000);
        return jsonResponse(await runtime.postFieldValues.source(tenant, actor, pathParameters.postId ?? '', input, request.signal));
      }
      case 'getAdminPostFields':
        assertNoQuery(request);
        return jsonResponse(await runtime.postFieldValues.get(tenant, actor, pathParameters.postId ?? ''));
      case 'updateAdminPostFields':
        assertNoQuery(request);
        request.signal.throwIfAborted();
        return jsonResponse(await runtime.postFieldValues.replace(
          tenant,
          actor,
          pathParameters.postId ?? '',
          await readBody<UpdatePostFieldValuesInput>(request, ['revision', 'answers']),
          request.signal,
        ));
      case 'getAdminPost':
        assertNoQuery(request);
        return jsonResponse(await runtime.adminPosts.get(tenant, actor, pathParameters.postId ?? ''));
      case 'getAdminPostBlocks':
        assertNoQuery(request);
        return jsonResponse(await runtime.blocks.get(tenant, actor, pathParameters.postId ?? ''));
      case 'replaceAdminPostBlocks':
        assertNoQuery(request);
        request.signal.throwIfAborted();
        return jsonResponse(await runtime.blocks.replace(
          tenant,
          actor,
          pathParameters.postId ?? '',
          await readBody<ReplaceBlocks>(request, ['revision', 'blocks'], 500_000),
          request.signal,
        ));
      case 'getAdminPostFeaturedMedia':
        assertNoQuery(request);
        return jsonResponse(await runtime.featuredMedia.get(tenant, actor, pathParameters.postId ?? ''));
      case 'replaceAdminPostFeaturedMedia':
        assertNoQuery(request);
        request.signal.throwIfAborted();
        return jsonResponse(await runtime.featuredMedia.replace(
          tenant,
          actor,
          pathParameters.postId ?? '',
          await readBody<ReplaceFeaturedMediaInput>(
            request,
            ['revision', 'presentation_mode', 'items'],
            100_000,
          ),
          request.signal,
        ));
      case 'deleteAdminPostFeaturedMedia':
        assertNoQuery(request);
        request.signal.throwIfAborted();
        await runtime.featuredMedia.delete(
          tenant,
          actor,
          pathParameters.postId ?? '',
          requiredEntityTag(request),
          request.signal,
        );
        return new Response(null, { status: 204 });
      case 'updateAdminPost':
        assertNoQuery(request);
        request.signal.throwIfAborted();
        return jsonResponse(await runtime.adminPosts.update(tenant, actor, pathParameters.postId ?? '', await readBody<UpdatePostInput>(request, ['locale', 'parent_post_id', 'menu_order', 'template_key', 'post_format', 'title', 'slug', 'excerpt', 'body_markdown', 'status', 'visibility', 'published_at', 'category_term_ids', 'tag_term_ids', 'expected_category_term_ids', 'expected_tag_term_ids', 'distribution_site_ids', 'translation_post_id', 'revision', 'blocks'], postMutationBodyLimitBytes), request.signal));
      case 'deleteAdminPost':
        request.signal.throwIfAborted();
        await runtime.adminPosts.delete(tenant, actor, pathParameters.postId ?? '', requiredRevision(request), request.signal);
        return new Response(null, { status: 204 });
      case 'listAdminPostRevisions': {
        const params = new URL(request.url).searchParams;
        return jsonResponse(await runtime.adminPosts.revisions(
          tenant,
          actor,
          pathParameters.postId ?? '',
          integerQuery(params, 'limit', 20, 1, 50),
          integerQuery(params, 'offset', 0, 0, MAXIMUM_OFFSET),
        ));
      }
      case 'getAdminPostAutosave': return jsonResponse(await runtime.adminPosts.autosave(tenant, actor, pathParameters.postId ?? ''));
      case 'replaceAdminPostAutosave':
        assertNoQuery(request);
        request.signal.throwIfAborted();
        return jsonResponse(await runtime.adminPosts.replaceAutosave(tenant, actor, pathParameters.postId ?? '', await readBody(request, ['base_revision', 'snapshot'], postMutationBodyLimitBytes), request.signal));
      case 'deleteAdminPostAutosave':
        assertNoQuery(request);
        request.signal.throwIfAborted();
        await runtime.adminPosts.deleteAutosave(tenant, actor, pathParameters.postId ?? '', request.signal);
        return new Response(null, { status: 204 });
      case 'getPostTermAssignment':
        return jsonResponse(await runtime.adminPosts.assignment(tenant, actor, pathParameters.postId ?? '', requiredTaxonomy(request)));
      case 'replacePostTermAssignment':
        assertNoQuery(request);
        request.signal.throwIfAborted();
        return jsonResponse(await runtime.adminPosts.replaceAssignment(tenant, actor, pathParameters.postId ?? '', await readBody<ReplacePostTermAssignmentInput>(request, ['taxonomy', 'expected_term_ids', 'term_ids']), request.signal));
      case 'getPlatformDashboard':
        assertNoQuery(request);
        return jsonResponse(await runtime.dashboard.read(tenant, {
          userId: principal.id,
          platformAdmin: principal.platform_admin,
        }));
      case 'getPlatformDatabaseReport':
        assertNoQuery(request);
        return jsonResponse(await runtime.databaseReport.read(tenant, { userId: principal.id, platformAdmin: principal.platform_admin }));
      case 'getPlatformDatabaseTable':
        return jsonResponse(await runtime.databaseReport.table(tenant, { userId: principal.id, platformAdmin: principal.platform_admin }, pathParameters.table ?? '', integerQuery(readKnownQuery(request, ['limit', 'offset']), 'limit', 100, 1, 500), integerQuery(readKnownQuery(request, ['limit', 'offset']), 'offset', 0, 0, MAXIMUM_OFFSET)));
      case 'listPlatformUsers':
        return jsonResponse(await runtime.platformUsers.list(tenant, { userId: principal.id, platformAdmin: principal.platform_admin }, platformUserQuery(request)));
      case 'listPlatformUserRoleOptions': {
        const query = platformRoleOptionsQuery(request);
        return jsonResponse(await runtime.platformUsers.listPlatformUserRoleOptions(tenant, networkActor(principal), query.scope_type, query.network_id, query.site_id));
      }
      case 'getPlatformUser':
        assertNoQuery(request);
        return jsonResponse(await runtime.platformUsers.getPlatformUser(tenant, networkActor(principal), pathParameters.userId ?? ''));
      case 'updatePlatformUser':
        assertNoQuery(request);
        return jsonResponse(await runtime.platformUsers.updatePlatformUser(tenant, networkActor(principal), pathParameters.userId ?? '', await readBody<UpdatePlatformUserInput>(request, ['display_name', 'email', 'phone', 'status', 'locale', 'timezone'])));
      case 'updatePlatformUserMembership':
        assertNoQuery(request);
        return jsonResponse(await runtime.platformUsers.updatePlatformUserMembership(tenant, networkActor(principal), pathParameters.userId ?? '', pathParameters.networkId ?? '', await readBody<UpdateUserMembershipInput>(request, ['status'])));
      case 'regeneratePlatformUserMemberSlug':
        assertNoQuery(request);
        return jsonResponse(await runtime.platformUsers.regeneratePlatformUserMemberSlug(tenant, networkActor(principal), pathParameters.userId ?? '', pathParameters.networkId ?? '', await readBody<RegenerateMemberSlugInput>(request, ['expected_member_slug'])));
      case 'assignPlatformUserNetworkRole':
        assertNoQuery(request);
        return jsonResponse(await runtime.platformUsers.assignPlatformUserNetworkRole(tenant, networkActor(principal), pathParameters.userId ?? '', pathParameters.networkId ?? '', await readBody<AssignUserRoleInput>(request, ['role_key'])));
      case 'assignPlatformUserSiteRole':
        assertNoQuery(request);
        return jsonResponse(await runtime.platformUsers.assignPlatformUserSiteRole(tenant, networkActor(principal), pathParameters.userId ?? '', pathParameters.networkId ?? '', pathParameters.siteId ?? '', await readBody<AssignUserRoleInput>(request, ['role_key'])));
      case 'listNetworkAdminUsers':
        return jsonResponse(await runtime.platformUsers.listNetwork(tenant, networkActor(principal), networkAdminUserQuery(request)));
      case 'listSiteAdminUsers':
        await requireCapability(runtime, actor, tenant, 'site', 'view', principal, 'core.directory');
        return jsonResponse(await runtime.platformUsers.listSite(tenant, { ...networkActor(principal), siteAdmin: true }, platformUserQuery(request)));
      case 'getNetworkAdminUser':
        return jsonResponse(await runtime.platformUsers.getNetwork(tenant, networkActor(principal), pathParameters.userId ?? '', networkUserScope(request)));
      case 'updateNetworkUserMembership':
        networkUserScope(request);
        return jsonResponse(await runtime.platformUsers.updateNetworkUserMembership(tenant, networkActor(principal), pathParameters.userId ?? '', await readBody<UpdateUserMembershipInput>(request, ['status'])));
      case 'regenerateNetworkUserMemberSlug':
        assertNoQuery(request);
        return jsonResponse(await runtime.platformUsers.regenerateNetworkUserMemberSlug(tenant, networkActor(principal), pathParameters.userId ?? '', await readBody<RegenerateMemberSlugInput>(request, ['expected_member_slug'])));
      case 'assignNetworkUserSiteRole':
        assertNoQuery(request);
        return jsonResponse(await runtime.platformUsers.assignNetworkUserSiteRole(tenant, networkActor(principal), pathParameters.userId ?? '', pathParameters.siteId ?? '', await readBody<AssignUserRoleInput>(request, ['role_key'])));
      case 'getSiteAdminUser':
        assertNoQuery(request);
        await requireCapability(runtime, actor, tenant, 'site', 'view', principal, 'core.directory');
        return jsonResponse(await runtime.platformUsers.getSite(tenant, { ...networkActor(principal), siteAdmin: true }, pathParameters.userId ?? ''));
      case 'assignSiteAdminUserRole':
        assertNoQuery(request);
        await requireCapability(runtime, actor, tenant, 'site', 'manage', principal, 'core.directory');
        return jsonResponse(await runtime.platformUsers.assignSiteAdminUserRole(tenant, { ...networkActor(principal), siteAdmin: true }, pathParameters.userId ?? '', await readBody<AssignUserRoleInput>(request, ['role_key'])));
      case 'createPlatformNetwork':
        return jsonResponse(await runtime.networkManagement.createNetwork(tenant, { userId: principal.id, platformAdmin: principal.platform_admin }, await readBody<CreateNetworkInput>(request, ['name', 'phone', 'default_locale', 'default_timezone', 'parent_network_id', 'root_site'])), 201);
      case 'updatePlatformNetwork':
        return jsonResponse(await runtime.networkManagement.updateNetwork(tenant, { userId: principal.id, platformAdmin: principal.platform_admin }, pathParameters.networkId ?? '', await readBody<UpdateNetworkInput>(request, ['revision', 'name', 'phone', 'status', 'default_locale', 'default_timezone', 'parent_network_id'])));
      case 'createPlatformSite':
        return jsonResponse(await runtime.networkManagement.createPlatformSite(tenant, { userId: principal.id, platformAdmin: principal.platform_admin }, await readBody<CreateSiteInput>(request, ['network_id', 'name', 'url', 'url_aliases', 'url_redirects', 'tagline', 'administration_email', 'phone', 'locale', 'timezone', 'date_format', 'icon_asset_id', 'status'])), 201);
      case 'updatePlatformSite':
        return jsonResponse(await runtime.networkManagement.updatePlatformSite(tenant, { userId: principal.id, platformAdmin: principal.platform_admin }, pathParameters.siteId ?? '', await readBody<UpdateSiteInput>(request, ['name', 'url', 'url_aliases', 'url_redirects', 'tagline', 'administration_email', 'phone', 'locale', 'timezone', 'date_format', 'icon_asset_id', 'status'])));
      case 'deletePlatformSite':
        await runtime.networkManagement.deletePlatformSite(tenant, { userId: principal.id, platformAdmin: principal.platform_admin }, pathParameters.siteId ?? '');
        return new Response(null, { status: 204 });
      case 'createNetworkSite':
        return jsonResponse(await runtime.networkManagement.createNetworkSite(tenant, { ...networkActor(principal), networkId: tenant.network_id }, await readBody<CreateNetworkSiteInput>(request, ['name', 'url', 'url_aliases', 'url_redirects', 'tagline', 'administration_email', 'phone', 'locale', 'timezone', 'date_format', 'icon_asset_id', 'status'])), 201);
      case 'updateNetworkSite':
        return jsonResponse(await runtime.networkManagement.updateNetworkSite(tenant, { ...networkActor(principal), networkId: tenant.network_id }, pathParameters.siteId ?? '', await readBody<UpdateNetworkSiteInput>(request, ['name', 'url', 'url_aliases', 'url_redirects', 'tagline', 'administration_email', 'phone', 'locale', 'timezone', 'date_format', 'icon_asset_id', 'status'])));
      case 'deleteNetworkSite':
        await runtime.networkManagement.deleteNetworkSite(tenant, { ...networkActor(principal), networkId: tenant.network_id }, pathParameters.siteId ?? '');
        return new Response(null, { status: 204 });
      case 'listAdminAssets':
        await requireCapability(runtime, actor, tenant, 'site', 'view', principal, 'core.assets');
        return jsonResponse(await runtime.assets.list(tenant, { ...assetActor(principal), siteAdmin: true }, assetQuery(request)));
      case 'uploadAdminAsset': {
        assertNoQuery(request);
        await requireAssetCapability(runtime, actor, tenant, principal, 'upload');
        let form: FormData;
        try { form = await readStrictMultipart(request, ['file', 'alt_text'], ['file'], MAX_ASSET_BYTES + 16 * 1024); }
        catch (error) { if (error instanceof RequestBodyTooLargeError) throw new AssetTooLargeError('The file is too large.'); throw error; }
        const file = form.get('file');
        if (!(file instanceof File) || !file.name || file.size === 0) throw new InvalidAssetInputError('The upload is invalid.');
        if (file.size > MAX_ASSET_BYTES) throw new AssetTooLargeError('The file is too large.');
        const altText = form.get('alt_text');
        if (altText !== null && typeof altText !== 'string') throw new InvalidAssetInputError('Alternative text is invalid.');
        const content = Buffer.from(await file.arrayBuffer());
        request.signal.throwIfAborted();
        const value = await runtime.assets.upload(tenant, { ...assetActor(principal), siteAdmin: true }, { file_name: file.name, declared_type: file.type, alt_text: altText ?? '', content });
        return jsonResponse(publicAsset(value), 201);
      }
      case 'updateAdminAssetState':
        await requireAssetCapability(runtime, actor, tenant, principal, 'edit');
        return jsonResponse(await runtime.assets.changeState(tenant, { ...assetActor(principal), siteAdmin: true }, await readBody<UpdateAdminAssetStateInput>(request, ['status', 'items'])));
      case 'updateAdminAsset':
        await requireAssetCapability(runtime, actor, tenant, principal, 'edit');
        return jsonResponse(publicAsset(await runtime.assets.updateMetadata(tenant, { ...assetActor(principal), siteAdmin: true }, pathParameters.assetId ?? '', await readBody<UpdateAdminAssetInput>(request, ['file_name', 'alt_text', 'revision']))));
      case 'deleteAdminAsset': {
        await requireAssetCapability(runtime, actor, tenant, principal, 'delete');
        const body = await readBody<{ revision: string }>(request, ['revision']);
        await runtime.assets.delete(tenant, { ...assetActor(principal), siteAdmin: true }, pathParameters.assetId ?? '', body.revision);
        return new Response(null, { status: 204 });
      }
      case 'listPlatformNetworks':
        return jsonResponse(await runtime.networkSites.listPlatformNetworks(tenant, networkActor(principal), networkQuery(request, false, true)));
      case 'listPlatformSites':
        return jsonResponse(await runtime.networkSites.listPlatformSites(tenant, networkActor(principal), networkQuery(request, true)));
      case 'listNetworkSites':
        return jsonResponse(await runtime.networkSites.listNetworkSites(tenant, networkActor(principal), networkQuery(request)));
      case 'listAdminRoles': {
        const scope = selectedScope(request, tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'view');
        return jsonResponse(await runtime.adminRoles.list(context, scope));
      }
      case 'getAdminRole': {
        const scope = selectedScope(request, tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'view');
        return jsonResponse(await runtime.adminRoles.get(context, scope, pathParameters.roleKey ?? ''));
      }
      case 'createAdminRole': {
        const input = await readBody<import('@platform/api-client').CreateAdminRoleInput>(request, ['scope_type', 'key', 'name', 'description', 'base_role_key', 'is_default']);
        const scope = scopeFromSelection(requireScopeType(input.scope_type), tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'manage');
        return jsonResponse(await runtime.adminRoles.create(context, scope, input), 201);
      }
      case 'updateAdminRole': {
        const input = await readBody<import('@platform/api-client').UpdateAdminRoleInput>(request, ['scope_type', 'revision', 'name', 'description', 'base_role_key', 'is_default', 'capabilities']);
        const scope = scopeFromSelection(requireScopeType(input.scope_type), tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'manage');
        return jsonResponse(await runtime.adminRoles.update(context, scope, pathParameters.roleKey ?? '', input));
      }
      case 'deleteAdminRole': {
        const scope = selectedScope(request, tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'manage');
        await runtime.adminRoles.delete(context, scope, pathParameters.roleKey ?? '');
        return new Response(null, { status: 204 });
      }
      case 'bulkDeleteAdminRoles': {
        const input = await readBody<BulkDeleteAdminRolesInput>(request, ['scope_type', 'role_keys']);
        const scope = scopeFromSelection(requireScopeType(input.scope_type), tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'manage');
        return jsonResponse(await runtime.adminRoles.bulkDelete(context, scope, input));
      }
      case 'bulkAssignAdminRole': {
        const input = await readBody<BulkAssignAdminRoleInput>(request, ['scope_type', 'user_ids', 'role_key']);
        const scope = scopeFromSelection(requireScopeType(input.scope_type), tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'manage');
        return jsonResponse(await runtime.adminRoles.bulkAssign(context, scope, input));
      }
      case 'listAdminPlugins': {
        const query = lifecycleQuery<AdminPluginListQuery>(request);
        const scope = scopeFromSelection(requireScopeType(query.scope_type), tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'view');
        return jsonResponse(await runtime.adminPlugins.list(context, scope, query));
      }
      case 'getAdminPlugin': {
        const scope = selectedScope(request, tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'view');
        return jsonResponse(await runtime.adminPlugins.get(context, scope, pathParameters.pluginKey ?? ''));
      }
      case 'updateAdminPluginState': {
        const input = await readBody<import('@platform/api-client').UpdateAdminPluginStateInput>(request, ['scope', 'desired_state', 'revision']);
        const scope = scopeFromSelection(requireScopeType(input.scope?.scope_type), tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'manage');
        return jsonResponse(await runtime.adminPlugins.updateState(context, scope, pathParameters.pluginKey ?? '', input));
      }
      case 'listAdminThemes': {
        const query = lifecycleQuery<AdminThemeListQuery>(request);
        const scope = scopeFromSelection(requireScopeType(query.scope_type), tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'view');
        return jsonResponse(await runtime.adminThemes.list(context, scope, query));
      }
      case 'getAdminTheme': {
        const scope = selectedScope(request, tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'view');
        return jsonResponse(await runtime.adminThemes.get(context, scope, pathParameters.themeKey ?? ''));
      }
      case 'updateAdminThemeState': {
        const input = await readBody<import('@platform/api-client').UpdateAdminThemeStateInput>(request, ['scope', 'desired_state', 'revision']);
        const scope = scopeFromSelection(requireScopeType(input.scope?.scope_type), tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'manage');
        return jsonResponse(await runtime.adminThemes.updateState(context, scope, pathParameters.themeKey ?? '', input));
      }
      case 'listAdminLanguages': {
        const query = lifecycleQuery<AdminLanguageListQuery>(request);
        const scope = scopeFromSelection(requireScopeType(query.scope_type), tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'view');
        return jsonResponse(await runtime.adminLanguages.list(context, scope, query));
      }
      case 'getAdminLanguage': {
        const scope = selectedScope(request, tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'view');
        return jsonResponse(await runtime.adminLanguages.get(context, scope, pathParameters.languageKey ?? ''));
      }
      case 'updateAdminLanguageState': {
        const input = await readBody<import('@platform/api-client').UpdateAdminLanguageStateInput>(request, ['scope', 'desired_state', 'revision']);
        const scope = scopeFromSelection(requireScopeType(input.scope?.scope_type), tenant);
        const context = await policyContext(runtime, actor, tenant, principal, scope, 'manage');
        return jsonResponse(await runtime.adminLanguages.updateState(context, scope, pathParameters.languageKey ?? '', input));
      }
      default:
        return apiError(404, 'resource_not_found', 'The requested resource was not found.');
    }
  } catch (error) {
    if (error instanceof FormExportCapacityError) return apiError(413, 'form_export_capacity', 'Narrow the search before exporting these responses.');
    const sharedError = requestErrorResponse(error);
    if (sharedError) return sharedError;
    if (error instanceof InheritedBlockPatternReferenceError) {
      return apiError(400, 'inherited_pattern_reference', 'Synchronized patterns from another Site cannot be saved here. Replace them with local patterns or independent blocks.');
    }
    if (error instanceof InvalidSettingsError || error instanceof InvalidAdminContentInputError || error instanceof InvalidCommentInputError || error instanceof InvalidFeaturedMediaInputError || error instanceof FeaturedMediaAssetError || error instanceof InvalidSitePostTypeInputError) {
      return apiError(400, 'invalid_request', 'Check the request and try again.');
    }
    if (error instanceof CommentNotFoundError) return apiError(404, 'comment_not_found', 'The requested comment was not found.');
    if (error instanceof CommentForbiddenError) return apiError(403, 'capability_required', 'You do not have access to this comment action.');
    if (error instanceof CommentConflictError || error instanceof CommentInUseError) return apiError(409, 'comment_conflict', 'This comment changed. Refresh and try again.');
    if (error instanceof FeaturedMediaNotFoundError || error instanceof FeaturedMediaUnsupportedError) return apiError(404, 'featured_media_not_found', 'Featured media is not available for this content.');
    if (error instanceof FeaturedMediaForbiddenError) return apiError(403, 'capability_required', 'You do not have access to featured media.');
    if (error instanceof FeaturedMediaRevisionConflictError) return apiError(409, 'featured_media_changed', 'Featured media changed. Refresh and try again.');
    if (error instanceof NetworkSettingsRevisionConflictError) return apiError(409, 'revision_conflict', 'The Network settings changed. Load the latest settings and try again.');
    if (error instanceof SiteBehaviorRevisionConflictError) return apiError(409, 'behavior_revision_conflict', 'The Site behavior changed. Load the latest settings and try again.');
    if (error instanceof SitePresentationRevisionConflictError) return apiError(409, 'presentation_revision_conflict', 'The Site presentation changed. Load the latest settings and try again.');
    if (error instanceof SitePostTypeNotFoundError) return apiError(404, 'post_type_not_found', 'The requested post type was not found.');
    if (error instanceof SitePostTypeRevisionConflictError || error instanceof SitePostFieldConflictError) return apiError(409, 'revision_conflict', 'This Site setup changed. Reload it and try again.');
    if (error instanceof SitePostTypeInUseError) return apiError(409, 'post_type_in_use', 'Move or delete this post type’s content before removing it.');
    if (error instanceof PostFieldValuesNotFoundError) return apiError(404, 'post_fields_not_found', 'Post Fields are not available for this content.');
    if (error instanceof PostFieldValuesForbiddenError) return apiError(403, 'capability_required', 'You do not have access to these Post Fields.');
    if (error instanceof PostFieldValuesRevisionConflictError) return apiError(409, 'revision_conflict', 'These Post Fields changed. Reload and try again.');
    if (error instanceof AdminContentCapacityError) return apiError(503, 'content_capacity', 'Draft creation is temporarily unavailable. Try again later.');
    if (error instanceof AdminContentNotFoundError) return apiError(404, 'not_found', 'The requested item was not found.');
    if (error instanceof AdminContentConflictError || error instanceof AdminContentInUseError) return apiError(409, 'conflict', 'The requested change could not be applied.');
    if (error instanceof AdminContentForbiddenError || error instanceof ForbiddenAdminError || error instanceof AdminPolicyForbiddenError) {
      return apiError(403, 'capability_required', 'You do not have access to this feature.');
    }
    if (error instanceof BlockNotFoundError) return apiError(404, 'not_found', 'The requested block tree was not found.');
    if (error instanceof BlockForbiddenError) return apiError(403, 'capability_required', 'You do not have access to this feature.');
    if (error instanceof InvalidBlockInputError) return apiError(400, 'invalid_request', 'Check the block content and try again.');
    if (error instanceof BlockRevisionConflictError) return apiError(409, 'revision_conflict', 'The block content changed. Refresh and try again.');
    if (error instanceof InvalidBlockPatternError || error instanceof InvalidBlockNoteError) return apiError(400, 'invalid_request', 'Check the authoring content and try again.');
    if (error instanceof BlockPatternNotFoundError || error instanceof BlockNoteNotFoundError) return apiError(404, 'not_found', 'The authoring resource was not found.');
    if (error instanceof BlockPatternConflictError || error instanceof BlockNoteConflictError) return apiError(409, 'revision_conflict', 'The authoring resource changed. Refresh and try again.');
    if (error instanceof BlockPatternReferencedError) return apiError(409, 'resource_in_use', 'Detach this pattern before deleting it.');
    if (error instanceof BlockPatternCapacityError || error instanceof BlockNoteCapacityError) return apiError(409, 'authoring_capacity', 'Authoring storage is full. Remove unused resources or wait for pending commands to expire.');
    if (error instanceof AdminPolicyInputError) return apiError(400, 'invalid_request', 'Check the request and try again.');
    if (error instanceof AdminPolicyNotFoundError) return apiError(404, 'not_found', 'The requested item was not found.');
    if (error instanceof AdminPolicyConflictError || error instanceof AdminPolicyDependencyError) return apiError(409, 'conflict', 'The requested change could not be applied.');
    if (error instanceof DatabaseReportForbiddenError) return apiError(403, 'capability_required', 'You do not have access to this feature.');
    if (error instanceof DatabaseReportInputError) return apiError(400, 'invalid_request', 'Check the database request and try again.');
    if (error instanceof DatabaseTableNotFoundError) return apiError(404, 'not_found', 'The requested table was not found.');
    if (error instanceof NetworkManagementForbiddenError) return apiError(403, 'capability_required', 'You do not have access to this feature.');
    if (error instanceof NetworkHierarchyConflictError) return apiError(409, 'network_hierarchy_conflict', 'Choose an active parent outside this Network branch.');
    if (error instanceof NetworkReparentBlockedError) return apiError(409, 'network_reparent_blocked', 'Existing records depend on the current Network hierarchy.');
    if (error instanceof NetworkManagementInputError) return apiError(400, 'invalid_request', 'Check the request and try again.');
    if (error instanceof NetworkManagementNotFoundError) return apiError(404, 'not_found', 'The requested Network was not found.');
    if (error instanceof NetworkManagementRevisionConflictError) return apiError(409, 'revision_conflict', 'This Network changed. Reload it and try again.');
    if (error instanceof PlatformUsersForbiddenError) return apiError(403, 'capability_required', 'You do not have access to this feature.');
    if (error instanceof PlatformUsersInputError) return apiError(400, 'invalid_request', 'Check the request and try again.');
    if (error instanceof PlatformUserNotFoundError) return apiError(404, 'not_found', 'The requested user was not found.');
    if (error instanceof PlatformUsersConflictError) return apiError(409, 'conflict', 'The requested change could not be applied.');
    if (error instanceof ProfileInactiveError) return apiError(404, 'not_found', 'Profiles are not active for this Network.');
    if (error instanceof InvalidProfileFieldInputError) return apiError(400, 'invalid_request', 'Check the field settings and try again.');
    if (error instanceof ProfileFieldForbiddenError) return apiError(403, 'capability_required', 'You do not have access to this feature.');
    if (error instanceof ProfileFieldRevisionConflictError) return apiError(409, 'revision_conflict', 'The field settings changed. Refresh and try again.');
    if (error instanceof ProfileFieldDefinitionConflictError) return apiError(409, 'field_definition_conflict', 'This field change conflicts with saved values or Network settings.');
    if (error instanceof FormAttachmentNotFoundError) return apiError(404, 'form_attachment_not_found', 'This file is not available.');
    if (error instanceof FormAttachmentUnavailableError) return apiError(503, 'form_attachment_unavailable', 'File storage is temporarily unavailable.');
    if (error instanceof FormsInactiveError || error instanceof FormNotFoundError || error instanceof FormSubmissionNotFoundError) return apiError(404, 'not_found', 'The requested form or response was not found.');
    if (error instanceof FormsForbiddenError) return apiError(403, 'capability_required', 'You do not have access to this feature.');
    if (error instanceof InvalidFormInputError) return apiError(400, 'invalid_request', 'Check the form settings and try again.');
    if (error instanceof InvalidFieldSubmissionError) return apiError(400, 'unsupported_form_fields', 'Review the form fields before publishing.');
    if (error instanceof InvalidFieldSourceError) return apiError(422, 'field_source_unavailable', 'This field source changed or is unavailable. Review its settings or retry.');
    if (error instanceof FormRevisionConflictError) return apiError(409, 'form_conflict', 'This form changed. Refresh and try again.');
    if (error instanceof FormCreationConflictError) return apiError(409,'form_creation_conflict','This form creation command expired or conflicts with an accepted command.');
    if (error instanceof FormCreationCapacityError) return apiError(429,'form_creation_capacity','Too many recent form creations. Wait for command expiry before starting another form.');
    if (error instanceof FormTemplateConflictError) return apiError(409, 'form_template_conflict', 'A different template already uses this name.');
    if (error instanceof FormTemplateCapacityError) return apiError(429, 'form_template_capacity', 'Remove an unused template before saving another.');
    if (error instanceof NotificationRevisionConflictError) return apiError(409, 'revision_conflict', 'The channel settings changed. Refresh and try again.');
    if (error instanceof InvalidNotificationError) return apiError(400, 'invalid_channel_configuration', 'Check the channel settings and try again.');
    if (error instanceof AssetNotFoundError) return apiError(404, 'not_found', 'The requested asset was not found.');
    if (error instanceof AssetRangeNotSatisfiableError) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */*', 'Cache-Control': 'no-store' } });
    if (error instanceof AssetContentUnavailableError) return apiError(503, 'asset_unavailable', 'The asset is temporarily unavailable.');
    if (error instanceof AssetTooLargeError) return apiError(413, 'file_too_large', 'The uploaded file is too large.');
    if (error instanceof UnsupportedAssetError) return apiError(400, 'unsupported_file', 'This file type is not supported.');
    if (error instanceof InvalidAssetInputError) return apiError(400, 'invalid_asset_request', 'Check the asset request and try again.');
    if (error instanceof AssetRevisionConflictError || error instanceof AssetStateConflictError) return apiError(409, 'asset_conflict', 'The asset changed. Refresh and try again.');
    if (error instanceof InvalidMemberTypeInputError || error instanceof InvalidMembershipInputError) {
      return apiError(400, 'invalid_membership_request', 'Check the membership settings and try again.');
    }
    if (error instanceof MemberTypeForbiddenError || error instanceof MembershipForbiddenError) {
      return apiError(403, 'capability_required', 'You do not have access to this feature.');
    }
    if (error instanceof MemberTypeNotFoundError || error instanceof MembershipNotFoundError) {
      return apiError(404, 'not_found', 'The requested membership item was not found.');
    }
    if (error instanceof MembershipsInactiveError) {
      return apiError(404, 'not_found', 'User Membership is not active for this Network.');
    }
    if (error instanceof MemberTypeConflictError || error instanceof MembershipConflictError) {
      return apiError(409, 'membership_conflict', 'The requested membership change could not be applied.');
    }
    if (error instanceof MembershipIneligibleError) {
      return apiError(409, 'membership_ineligible', 'This user does not meet the membership conditions.');
    }
    return apiError(503, 'admin_unavailable', 'Administration is temporarily unavailable.');
  }
}

class ForbiddenAdminError extends Error {}

const memberTypeInputKeys = [
  'member_type_key', 'definition_state', 'singular_name', 'plural_name', 'description',
  'status', 'is_default', 'allow_self_selection', 'directory_visibility',
  'directory_filterable', 'sort_order', 'revision',
] as const;

function membershipActor(principal: AuthUser, tenant: TenantContext) {
  return {
    user_id: principal.id,
    network_id: tenant.network_id,
    site_id: tenant.site_id,
    platform_admin: principal.platform_admin,
    network_admin: principal.network_role === 'network_admin',
  };
}

function membershipResponse(value: unknown | undefined): Response {
  return value === undefined
    ? apiError(404, 'not_found', 'The requested membership item was not found.')
    : jsonResponse(value);
}

async function requireCapability(
  runtime: AdminRuntime,
  actor: ReturnType<typeof actorFor>,
  tenant: TenantContext,
  scopeType: 'site' | 'network',
  action: 'view' | 'manage',
  principal: AuthUser,
  capabilityKey: 'core.settings' | 'core.assets' | 'core.directory' | 'profile.fields' = 'core.settings',
): Promise<void> {
  const scope = scopeType === 'site' ? siteScope(tenant) : { scopeType: 'network' as const, networkId: tenant.network_id };
  const allowed = await runtime.authorization.allowed(actor, scope, capabilityKey, action, principalTransactionContext(tenant, principal));
  if (!allowed) throw new ForbiddenAdminError();
}

async function requireAssetCapability(
  runtime: AdminRuntime,
  actor: ReturnType<typeof actorFor>,
  tenant: TenantContext,
  principal: AuthUser,
  action: 'view' | 'upload' | 'edit' | 'delete',
): Promise<void> {
  const allowed = await runtime.authorization.allowed(actor, siteScope(tenant), 'core.assets', action, principalTransactionContext(tenant, principal));
  if (!allowed) throw new ForbiddenAdminError();
}

async function policyContext(
  runtime: AdminRuntime,
  actor: ReturnType<typeof actorFor>,
  tenant: TenantContext,
  principal: AuthUser,
  scope: ReturnType<typeof selectedScope>,
  action: 'view' | 'manage',
) {
  const allowed = await runtime.authorization.allowed(actor, scope, 'core.roles', action, principalTransactionContext(tenant, principal));
  if (!allowed) throw new ForbiddenAdminError();
  return { tenant, actor: { ...actor, siteAdmin: scope.scopeType === 'site' }, transactionContext: principalTransactionContext(tenant, principal) };
}

function actorFor(principal: AuthUser, tenant: TenantContext) {
  return {
    userId: principal.id,
    networkId: tenant.network_id,
    platformAdmin: principal.platform_admin,
    networkAdmin: principal.network_role === 'network_admin',
    siteAdmin: false,
  };
}

function commentActor(tenant: TenantContext, principal: AuthUser) {
  return { userId: principal.id, transactionContext: principalTransactionContext(tenant, principal) };
}

function siteScope(tenant: TenantContext) {
  return { scopeType: 'site' as const, networkId: tenant.network_id, siteId: tenant.site_id };
}

function settingsTenant(tenant: TenantContext, principal: AuthUser, siteAdmin: boolean, request: Request, lifetime?: RequestLifetime) {
  return {
    network_id: tenant.network_id,
    site_id: tenant.site_id,
    platform_admin: principal.platform_admin,
    network_admin: principal.network_role === 'network_admin',
    site_admin: siteAdmin,
    request_context: { ...principalTransactionContext(tenant, principal, lifetime),
      sessionTokenHash: hashToken(sessionCredential(request).trim()), signal: lifetime?.signal ?? request.signal },
  };
}

function adminPostQuery(request: Request) {
  const query = readKnownQuery(request, ['post_type', 'status', 'locale', 'search', 'limit', 'offset']);
  const postType = query.get('post_type');
  if (!postType) throw new InvalidQueryError('post_type is required.');
  const status = query.get('status') ?? undefined;
  if (status !== undefined && !['draft', 'published', 'archived'].includes(status)) throw new InvalidQueryError('status is invalid.');
  const locale = query.get('locale') ?? undefined;
  if (locale !== undefined && !/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(locale)) throw new InvalidQueryError('locale is invalid.');
  return {
    post_type: postType,
    ...(status ? { status: status as 'draft' | 'published' | 'archived' } : {}),
    ...(locale ? { locale } : {}),
    ...(query.has('search') ? { search: query.get('search') ?? '' } : {}),
    limit: integerQuery(query, 'limit', 50, 1, 200),
    offset: integerQuery(query, 'offset', 0, 0, MAXIMUM_OFFSET),
  };
}

export function adminCommentQuery(request: Request) {
  const query = readKnownQuery(request, ['post_id', 'status', 'search', 'limit', 'offset']);
  return adminCommentListInput({
    post_id: query.get('post_id') ?? undefined,
    status: query.get('status') ?? undefined,
    search: query.get('search') ?? undefined,
    limit: integerQuery(query, 'limit', 20, 1, 100),
    offset: integerQuery(query, 'offset', 0, 0, MAXIMUM_OFFSET),
  });
}

function editorOptionsQuery(request: Request) {
  const query = readKnownQuery(request, ['post_type', 'locale', 'search', 'exclude_post_id', 'limit']);
  const postType = query.get('post_type');
  if (!postType) throw new InvalidQueryError('post_type is required.');
  return {
    post_type: postType,
    ...(query.has('locale') ? { locale: query.get('locale') ?? '' } : {}),
    ...(query.has('search') ? { search: query.get('search') ?? '' } : {}),
    ...(query.has('exclude_post_id') ? { exclude_post_id: query.get('exclude_post_id') ?? '' } : {}),
    limit: integerQuery(query, 'limit', 20, 1, 50),
  };
}

export function adminTermQuery(request: Request) {
  try {
    const query = readOperationQuery('listAdminTerms', new URL(request.url).searchParams);
    validateOperationRequest('listAdminTerms', { path: {}, query }, request.signal);
    return query as import('../core/admin-content/types.ts').AdminTermListInput;
  } catch {
    request.signal.throwIfAborted();
    throw new InvalidQueryError('The request query is invalid.');
  }
}

function integerQuery(query: URLSearchParams, name: string, fallback: number, minimum: number, maximum: number): number {
  const raw = query.get(name);
  if (raw === null) return fallback;
  if (!/^(?:0|[1-9][0-9]*)$/u.test(raw)) throw new InvalidQueryError('The request query is invalid.');
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) throw new InvalidQueryError('The request query is invalid.');
  return value;
}

function assetActor(principal: AuthUser) {
  return {
    userId: principal.id,
    platformAdmin: principal.platform_admin,
    networkAdmin: principal.network_role === 'network_admin',
    siteAdmin: false,
  };
}

function networkActor(principal: AuthUser) {
  return {
    userId: principal.id,
    platformAdmin: principal.platform_admin,
    networkAdmin: principal.network_role === 'network_admin',
  };
}

function formsActor(principal: AuthUser) {
  return {
    userId: principal.id,
    platformAdmin: principal.platform_admin,
    networkAdmin: principal.network_role === 'network_admin',
    siteAdmin: false,
    networkMember: principal.network_member,
  };
}

function formsListQuery(request: Request) {
  const query = readKnownQuery(request, ['status', 'search', 'limit', 'offset']);
  const status = query.get('status') ?? undefined;
  if (status !== undefined && !['draft', 'published', 'archived'].includes(status)) throw new InvalidQueryError('status is invalid.');
  return {
    ...(status ? { status: status as 'draft' | 'published' | 'archived' } : {}),
    ...(query.has('search') ? { search: boundedSearch(query) } : {}),
    limit: integerQuery(query, 'limit', 20, 1, 100),
    offset: integerQuery(query, 'offset', 0, 0, MAXIMUM_OFFSET),
  };
}

function formsPageQuery(request: Request) {
  const query = readKnownQuery(request, ['limit', 'offset', 'search']);
  return {
    limit: integerQuery(query, 'limit', 20, 1, 100),
    offset: integerQuery(query, 'offset', 0, 0, MAXIMUM_OFFSET),
    ...(query.has('search') ? { search: boundedSearch(query) } : {}),
  };
}

function assetQuery(request: Request) {
  const query = readKnownQuery(request, ['kind', 'status', 'search', 'limit', 'offset']);
  const kind = query.get('kind') ?? undefined;
  const status = query.get('status') ?? undefined;
  if (kind !== undefined && !['all', 'image', 'file'].includes(kind)) throw new InvalidQueryError('kind is invalid.');
  if (status !== undefined && !['active', 'deleted'].includes(status)) throw new InvalidQueryError('status is invalid.');
  return {
    ...(kind ? { kind: kind as 'all' | 'image' | 'file' } : {}),
    ...(status ? { status: status as 'active' | 'deleted' } : {}),
    ...(query.has('search') ? { search: query.get('search') ?? '' } : {}),
    limit: integerQuery(query, 'limit', 50, 1, 100),
    offset: integerQuery(query, 'offset', 0, 0, MAXIMUM_OFFSET),
  };
}

function networkQuery(request: Request, allowNetwork = false, allowEligibleParent = false) {
  const names = [
    'limit', 'offset', 'search',
    ...(allowNetwork ? ['network_id'] : []),
    ...(allowEligibleParent ? ['eligible_parent_for'] : []),
  ];
  const query = readKnownQuery(request, names);
  const networkId = query.get('network_id') ?? undefined;
  if (networkId !== undefined && !/^[1-9][0-9]*$/u.test(networkId)) throw new InvalidQueryError('network_id is invalid.');
  const eligibleParentFor = query.get('eligible_parent_for') ?? undefined;
  if (eligibleParentFor !== undefined && !/^[1-9][0-9]*$/u.test(eligibleParentFor)) throw new InvalidQueryError('eligible_parent_for is invalid.');
  return {
    ...(networkId ? { network_id: networkId } : {}),
    ...(eligibleParentFor ? { eligible_parent_for: eligibleParentFor } : {}),
    ...(query.has('search') ? { search: query.get('search') ?? '' } : {}),
    limit: integerQuery(query, 'limit', 100, 1, 200),
    offset: integerQuery(query, 'offset', 0, 0, MAXIMUM_OFFSET),
  };
}

function selectedScope(request: Request, tenant: TenantContext) {
  const query = readKnownQuery(request, ['scope_type']);
  const value = query.get('scope_type');
  if (value !== 'platform' && value !== 'network' && value !== 'site') throw new InvalidQueryError('scope_type is required.');
  return scopeFromSelection(value, tenant);
}

function scopeFromSelection(scopeType: 'platform' | 'network' | 'site', tenant: TenantContext) {
  if (scopeType === 'platform') return { scopeType } as const;
  if (scopeType === 'network') return { scopeType, networkId: tenant.network_id } as const;
  return { scopeType, networkId: tenant.network_id, siteId: tenant.site_id } as const;
}

function requireScopeType(value: unknown): 'platform' | 'network' | 'site' {
  if (value !== 'platform' && value !== 'network' && value !== 'site') throw new InvalidRequestError('scope_type is required.');
  return value;
}

function lifecycleQuery<T extends { scope_type: 'platform' | 'network' | 'site'; state?: 'enabled' | 'disabled'; availability?: 'available' | 'unavailable'; search?: string; limit?: number; offset?: number }>(request: Request): T {
  const query = readKnownQuery(request, ['scope_type', 'state', 'availability', 'search', 'limit', 'offset']);
  const state = query.get('state') ?? undefined;
  const availability = query.get('availability') ?? undefined;
  if (state !== undefined && !['enabled', 'disabled'].includes(state)) throw new InvalidQueryError('state is invalid.');
  if (availability !== undefined && !['available', 'unavailable'].includes(availability)) throw new InvalidQueryError('availability is invalid.');
  return {
    scope_type: query.get('scope_type') as 'platform' | 'network' | 'site',
    ...(state ? { state: state as 'enabled' | 'disabled' } : {}),
    ...(availability ? { availability: availability as 'available' | 'unavailable' } : {}),
    ...(query.has('search') ? { search: query.get('search') ?? '' } : {}),
    limit: integerQuery(query, 'limit', 50, 1, 100),
    offset: integerQuery(query, 'offset', 0, 0, MAXIMUM_OFFSET),
  } as T;
}

function platformUserQuery(request: Request) {
  const query = readKnownQuery(request, ['search', 'limit', 'offset']);
  return {
    ...(query.has('search') ? { search: boundedSearch(query) } : {}),
    limit: integerQuery(query, 'limit', 100, 1, 200),
    offset: integerQuery(query, 'offset', 0, 0, MAXIMUM_OFFSET),
  };
}

function networkAdminUserQuery(request: Request) {
  const query = readKnownQuery(request, ['scope_type', 'search', 'limit', 'offset']);
  const scopeType = query.get('scope_type');
  if (scopeType !== null && scopeType !== 'network' && scopeType !== 'site') throw new InvalidQueryError('scope_type is invalid.');
  return {
    roleScope: (scopeType ?? 'network') as 'network' | 'site',
    ...(query.has('search') ? { search: boundedSearch(query) } : {}),
    limit: integerQuery(query, 'limit', 100, 1, 200),
    offset: integerQuery(query, 'offset', 0, 0, MAXIMUM_OFFSET),
  };
}

function boundedSearch(query: URLSearchParams): string {
  const value = query.get('search')?.trim() ?? '';
  if ([...value].length > 100) throw new InvalidQueryError('search is too long.');
  return value;
}

function membershipListQuery(request: Request, allowedStatuses: readonly string[]) {
  const query = readKnownQuery(request, ['search', 'status', 'limit', 'offset']);
  const status = query.get('status') ?? undefined;
  if (status !== undefined && !allowedStatuses.includes(status)) throw new InvalidQueryError('status is invalid.');
  return {
    search: query.has('search') ? boundedSearch(query) : '',
    ...(status ? { status } : {}),
    limit: integerQuery(query, 'limit', 20, 1, 100),
    offset: integerQuery(query, 'offset', 0, 0, MAXIMUM_OFFSET),
  };
}

function platformRoleOptionsQuery(request: Request): { scope_type: 'network' | 'site'; network_id: string; site_id?: string } {
  const query = readKnownQuery(request, ['scope_type', 'network_id', 'site_id']);
  const scopeType = query.get('scope_type');
  const networkId = query.get('network_id');
  const siteId = query.get('site_id') ?? undefined;
  if ((scopeType !== 'network' && scopeType !== 'site') || !networkId || !/^[1-9][0-9]*$/u.test(networkId)) throw new InvalidQueryError('The role scope is invalid.');
  if ((scopeType === 'site' && (!siteId || !/^[1-9][0-9]*$/u.test(siteId))) || (scopeType === 'network' && siteId !== undefined)) throw new InvalidQueryError('The role scope is invalid.');
  return { scope_type: scopeType, network_id: networkId, ...(siteId ? { site_id: siteId } : {}) };
}

function networkUserScope(request: Request): 'network' | 'site' {
  const query = readKnownQuery(request, ['scope_type']);
  const value = query.get('scope_type') ?? 'network';
  if (value !== 'network' && value !== 'site') throw new InvalidQueryError('scope_type is invalid.');
  return value;
}

function requiredRevision(request: Request): string {
  const query = readKnownQuery(request, ['revision']);
  const value = query.get('revision');
  if (!value || !/^[A-Za-z0-9_-]{43}$/u.test(value)) throw new InvalidQueryError('revision is required.');
  return value;
}

function requiredEntityTag(request: Request): string {
  const raw = request.headers.get('if-match')?.trim() ?? '';
  const revision = raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1) : raw;
  if (!/^[A-Za-z0-9_-]{43}$/u.test(revision)) throw new InvalidRequestError('If-Match is required.');
  return revision;
}

function requiredTaxonomy(request: Request): 'category' | 'tag' {
  const query = readKnownQuery(request, ['taxonomy']);
  const value = query.get('taxonomy');
  if (value !== 'category' && value !== 'tag') throw new InvalidQueryError('taxonomy is invalid.');
  return value;
}

function channelConfigurationScope(
  scope: 'platform' | 'network',
  tenant: TenantContext,
  principal: AuthUser,
): ChannelConfigurationScope {
  const platformAdmin = principal.platform_admin;
  const networkAdmin = principal.network_role === 'network_admin';
  const platformSite = scope === 'platform' && platformAdmin
    ? adminEnvironment({
        tenant,
        user: principal,
        platformUrl: configuredPlatformURL(),
        siteAdmin: false,
      }).platform_site
    : false;
  if ((scope === 'platform' && (!platformAdmin || !platformSite)) || (scope === 'network' && !platformAdmin && !networkAdmin)) {
    throw new ForbiddenAdminError();
  }
  return {
    ...(scope === 'network' ? { networkId: tenant.network_id } : {}),
    platformAdmin,
    networkAdmin,
  };
}

async function channelConfigurationInput(
  request: Request,
  rawType: string | undefined,
): Promise<import('../core/channels/index.ts').ReplaceChannelConfigurationInput> {
  const body = await readStrictJSONObject(
    request,
    ['status', 'driver_key', 'name', 'sender_identity', 'endpoint_url', 'timeout_ms', 'credential', 'revision'],
    ['status', 'driver_key', 'name', 'revision'],
  );
  if (
    (body.status !== 'enabled' && body.status !== 'disabled')
    || typeof body.driver_key !== 'string'
    || typeof body.name !== 'string'
    || typeof body.revision !== 'string'
    || (body.sender_identity !== undefined && typeof body.sender_identity !== 'string')
    || (body.endpoint_url !== undefined && typeof body.endpoint_url !== 'string')
    || (body.timeout_ms !== undefined && (!Number.isInteger(body.timeout_ms) || typeof body.timeout_ms !== 'number'))
    || (body.credential !== undefined && body.credential !== null && typeof body.credential !== 'string')
    || (typeof body.credential === 'string' && body.credential.trim().length === 0)
  ) throw new InvalidRequestError('The channel configuration is invalid.');
  return {
    type: notificationTransport(rawType),
    status: body.status,
    driverKey: body.driver_key,
    name: body.name,
    ...(body.sender_identity === undefined ? {} : { senderIdentity: body.sender_identity }),
    ...(body.endpoint_url === undefined ? {} : { endpointUrl: body.endpoint_url }),
    ...(body.timeout_ms === undefined ? {} : { timeoutMs: body.timeout_ms }),
    ...(body.credential === undefined ? {} : { credential: body.credential }),
    revision: body.revision,
  };
}

function notificationTransport(value: string | undefined): CoreNotificationTransport {
  if (value !== 'mail' && value !== 'sms' && value !== 'whatsapp' && value !== 'push') {
    throw new InvalidRequestError('The channel type is invalid.');
  }
  return value;
}

function channelRevision(request: Request): string {
  const query = readKnownQuery(request, ['revision']);
  const revision = query.get('revision');
  if (!revision || !/^[1-9][0-9]*$/u.test(revision)) {
    throw new InvalidQueryError('The channel revision is invalid.');
  }
  return revision;
}

function channelConfigurations(configurations: ChannelConfiguration[]): ApiChannelConfiguration[] {
  return configurations.map(channelConfiguration);
}

function channelConfiguration(configuration: ChannelConfiguration): ApiChannelConfiguration {
  return {
    channel_id: configuration.id,
    channel_type: configuration.type,
    source: configuration.source,
    ...(configuration.sourceNetworkId === undefined ? {} : { source_network_id: configuration.sourceNetworkId }),
    ...(configuration.sourceNetworkName === undefined ? {} : { source_network_name: configuration.sourceNetworkName }),
    status: configuration.status,
    driver_key: configuration.driverKey,
    name: configuration.name,
    ...(configuration.senderIdentity === undefined ? {} : { sender_identity: configuration.senderIdentity }),
    ...(configuration.endpointUrl === undefined ? {} : { endpoint_url: configuration.endpointUrl }),
    credential_configured: configuration.credentialConfigured,
    available: configuration.available,
    timeout_ms: configuration.timeoutMs,
    revision: configuration.revision,
    connection_providers: (configuration.connectionProviders ?? []).map((provider) => ({
      provider_key: provider.providerKey,
      driver_key: provider.driverKey,
      name: provider.name,
      artifact_kinds: [...provider.artifactKinds],
      community: provider.community,
      ...(provider.adminNotice === undefined ? {} : { admin_notice: provider.adminNotice }),
    })),
  };
}

async function assetResponse(value: Awaited<ReturnType<PublicRuntime['assets']['streamContent']>>): Promise<Response> {
  const range = value.range;
  const contentLength = range ? range.end - range.start + 1 : value.size;
  const headers = new Headers({
    'Content-Type': value.asset.mime_type,
    'Content-Disposition': contentDisposition(value.asset),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    'Accept-Ranges': 'bytes',
    'Content-Length': String(contentLength),
    ...(range ? { 'Content-Range': `bytes ${range.start}-${range.end}/${value.size}` } : {}),
  });
  return new Response(Readable.toWeb(value.stream as import('node:stream').Readable) as unknown as ReadableStream<Uint8Array>, { status: range ? 206 : 200, headers });
}

function parseAssetRange(header: string | null): { start: number; end: number } | undefined {
  if (header === null) return undefined;
  const match = /^bytes=(\d+)-(\d+)$/u.exec(header.trim());
  if (!match) throw new AssetRangeNotSatisfiableError('Asset range is unavailable.');
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) throw new AssetRangeNotSatisfiableError('Asset range is unavailable.');
  return { start, end };
}

async function readBody<T>(
  request: Request,
  keys: readonly string[],
  bodyLimit?: number,
): Promise<T> {
  return await readStrictJSONObject(request, keys, [], bodyLimit) as T;
}
