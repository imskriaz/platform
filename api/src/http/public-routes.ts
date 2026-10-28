import type { AuthUser, UpdateProfileFieldValuesInput } from '@platform/api-client';
import { createHash } from 'node:crypto';
import {
  authenticatedPrincipal,
  AuthenticationRequiredError,
  principalTransactionContext,
} from '../core/auth/principal.ts';
import type { AuthenticationServiceContract } from '../core/auth/service.ts';
import { sessionCredential } from '../core/auth/credentials.ts';
import type { FieldGroupsService } from '../core/field/service.ts';
import type { ActiveLanguagesService } from '../core/languages/service.ts';
import { LanguageCatalogInputError, LanguageCatalogNotFoundError, type LanguageCatalogService } from '../core/languages/catalog-service.ts';
import type { AccessibleNetworksService } from '../core/networks/service.ts';
import {
  InvalidNotificationInputError,
  NotificationNotFoundError,
  NotificationRevisionConflictError,
  type NotificationServiceContract,
} from '../core/notifications/index.ts';
import {
  notificationListInput,
  notificationReadAllInput,
  notificationStateInput,
} from '../core/notifications/validation.ts';
import type { PublicPostServiceContract } from '../core/posts/service.ts';
import type { BlockService } from '../core/blocks/types.ts';
import type { SettingsService } from '../core/settings/service.ts';
import { BlockNotFoundError } from '../core/blocks/index.ts';
import { readPublicPostListQuery } from '../core/posts/validation.ts';
import {
  CommentConflictError,
  CommentForbiddenError,
  CommentNotFoundError,
  InvalidCommentInputError,
  type CommentsService,
  commentReaction,
  commentUpdatesInput,
  editCommentInput,
  publicCommentListInput,
  submitCommentInput,
  subscriptionInput,
} from '../core/comments/index.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import { InvalidFieldSourceError, InvalidFieldSubmissionError } from '@platform/field';
import { requestErrorResponse } from './errors.ts';
import {
  FormAttachmentNotFoundError, FormAttachmentConflictError, FormAttachmentCapacityError, FormAttachmentUnavailableError,
  FormNotFoundError,
  FormUnavailableError,
  FormRevisionConflictError,
  FormSubmissionConflictError,
  FormSubmissionNotFoundError,
  FormReceiptUnavailableError,
  FormDraftExpiredError,
  FormDraftNotFoundError,
  FormDraftConflictError,
  FormsForbiddenError,
  FormsInactiveError,
  InvalidFormInputError,
  type FormsService,
} from '@platform/forms';
import { apiError, jsonResponse } from './response.ts';
import { InvalidRequestError, RequestBodyTooLargeError, readStrictMultipart, readStrictJSONObject } from './input.ts';
import {
  assertNoQuery,
  InvalidQueryError,
  MAXIMUM_OFFSET,
  readIntegerQuery,
  readKnownQuery,
  readPageQuery,
} from './query.ts';
import { conditionalResponse } from '../core/http/cache.ts';
import {
  InvalidMemberDirectoryInputError,
  MemberProfileNotFoundError,
  type MemberProfileService,
  ProfileValuesForbiddenError,
  ProfileValuesRevisionConflictError,
  type ProfileValuesService,
  ProfileConnectionConflictError,
  ProfileConnectionForbiddenError,
  ProfileConnectionInputError,
  ProfileConnectionNotFoundError,
  type ProfileConnectionService,
  ProfileInactiveError,
  type MemberDirectoryService,
  type ProfileActivation,
} from '../plugins/profile/index.ts';

import { AssetTooLargeError, InvalidAssetInputError, UnsupportedAssetError } from '../core/admin-assets-network/index.ts';
import { formAttachmentPolicy } from '@platform/forms/server/attachments';
import { formAttachmentResponse } from './form-attachment-response.ts';

const MAXIMUM_PAGE_SIZE = 200;

export type ProfileAuthorizer = {
  allowed(
    actor: {
      userId: string;
      networkId: string;
      platformAdmin: boolean;
      networkAdmin: boolean;
    },
    scope: { scopeType: 'site'; networkId: string; siteId: string },
    capabilityKey: 'profile.profiles',
    action: 'view' | 'edit_own' | 'edit_others',
    transactionContext: ReturnType<typeof principalTransactionContext>,
  ): Promise<boolean>;
};

