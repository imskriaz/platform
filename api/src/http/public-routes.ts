import type { AuthUser } from '@alumnicommons/api-client';
import {
  authenticatedPrincipal,
  AuthenticationRequiredError,
  principalTransactionContext,
} from '../core/auth/principal.ts';
import type { AuthenticationServiceContract } from '../core/auth/service.ts';
import type { FieldGroupsService } from '../core/fields/service.ts';
import type { ActiveLanguagesService } from '../core/languages/service.ts';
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
import { readPublicPostListQuery } from '../core/posts/validation.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import type { UserDirectoryService } from '../core/users/service.ts';
import { apiError, jsonResponse } from './response.ts';
import { InvalidRequestError, readStrictJSONObject } from './input.ts';
import {
  assertNoQuery,
  InvalidQueryError,
  readIntegerQuery,
  readKnownQuery,
  readPageQuery,
} from './query.ts';

const MAXIMUM_PAGE_SIZE = 200;

export type DirectoryAuthorizer = {
  allowed(
    actor: {
      userId: string;
      networkId: string;
      platformAdmin: boolean;
      networkAdmin: boolean;
    },
    scope: { scopeType: 'site'; networkId: string; siteId: string },
    capabilityKey: 'core.directory',
    action: 'view',
    transactionContext: ReturnType<typeof principalTransactionContext>,
  ): Promise<boolean>;
};

export type PublicRouteServices = {
  authentication: Pick<AuthenticationServiceContract, 'session'>;
  authorization: DirectoryAuthorizer;
  users: Pick<UserDirectoryService, 'list'>;
  networks: Pick<AccessibleNetworksService, 'list'>;
  fields: Pick<FieldGroupsService, 'list'>;
  posts: PublicPostServiceContract;
  languages: Pick<ActiveLanguagesService, 'list'>;
  notifications: NotificationServiceContract;
};

export async function routePublicOperation(
  operationId: string,
  request: Request,
  tenant: TenantContext,
  services: PublicRouteServices,
  pathParameters: Readonly<Record<string, string>> = {},
): Promise<Response> {
  try {
    switch (operationId) {
      case 'listUsers':
        return await listUsers(request, tenant, services);
      case 'listAccessibleNetworks':
        return await listAccessibleNetworks(request, tenant, services);
      case 'listFieldGroups':
        return jsonResponse(await services.fields.list(tenant, readPageQuery(request, MAXIMUM_PAGE_SIZE)));
      case 'listPosts':
        return jsonResponse(await services.posts.listPublished(tenant, readPublicPostListQuery(request)));
      case 'listActiveLanguages':
        assertNoQuery(request);
        return jsonResponse(await services.languages.list(tenant));
      case 'listNotifications': {
        const principal = await authenticatedPrincipal(request, tenant, services.authentication);
        return jsonResponse(await services.notifications.list(
          tenant,
          principal,
          readNotificationListQuery(request),
        ));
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
    if (
      error instanceof InvalidQueryError
      || error instanceof InvalidRequestError
      || error instanceof InvalidNotificationInputError
    ) {
      return apiError(400, 'invalid_request', 'Check the request and try again.');
    }
    if (error instanceof AuthenticationRequiredError) {
      return apiError(401, 'authentication_required', 'Sign in to continue.');
    }
    if (error instanceof NotificationNotFoundError) {
      return apiError(404, 'notification_not_found', 'This notification is no longer available.');
    }
    if (error instanceof NotificationRevisionConflictError) {
      return apiError(409, 'notification_changed', 'This notification changed. Refresh and try again.');
    }
    console.error(`Public API operation ${operationId} failed.`, error);
    return unavailable(operationId);
  }
}

function readNotificationListQuery(request: Request) {
  const query = readKnownQuery(request, ['status', 'before_id', 'limit']);
  return notificationListInput(
    query.get('status'),
    query.get('before_id'),
    readIntegerQuery(query, 'limit', 20, 1, 100),
  );
}

async function listUsers(
  request: Request,
  tenant: TenantContext,
  services: PublicRouteServices,
): Promise<Response> {
  const principal = await authenticatedPrincipal(request, tenant, services.authentication);
  if (!await directoryAllowed(principal, tenant, services.authorization)) {
    return apiError(403, 'capability_required', 'You do not have access to this feature.');
  }
  return jsonResponse(await services.users.list(tenant, {
    userId: principal.id,
    platformAdmin: principal.platform_admin,
  }, readPageQuery(request, MAXIMUM_PAGE_SIZE)));
}

async function listAccessibleNetworks(
  request: Request,
  tenant: TenantContext,
  services: PublicRouteServices,
): Promise<Response> {
  const principal = await authenticatedPrincipal(request, tenant, services.authentication);
  return jsonResponse(await services.networks.list(tenant, {
    userId: principal.id,
    platformAdmin: principal.platform_admin,
  }, readPageQuery(request, MAXIMUM_PAGE_SIZE)));
}

function directoryAllowed(
  principal: AuthUser,
  tenant: TenantContext,
  authorization: DirectoryAuthorizer,
): Promise<boolean> {
  return authorization.allowed({
    userId: principal.id,
    networkId: tenant.network_id,
    platformAdmin: principal.platform_admin,
    networkAdmin: principal.network_role === 'administrator',
  }, {
    scopeType: 'site',
    networkId: tenant.network_id,
    siteId: tenant.site_id,
  }, 'core.directory', 'view', principalTransactionContext(tenant, principal));
}

function unavailable(operationId: string): Response {
  switch (operationId) {
    case 'listUsers':
      return apiError(503, 'users_unavailable', 'Users are temporarily unavailable.');
    case 'listAccessibleNetworks':
      return apiError(503, 'networks_unavailable', 'Networks are temporarily unavailable.');
    case 'listFieldGroups':
      return apiError(503, 'fields_unavailable', 'Fields are temporarily unavailable.');
    case 'listPosts':
      return apiError(503, 'posts_unavailable', 'Content is temporarily unavailable.');
    case 'listActiveLanguages':
      return apiError(503, 'packages_unavailable', 'Language choices are temporarily unavailable.');
    case 'listNotifications':
    case 'updateNotificationState':
    case 'markAllNotificationsRead':
      return apiError(503, 'notifications_unavailable', 'Notifications are temporarily unavailable.');
    default:
      return apiError(503, 'service_unavailable', 'The service is temporarily unavailable.');
  }
}