export type PublicRouteServices = {
  authentication: Pick<AuthenticationServiceContract, 'session'>;
  authorization: ProfileAuthorizer;
  profileActivation: Pick<ProfileActivation, 'assertActive'>;
  profileDirectory: Pick<MemberDirectoryService, 'list'>;
  profileMember: Pick<MemberProfileService, 'get'>;
  profileValues: Pick<ProfileValuesService, 'get' | 'replace' | 'export' | 'erase' | 'source'>;
  profileConnections: Pick<ProfileConnectionService, 'list' | 'request' | 'update' | 'remove'>;
  networks: Pick<AccessibleNetworksService, 'list'>;
  fields: Pick<FieldGroupsService, 'list'>;
  posts: PublicPostServiceContract;
  languages: Pick<ActiveLanguagesService, 'list'>;
  languageCatalogs: Pick<LanguageCatalogService, 'get'>;
  notifications: NotificationServiceContract;
  forms: Pick<FormsService, 'getPublished' | 'source' | 'submit' | 'saveDraft' | 'getDraft' | 'deleteOwnDraft' | 'getReceipt' | 'uploadAttachment' | 'getAttachment' | 'discardAttachment' | 'attachmentContent'>;
  blocks: Pick<BlockService, 'types' | 'getPublic'>;
  settings: Pick<SettingsService, 'getPresentation'>;
  comments: Pick<CommentsService,
    | 'listApproved'
    | 'listApprovedUpdates'
    | 'submit'
    | 'edit'
    | 'setReaction'
    | 'setSubscription'
  >;
};

export async function routePublicOperation(
  operationId: string,
  request: Request,
  tenant: TenantContext,
  services: PublicRouteServices,
  pathParameters: Readonly<Record<string, string>> = {},
): Promise<Response> {
  try {
    const sitePrincipal = tenant.status === 'private'
      ? await authenticatedPrincipal(request, tenant, services.authentication)
      : undefined;
    switch (operationId) {
      case 'listMembers':
        return await listMembers(request, tenant, services, sitePrincipal);
      case 'getMemberProfile':
        return await getMemberProfile(request, tenant, services, sitePrincipal, pathParameters.memberId ?? '');
      case 'queryMyProfileFieldSource': {
        assertNoQuery(request);
        const principal = sitePrincipal ?? await authenticatedPrincipal(request, tenant, services.authentication);
        await services.profileActivation.assertActive({ scopeType: 'network', networkId: tenant.network_id });
        if (!await profileValuesAllowed(principal, tenant, services.authorization, 'view')) throw new ProfileValuesForbiddenError();
        const body = await readStrictJSONObject(request, ['revision', 'field_key', 'purpose', 'search', 'selected', 'occurrence_path', 'answers'], ['revision', 'field_key', 'purpose'], 300_000);
        return jsonResponse(await services.profileValues.source(tenant, profileValuesActor(principal), body as import('@platform/field').FieldSourceQueryInput, request.signal));
      }
      case 'getMyProfileFields':
        return await getMyProfileFields(request, tenant, services, sitePrincipal);
      case 'updateMyProfileFields':
        return await updateMyProfileFields(request, tenant, services, sitePrincipal);
      case 'exportMyProfileData':
        return await exportMyProfileData(request, tenant, services, sitePrincipal);
      case 'eraseMyProfileData':
        return await eraseMyProfileData(request, tenant, services, sitePrincipal);
      case 'listMyConnections':
        return await listMyConnections(request, tenant, services, sitePrincipal);
      case 'requestMemberConnection':
        return await requestMemberConnection(request, tenant, services, sitePrincipal, pathParameters.memberId ?? '');
      case 'updateMemberConnection':
        return await updateMemberConnection(request, tenant, services, sitePrincipal, pathParameters.memberId ?? '');
      case 'removeMemberConnection':
        return await removeMemberConnection(request, tenant, services, sitePrincipal, pathParameters.memberId ?? '');
      case 'listAccessibleNetworks':
        return await listAccessibleNetworks(request, tenant, services, sitePrincipal);
      case 'listFieldGroups':
        return jsonResponse(await services.fields.list(tenant, readPageQuery(request, MAXIMUM_PAGE_SIZE)));
      case 'listPosts':
        return jsonResponse(await services.posts.listPublished(tenant, readPublicPostListQuery(request)));
      case 'listPostComments': {
        const principal = sitePrincipal ?? await optionalPrincipal(request, tenant, services.authentication);
        const query = readKnownQuery(request, ['parent_comment_id', 'after_id', 'limit']);
        return jsonResponse(await services.comments.listApproved(
          tenant,
          pathParameters.postId ?? '',
          principal ? commentActor(tenant, principal) : undefined,
          publicCommentListInput({
            parent_comment_id: query.get('parent_comment_id'),
            after_id: query.get('after_id'),
            limit: readIntegerQuery(query, 'limit', 20, 1, 50),
          }),
        ));
      }
      case 'listPostCommentUpdates': {
        const principal = sitePrincipal ?? await optionalPrincipal(request, tenant, services.authentication);
        const query = readKnownQuery(request, ['updated_since', 'cursor', 'limit']);
        return jsonResponse(await services.comments.listApprovedUpdates(
          tenant,
          pathParameters.postId ?? '',
          principal ? commentActor(tenant, principal) : undefined,
          commentUpdatesInput({
            updated_since: query.get('updated_since'),
            cursor: query.get('cursor'),
            limit: readIntegerQuery(query, 'limit', 50, 1, 100),
          }),
        ));
      }
      case 'submitPostComment': {
        assertNoQuery(request);
        const principal = await authenticatedPrincipal(request, tenant, services.authentication);
        const body = await readStrictJSONObject(
          request,
          ['parent_comment_id', 'attachment_asset_id', 'body_markdown', 'idempotency_key'],
          ['parent_comment_id', 'attachment_asset_id', 'body_markdown', 'idempotency_key'],
        );
        return jsonResponse(await services.comments.submit(
          tenant,
          commentActor(tenant, principal),
          commentRoleActor(tenant, principal),
          pathParameters.postId ?? '',
          submitCommentInput(body),
        ), 201);
      }
      case 'editOwnComment': {
        assertNoQuery(request);
        const principal = await authenticatedPrincipal(request, tenant, services.authentication);
        const body = await readStrictJSONObject(
          request,
          ['attachment_asset_id', 'body_markdown', 'revision'],
          ['attachment_asset_id', 'body_markdown', 'revision'],
        );
        return jsonResponse(await services.comments.edit(
          tenant,
          commentActor(tenant, principal),
          commentRoleActor(tenant, principal),
          pathParameters.commentId ?? '',
          editCommentInput(body),
        ));
      }
      case 'setCommentReaction': {
        assertNoQuery(request);
        const principal = await authenticatedPrincipal(request, tenant, services.authentication);
        const body = await readStrictJSONObject(request, ['reaction'], ['reaction']);
        return jsonResponse(await services.comments.setReaction(
          tenant,
          commentActor(tenant, principal),
          commentRoleActor(tenant, principal),
          pathParameters.commentId ?? '',
          commentReaction(body.reaction),
        ));
      }
      case 'setCommentSubscription': {
        assertNoQuery(request);
        const principal = await authenticatedPrincipal(request, tenant, services.authentication);
        const body = await readStrictJSONObject(request, ['comment_id', 'subscribed'], ['comment_id', 'subscribed']);
        return jsonResponse(await services.comments.setSubscription(
          tenant,
          commentActor(tenant, principal),
          commentRoleActor(tenant, principal),
          pathParameters.postId ?? '',
          subscriptionInput(body),
        ));
      }
      case 'listBlockTypes':
        assertNoQuery(request);
        return jsonResponse(await services.blocks.types(tenant));
      case 'getPublicPostBlocks': {
        assertNoQuery(request);
        const tree = await services.blocks.getPublic(tenant, pathParameters.postId ?? '');
        return revisionResponse(request, tree, createHash('sha256').update(JSON.stringify(tree)).digest('base64url'), tenant);
      }
      case 'listActiveLanguages':
        assertNoQuery(request);
        return jsonResponse(await services.languages.list(tenant));
      case 'getLanguageCatalog': {
        const query = readKnownQuery(request, ['text_domain']);
        return jsonResponse(await services.languageCatalogs.get(tenant, pathParameters.locale ?? '', query.get('text_domain') ?? undefined));
      }
      case 'getSitePresentation': {
        assertNoQuery(request);
        const presentation = await services.settings.getPresentation({ network_id: tenant.network_id, site_id: tenant.site_id });
        return revisionResponse(request, presentation, publicPresentationRevision(presentation), tenant);
      }
      case 'listNotifications': {
        const principal = await authenticatedPrincipal(request, tenant, services.authentication);
        return jsonResponse(await services.notifications.list(
          tenant,
          principal,
          readNotificationListQuery(request),
        ));
      }
      case 'uploadFormAttachment': {
        assertNoQuery(request);
        const principal = await authenticatedPrincipal(request, tenant, services.authentication);
        const form = await readStrictMultipart(request, ['file', 'revision', 'field_key', 'occurrence_path'], ['file', 'revision', 'field_key', 'occurrence_path'], formAttachmentPolicy.maximumFileBytes + 16 * 1024);
        const file = form.get('file'), revision = form.get('revision'), fieldKey = form.get('field_key'), path = form.get('occurrence_path');
        if (!(file instanceof File) || !file.name || !file.size || typeof revision !== 'string' || typeof fieldKey !== 'string' || typeof path !== 'string' || revision.length !== 43 || fieldKey.length > 100 || path.length > 160) throw new InvalidRequestError();
        if (file.size > formAttachmentPolicy.maximumFileBytes) throw new AssetTooLargeError();
        let occurrence: unknown;
        try { occurrence = JSON.parse(path); } catch { throw new InvalidRequestError(); }
        if (!Array.isArray(occurrence) || occurrence.length > 4 || occurrence.some((part) => typeof part !== 'string')) throw new InvalidRequestError();
        const content = Buffer.from(await file.arrayBuffer());
        request.signal.throwIfAborted();
        return jsonResponse(await services.forms.uploadAttachment(tenant, formsActor(principal), pathParameters.formId ?? '', pathParameters.attachmentId ?? '', {
          revision, field_key: fieldKey, occurrence_path: occurrence, file_name: file.name, declared_type: file.type, content,
        }, request.signal), 201);
      }
      case 'getFormAttachment':
      case 'discardFormAttachment':
      case 'getFormAttachmentContent': {
        assertNoQuery(request);
        const principal = await authenticatedPrincipal(request, tenant, services.authentication);
        const actor = formsActor(principal), formId = pathParameters.formId ?? '', id = pathParameters.attachmentId ?? '';
        if (operationId === 'getFormAttachment') return jsonResponse(await services.forms.getAttachment(tenant, actor, formId, id));
        if (operationId === 'getFormAttachmentContent') return formAttachmentResponse(await services.forms.attachmentContent(tenant, actor, formId, id));
        await services.forms.discardAttachment(tenant, actor, formId, id);
        return new Response(null, { status: 204 });
      }
      case 'queryFormFieldSource': {
        assertNoQuery(request);
        const principal = await authenticatedPrincipal(request, tenant, services.authentication);
        const body = await readStrictJSONObject(request, ['revision', 'field_key', 'purpose', 'search', 'selected', 'occurrence_path', 'answers'], ['revision', 'field_key', 'purpose'], 300_000);
        return jsonResponse(await services.forms.source(tenant, formsActor(principal), pathParameters.formId ?? '', body as import('@platform/field').FieldSourceQueryInput, request.signal, request.headers.get('x-form-draft-token') ?? undefined));
      }
      case 'getPublishedForm': {
        assertNoQuery(request);
        const principal = await authenticatedPrincipal(request, tenant, services.authentication);
        return jsonResponse(await services.forms.getPublished(
          tenant,
          formsActor(principal),
          pathParameters.formId ?? '',
        ));
      }
      case 'submitForm': {
        assertNoQuery(request);
        const principal = await authenticatedPrincipal(request, tenant, services.authentication);
        const body = await readStrictJSONObject(request, ['revision', 'answers', 'honeypot'], ['revision', 'answers'], 300_000);
        const receipt = await services.forms.submit(
          tenant,
          formsActor(principal),
          pathParameters.formId ?? '',
          request.headers.get('idempotency-key'),
          body,
          request.headers.get('x-form-draft-token') ?? undefined,
          request.headers.get('x-form-draft-version') ?? undefined,
        );
        return jsonResponse(receipt, receipt.replayed ? 200 : 201);
      }
      case 'getFormReceipt': {
        assertNoQuery(request);
        const principal = await authenticatedPrincipal(request, tenant, services.authentication);
        return jsonResponse(await services.forms.getReceipt(tenant, formsActor(principal), pathParameters.formId ?? '', pathParameters.submissionKey));
      }
      case 'saveFormDraft': {
        assertNoQuery(request);
        const principal = await authenticatedPrincipal(request, tenant, services.authentication);
        const body = await readStrictJSONObject(request, ['revision', 'answers'], ['revision', 'answers'], 300_000);
        return jsonResponse(await services.forms.saveDraft(
          tenant,
          formsActor(principal),
          pathParameters.formId ?? '',
          request.headers.get('x-form-draft-token') ?? undefined,
          body,
          request.headers.get('x-form-draft-version') ?? '',
        ));
      }
      case 'getFormDraft': {
        assertNoQuery(request);
        const principal = await authenticatedPrincipal(request, tenant, services.authentication);
        return jsonResponse(await services.forms.getDraft(
          tenant,
          formsActor(principal),
          pathParameters.formId ?? '',
          request.headers.get('x-form-draft-token'),
        ));
      }
      case 'deleteOwnFormDraft': {
        assertNoQuery(request);
        const principal = await authenticatedPrincipal(request, tenant, services.authentication);
        await services.forms.deleteOwnDraft(tenant, formsActor(principal), pathParameters.formId ?? '', request.headers.get('x-form-draft-token'), request.headers.get('x-form-draft-version'));
        return new Response(null, { status: 204 });
      }
      case 'updateNotificationState': {
        const principal = await authenticatedPrincipal(request, tenant, services.authentication);
        const body = await readStrictJSONObject(request, ['status', 'revision'], ['status', 'revision']);
        return jsonResponse(await services.notifications.updateState(
          tenant,
          principal,
          pathParameters.notificationId ?? '',
          notificationStateInput(body),
        ));
      }
      case 'markAllNotificationsRead': {
        const principal = await authenticatedPrincipal(request, tenant, services.authentication);
        const body = await readStrictJSONObject(request, ['through_id'], ['through_id']);
        return jsonResponse(await services.notifications.markAllRead(
          tenant,
          principal,
          notificationReadAllInput(body),
        ));
      }
      default:
        return apiError(404, 'resource_not_found', 'The requested resource was not found.');
    }
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError || error instanceof AssetTooLargeError) return apiError(413, 'form_attachment_too_large', 'The file is too large.');
    if (error instanceof InvalidAssetInputError) return apiError(400, 'invalid_request', 'Check the file and try again.');
    if (error instanceof UnsupportedAssetError) return apiError(415, 'form_attachment_type_unsupported', 'This file type is not supported.');
    if (error instanceof FormAttachmentNotFoundError) return apiError(404, 'form_attachment_not_found', 'This file is not available.');
    if (error instanceof FormAttachmentConflictError) return apiError(409, 'form_attachment_conflict', 'This upload command conflicts with an existing file.');
    if (error instanceof FormAttachmentCapacityError) return apiError(409, 'form_attachment_capacity', 'Your file storage limit has been reached.');
    if (error instanceof FormAttachmentUnavailableError) return apiError(503, 'form_attachment_unavailable', 'File storage is temporarily unavailable.');
    if (
      error instanceof InvalidQueryError
      || error instanceof InvalidRequestError
      || error instanceof InvalidMemberDirectoryInputError
      || error instanceof InvalidNotificationInputError
      || error instanceof InvalidCommentInputError
    ) {
      return apiError(400, 'invalid_request', 'Check the request and try again.');
    }
    if (error instanceof AuthenticationRequiredError) {
      return apiError(401, 'authentication_required', 'Sign in to continue.');
    }
    if (error instanceof ProfileInactiveError) {
      return apiError(404, 'profile_not_found', 'Member profiles are not available for this Network.');
    }
    if (error instanceof MemberProfileNotFoundError) {
      return apiError(404, 'member_not_found', 'This member profile is not available.');
    }
    if (error instanceof ProfileValuesRevisionConflictError) {
      return apiError(409, 'profile_changed', 'Your Profile changed. Refresh and try again.');
    }
    if (error instanceof ProfileValuesForbiddenError) {
      return apiError(403, 'profile_field_forbidden', 'You do not have access to edit these Profile fields.');
    }
    if (error instanceof ProfileConnectionNotFoundError) return apiError(404, 'connection_not_found', 'This connection is not available.');
    if (error instanceof ProfileConnectionForbiddenError) return apiError(403, 'connection_forbidden', 'You do not have access to this connection.');
    if (error instanceof ProfileConnectionInputError) return apiError(400, 'invalid_request', 'Check the request and try again.');
    if (error instanceof ProfileConnectionConflictError) return apiError(409, 'connection_changed', 'This connection changed. Refresh and try again.');
    if (error instanceof CommentNotFoundError) {
      return apiError(404, 'comment_not_found', 'This conversation is not available.');
    }
    if (error instanceof CommentForbiddenError) {
      return apiError(403, 'comment_action_forbidden', 'You do not have access to this comment action.');
    }
    if (error instanceof CommentConflictError) {
      return apiError(409, 'comment_changed', 'This comment changed. Refresh and try again.');
    }
    if (error instanceof FormsInactiveError || error instanceof FormNotFoundError || error instanceof FormDraftNotFoundError || error instanceof FormDraftExpiredError || error instanceof FormSubmissionNotFoundError) {
      return apiError(404, 'form_not_found', 'This form is not available.');
    }
    if (error instanceof FormsForbiddenError) {
      return apiError(403, 'form_access_required', 'You do not have access to this form.');
    }
    if (error instanceof FormReceiptUnavailableError) {
      return apiError(409, 'form_receipt_unavailable', 'This response has no recoverable confirmation receipt.');
    }
    if (error instanceof FormUnavailableError) return apiError(409, 'form_unavailable', error.reason);
    if (error instanceof FormRevisionConflictError || error instanceof FormSubmissionConflictError || error instanceof FormDraftConflictError) {
      return apiError(409, 'form_changed', 'This form changed. Refresh and try again.');
    }
    if (error instanceof InvalidFieldSubmissionError) {
      return apiError(422, 'form_answers_invalid', 'Check the highlighted answers and try again.');
    }
    if (error instanceof InvalidFieldSourceError) return apiError(422, 'field_source_unavailable', 'This field source changed or is unavailable. Review its settings or retry.');
    if (error instanceof InvalidFormInputError) {
      return apiError(400, 'invalid_request', 'Check the request and try again.');
    }
    if (error instanceof BlockNotFoundError) return apiError(404, 'post_not_found', 'This content is not available.');
    if (error instanceof LanguageCatalogInputError) return apiError(400, 'language_catalog_invalid', 'The request is invalid.');
    if (error instanceof LanguageCatalogNotFoundError) return apiError(404, 'language_catalog_not_found', 'This Language is not available.');
    if (error instanceof NotificationNotFoundError) {
      return apiError(404, 'notification_not_found', 'This notification is no longer available.');
    }
    if (error instanceof NotificationRevisionConflictError) {
      return apiError(409, 'notification_changed', 'This notification changed. Refresh and try again.');
    }
    const shared = requestErrorResponse(error);
    if (shared) return shared;
    console.error(`Public API operation ${operationId} failed.`);
    return unavailable(operationId);
  }
}

export function publicPresentationRevision(
  presentation: Readonly<Record<string, unknown> & { revision: string; active_plugin_keys: readonly string[] }>,
): string {
  const projected = { ...presentation, active_plugin_keys: [...presentation.active_plugin_keys].sort() };
  return createHash('sha256')
    .update(JSON.stringify(projected))
    .digest('base64url');
}

function revisionResponse(request: Request, value: unknown, revision: string, tenant: TenantContext): Response {
  return conditionalResponse(request, jsonResponse(value), revision, {
    maxAgeSeconds: 0,
    shared: tenant.status === 'public',
  });
}

async function optionalPrincipal(
  request: Request,
  tenant: TenantContext,
  authentication: Pick<AuthenticationServiceContract, 'session'>,
): Promise<AuthUser | undefined> {
  const credential = sessionCredential(request);
  if (!credential) return undefined;
  const session = await authentication.session(tenant, credential);
  return session.authenticated ? session.user : undefined;
}

function commentActor(tenant: TenantContext, principal: AuthUser) {
  return { userId: principal.id, transactionContext: principalTransactionContext(tenant, principal) };
}

function commentRoleActor(tenant: TenantContext, principal: AuthUser) {
  return {
    userId: principal.id,
    networkId: tenant.network_id,
    platformAdmin: principal.platform_admin,
    networkAdmin: principal.network_role === 'network_admin',
    siteAdmin: false,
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

function profileValuesActor(principal: AuthUser) {
  return {
    userId: principal.id,
    platformAdmin: principal.platform_admin,
    networkAdmin: principal.network_role === 'network_admin',
    siteAdmin: false,
  };
}

function readNotificationListQuery(request: Request) {
  const query = readKnownQuery(request, ['status', 'before_id', 'limit']);
  return notificationListInput(
    query.get('status'),
    query.get('before_id'),
    readIntegerQuery(query, 'limit', 20, 1, 100),
  );
}

async function listMembers(
  request: Request,
  tenant: TenantContext,
  services: PublicRouteServices,
  sitePrincipal?: AuthUser,
): Promise<Response> {
  const principal = sitePrincipal ?? await authenticatedPrincipal(request, tenant, services.authentication);
  await services.profileActivation.assertActive({ scopeType: 'network', networkId: tenant.network_id });
  if (!await profileDirectoryAllowed(principal, tenant, services.authorization)) {
    return apiError(403, 'capability_required', 'You do not have access to this feature.');
  }
  const query = readKnownQuery(request, ['limit', 'offset', 'search']);
  return jsonResponse(await services.profileDirectory.list(tenant, {
    userId: principal.id,
    platformAdmin: principal.platform_admin,
  }, {
    limit: readIntegerQuery(query, 'limit', 100, 1, MAXIMUM_PAGE_SIZE),
    offset: readIntegerQuery(query, 'offset', 0, 0, MAXIMUM_OFFSET),
    ...(query.has('search') ? { search: query.get('search') ?? '' } : {}),
  }));
}

async function getMemberProfile(
  request: Request,
  tenant: TenantContext,
  services: PublicRouteServices,
  sitePrincipal: AuthUser | undefined,
  memberId: string,
): Promise<Response> {
  assertNoQuery(request);
  const principal = sitePrincipal ?? await authenticatedPrincipal(request, tenant, services.authentication);
  await services.profileActivation.assertActive({ scopeType: 'network', networkId: tenant.network_id });
  if (!await profileDirectoryAllowed(principal, tenant, services.authorization)) {
    return apiError(403, 'capability_required', 'You do not have access to this feature.');
  }
  return jsonResponse(await services.profileMember.get(tenant, {
    userId: principal.id,
    platformAdmin: principal.platform_admin,
    networkAdmin: principal.network_role === 'network_admin',
    siteAdmin: false,
  }, memberId));
}

async function getMyProfileFields(
  request: Request,
  tenant: TenantContext,
  services: PublicRouteServices,
  sitePrincipal?: AuthUser,
): Promise<Response> {
  assertNoQuery(request);
  const principal = sitePrincipal ?? await authenticatedPrincipal(request, tenant, services.authentication);
  await services.profileActivation.assertActive({ scopeType: 'network', networkId: tenant.network_id });
  if (!await profileValuesAllowed(principal, tenant, services.authorization, 'view')) {
    throw new ProfileValuesForbiddenError();
  }
  return jsonResponse(await services.profileValues.get(tenant, profileValuesActor(principal)));
}

async function updateMyProfileFields(
  request: Request,
  tenant: TenantContext,
  services: PublicRouteServices,
  sitePrincipal?: AuthUser,
): Promise<Response> {
  assertNoQuery(request);
  const principal = sitePrincipal ?? await authenticatedPrincipal(request, tenant, services.authentication);
  await services.profileActivation.assertActive({ scopeType: 'network', networkId: tenant.network_id });
  if (!await profileValuesAllowed(principal, tenant, services.authorization, 'edit_own')) {
    throw new ProfileValuesForbiddenError();
  }
  const body = await readStrictJSONObject(request, ['revision', 'answers'], ['revision', 'answers'], 300_000);
  return jsonResponse(await services.profileValues.replace(
    tenant,
    profileValuesActor(principal),
    body as UpdateProfileFieldValuesInput,
  ));
}

async function exportMyProfileData(
  request: Request,
  tenant: TenantContext,
  services: PublicRouteServices,
  sitePrincipal?: AuthUser,
): Promise<Response> {
  assertNoQuery(request);
  const principal = sitePrincipal ?? await authenticatedPrincipal(request, tenant, services.authentication);
  await services.profileActivation.assertActive({ scopeType: 'network', networkId: tenant.network_id });
  if (!await profileValuesAllowed(principal, tenant, services.authorization, 'view')) throw new ProfileValuesForbiddenError();
  return jsonResponse(await services.profileValues.export(tenant, profileValuesActor(principal)));
}

async function eraseMyProfileData(
  request: Request,
  tenant: TenantContext,
  services: PublicRouteServices,
  sitePrincipal?: AuthUser,
): Promise<Response> {
  assertNoQuery(request);
  const principal = sitePrincipal ?? await authenticatedPrincipal(request, tenant, services.authentication);
  await services.profileActivation.assertActive({ scopeType: 'network', networkId: tenant.network_id });
  if (!await profileValuesAllowed(principal, tenant, services.authorization, 'edit_own')) throw new ProfileValuesForbiddenError();
  const body = await readStrictJSONObject(request, ['revision'], ['revision'], 4_000);
  return jsonResponse(await services.profileValues.erase(tenant, profileValuesActor(principal), String(body.revision)));
}

async function listMyConnections(request: Request, tenant: TenantContext, services: PublicRouteServices, sitePrincipal?: AuthUser): Promise<Response> {
  const principal = sitePrincipal ?? await authenticatedPrincipal(request, tenant, services.authentication);
  await services.profileActivation.assertActive({ scopeType: 'network', networkId: tenant.network_id });
  if (!await profileValuesAllowed(principal, tenant, services.authorization, 'view')) throw new ProfileConnectionForbiddenError();
  const query = readKnownQuery(request, ['status', 'limit', 'offset']);
  const rawStatus = query.get('status');
  if (rawStatus !== null && !['pending', 'accepted', 'declined', 'removed'].includes(rawStatus)) throw new InvalidQueryError('The request query is invalid.');
  return jsonResponse(await services.profileConnections.list(tenant, profileValuesActor(principal), {
    status: rawStatus as 'pending' | 'accepted' | 'declined' | 'removed' | undefined,
    limit: readIntegerQuery(query, 'limit', 30, 1, 100),
    offset: readIntegerQuery(query, 'offset', 0, 0, MAXIMUM_OFFSET),
  }));
}

async function requestMemberConnection(request: Request, tenant: TenantContext, services: PublicRouteServices, sitePrincipal: AuthUser | undefined, memberId: string): Promise<Response> {
  assertNoQuery(request);
  const principal = sitePrincipal ?? await authenticatedPrincipal(request, tenant, services.authentication);
  await services.profileActivation.assertActive({ scopeType: 'network', networkId: tenant.network_id });
  if (!await profileValuesAllowed(principal, tenant, services.authorization, 'edit_own')) throw new ProfileConnectionForbiddenError();
  const body = await readStrictJSONObject(request, ['idempotency_key'], ['idempotency_key'], 4_000);
  return jsonResponse(await services.profileConnections.request(tenant, profileValuesActor(principal), memberId, String(body.idempotency_key)));
}

async function updateMemberConnection(request: Request, tenant: TenantContext, services: PublicRouteServices, sitePrincipal: AuthUser | undefined, memberId: string): Promise<Response> {
  assertNoQuery(request);
  const principal = sitePrincipal ?? await authenticatedPrincipal(request, tenant, services.authentication);
  await services.profileActivation.assertActive({ scopeType: 'network', networkId: tenant.network_id });
  if (!await profileValuesAllowed(principal, tenant, services.authorization, 'edit_own')) throw new ProfileConnectionForbiddenError();
  const body = await readStrictJSONObject(request, ['revision', 'status'], ['revision', 'status'], 4_000);
  return jsonResponse(await services.profileConnections.update(tenant, profileValuesActor(principal), memberId, body as { revision: string; status: 'accepted' | 'declined' }));
}

async function removeMemberConnection(request: Request, tenant: TenantContext, services: PublicRouteServices, sitePrincipal: AuthUser | undefined, memberId: string): Promise<Response> {
  assertNoQuery(request);
  const principal = sitePrincipal ?? await authenticatedPrincipal(request, tenant, services.authentication);
  await services.profileActivation.assertActive({ scopeType: 'network', networkId: tenant.network_id });
  if (!await profileValuesAllowed(principal, tenant, services.authorization, 'edit_own')) throw new ProfileConnectionForbiddenError();
  const body = await readStrictJSONObject(request, ['revision'], ['revision'], 4_000);
  return jsonResponse(await services.profileConnections.remove(tenant, profileValuesActor(principal), memberId, String(body.revision)));
}

async function listAccessibleNetworks(
  request: Request,
  tenant: TenantContext,
  services: PublicRouteServices,
  sitePrincipal?: AuthUser,
): Promise<Response> {
  const principal = sitePrincipal ?? await authenticatedPrincipal(request, tenant, services.authentication);
  return jsonResponse(await services.networks.list(tenant, {
    userId: principal.id,
    platformAdmin: principal.platform_admin,
  }, readPageQuery(request, MAXIMUM_PAGE_SIZE)));
}

function profileDirectoryAllowed(
  principal: AuthUser,
  tenant: TenantContext,
  authorization: ProfileAuthorizer,
): Promise<boolean> {
  return authorization.allowed({
    userId: principal.id,
    networkId: tenant.network_id,
    platformAdmin: principal.platform_admin,
    networkAdmin: principal.network_role === 'network_admin',
  }, {
    scopeType: 'site',
    networkId: tenant.network_id,
    siteId: tenant.site_id,
  }, 'profile.profiles', 'view', principalTransactionContext(tenant, principal));
}

function profileValuesAllowed(
  principal: AuthUser,
  tenant: TenantContext,
  authorization: ProfileAuthorizer,
  action: 'view' | 'edit_own',
): Promise<boolean> {
  return authorization.allowed({
    userId: principal.id,
    networkId: tenant.network_id,
    platformAdmin: principal.platform_admin,
    networkAdmin: principal.network_role === 'network_admin',
  }, {
    scopeType: 'site',
    networkId: tenant.network_id,
    siteId: tenant.site_id,
  }, 'profile.profiles', action, principalTransactionContext(tenant, principal));
}

function unavailable(operationId: string): Response {
  switch (operationId) {
    case 'listMembers':
      return apiError(503, 'members_unavailable', 'Members are temporarily unavailable.');
    case 'getMemberProfile':
      return apiError(503, 'member_profile_unavailable', 'Member profiles are temporarily unavailable.');
    case 'getMyProfileFields':
    case 'queryMyProfileFieldSource':
    case 'updateMyProfileFields':
    case 'exportMyProfileData':
    case 'eraseMyProfileData':
    case 'listMyConnections':
    case 'requestMemberConnection':
    case 'updateMemberConnection':
    case 'removeMemberConnection':
      return apiError(503, 'profile_fields_unavailable', 'Profile fields are temporarily unavailable.');
    case 'listAccessibleNetworks':
      return apiError(503, 'networks_unavailable', 'Networks are temporarily unavailable.');
    case 'listFieldGroups':
      return apiError(503, 'fields_unavailable', 'Fields are temporarily unavailable.');
    case 'listPosts':
      return apiError(503, 'posts_unavailable', 'Content is temporarily unavailable.');
    case 'listPostComments':
    case 'listPostCommentUpdates':
    case 'submitPostComment':
    case 'editOwnComment':
    case 'setCommentReaction':
    case 'setCommentSubscription':
      return apiError(503, 'comments_unavailable', 'Comments are temporarily unavailable.');
    case 'listActiveLanguages':
    case 'getLanguageCatalog':
      return apiError(503, 'languages_unavailable', 'Language choices are temporarily unavailable.');
    case 'listNotifications':
    case 'updateNotificationState':
    case 'markAllNotificationsRead':
      return apiError(503, 'notifications_unavailable', 'Notifications are temporarily unavailable.');
    case 'uploadFormAttachment':
    case 'getFormAttachment':
    case 'discardFormAttachment':
    case 'getFormAttachmentContent':
    case 'getPublishedForm':
    case 'submitForm':
    case 'saveFormDraft':
    case 'getFormDraft':
    case 'queryFormFieldSource':
    case 'deleteOwnFormDraft':
    case 'getFormReceipt':
      return apiError(503, 'forms_unavailable', 'Forms are temporarily unavailable.');
    default:
      return apiError(503, 'service_unavailable', 'The service is temporarily unavailable.');
  }
}
