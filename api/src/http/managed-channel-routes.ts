import type { AuthUser } from '@platform/api-client';
import {
  ManagedChannelConnectionError,
  type ManagedChannelConnectionScope,
  type ManagedChannelConnectionStatus,
} from '@platform/notification-contracts';
import { authenticatedPrincipal, AuthenticationRequiredError } from '../core/auth/principal.ts';
import { NotificationDriverUnavailableError } from '../core/channels/errors.ts';
import { normalizeManagedConnectionStatus } from '../core/channels/connection-status.ts';
import type { PublicRuntime } from '../core/public-runtime.ts';
import type { AuthenticationServiceContract } from '../core/auth/service.ts';
import { configuredPlatformURL } from '../core/platform/readiness.ts';
import { adminEnvironment } from '../core/settings/environment.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import { InvalidRequestError, readStrictJSONObject } from './input.ts';
import { assertNoQuery, InvalidQueryError, readKnownQuery } from './query.ts';
import { apiError, jsonResponse } from './response.ts';

type ManagedChannelRuntime = Omit<PublicRuntime, 'authentication'> & {
  authentication: Pick<AuthenticationServiceContract, 'session'>;
};

export async function routeManagedChannelConnectionOperation(
  operationId: string,
  request: Request,
  tenant: TenantContext,
  pathParameters: Readonly<Record<string, string>>,
  runtime: ManagedChannelRuntime,
): Promise<Response> {
  try {
    const principal = await authenticatedPrincipal(request, tenant, runtime.authentication);
    const scope = connectionScope(operationId, tenant, principal);
    const channelId = boundedIdentifier(pathParameters.channelId);
    const providerKey = boundedProviderKey(pathParameters.providerKey);
    const providerScope: ManagedChannelConnectionScope = { channelId, ...scope, requesterUserId: principal.id, signal: request.signal };
    if (operationId.startsWith('recover')) {
      assertNoQuery(request);
      await readStrictJSONObject(request, [], [], 64);
      const status = normalizeManagedConnectionStatus(await runtime.channelConnections.recover(providerKey, providerScope));
      return privateJSONResponse(startResult(status, providerScope));
    }
    const channel = (await runtime.channelConfigurations.list(scope)).find((item) => item.id === channelId);
    if (!channel) throw new ManagedChannelConnectionError('revision_conflict');
    const provider = runtime.channelConnections.resolve(
      providerKey,
      channel.type,
      scope.networkId === undefined ? 'platform' : 'network',
    );

    if (operationId.startsWith('get')) {
      assertNoQuery(request);
      const status = normalizeManagedConnectionStatus(await provider.status(providerScope));
      if (status.channelId !== channelId) throw new ManagedChannelConnectionError('unavailable');
      return privateJSONResponse(safeStatus(status, providerScope));
    }
    if (operationId.startsWith('start')) {
      assertNoQuery(request);
      const input = await startInput(request);
      if (!provider.artifactKinds.includes(input.artifactKind)) throw new InvalidRequestError();
      const status = normalizeManagedConnectionStatus(await provider.start(providerScope, input));
      if (status.status === 'awaiting_artifact' && status.artifactKind !== input.artifactKind) {
        throw new ManagedChannelConnectionError('unavailable');
      }
      return privateJSONResponse(startResult(status, providerScope));
    }
    if (operationId.startsWith('disconnect')) {
      const status = normalizeManagedConnectionStatus(await provider.disconnect(providerScope, disconnectRevision(request)));
      if (status.channelId !== channelId) throw new ManagedChannelConnectionError('unavailable');
      return privateJSONResponse(disconnectResult(status, providerScope));
    }
    return apiError(404, 'resource_not_found', 'The requested resource was not found.');
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) {
      return apiError(401, 'authentication_required', 'Sign in to continue.');
    }
    if (error instanceof CapabilityRequiredError) {
      return apiError(403, 'capability_required', 'You do not have access to this feature.');
    }
    if (error instanceof InvalidRequestError || error instanceof InvalidQueryError) {
      return apiError(400, 'managed_connection_invalid_request', 'Check the connection details and try again.');
    }
    if (error instanceof ManagedChannelConnectionError) return connectionError(error);
    if (error instanceof NotificationDriverUnavailableError) {
      return apiError(503, 'managed_connection_unavailable', 'This connection provider is unavailable.');
    }
    console.error(JSON.stringify({
      level: 'error',
      event: 'managed_channel_connection_failed',
      operation_id: operationId,
      error_kind: error instanceof Error ? 'error' : typeof error,
    }));
    return apiError(503, 'managed_connection_unavailable', 'This connection provider is temporarily unavailable.');
  }
}

class CapabilityRequiredError extends Error {}

function connectionScope(operationId: string, tenant: TenantContext, principal: AuthUser) {
  const platformScope = operationId.includes('Platform');
  const platformSite = platformScope && principal.platform_admin && adminEnvironment({
    tenant,
    user: principal,
    platformUrl: configuredPlatformURL(),
    siteAdmin: false,
  }).platform_site;
  const networkAdmin = principal.network_role === 'network_admin';
  if ((platformScope && (!principal.platform_admin || !platformSite))
    || (!platformScope && !principal.platform_admin && !networkAdmin)) {
    throw new CapabilityRequiredError();
  }
  return {
    ...(platformScope ? {} : { networkId: tenant.network_id }),
    platformAdmin: principal.platform_admin,
    networkAdmin,
  };
}

async function startInput(request: Request) {
  const body = await readStrictJSONObject(
    request,
    ['artifact_kind', 'recipient', 'revision'],
    ['artifact_kind', 'revision'],
    512,
  );
  if (typeof body.revision !== 'string' || !validRevision(body.revision, true)) {
    throw new InvalidRequestError();
  }
  if (body.artifact_kind === 'qr' && body.recipient === undefined) {
    return { artifactKind: 'qr' as const, revision: body.revision };
  }
  if (body.artifact_kind === 'pairing_code'
    && typeof body.recipient === 'string'
    && /^\+[1-9][0-9]{7,14}$/u.test(body.recipient)) {
    return { artifactKind: 'pairing_code' as const, recipient: body.recipient, revision: body.revision };
  }
  throw new InvalidRequestError();
}

function disconnectRevision(request: Request): string {
  const query = readKnownQuery(request, ['revision']);
  const revision = query.get('revision');
  if (!revision || !validRevision(revision, false)) throw new InvalidQueryError();
  return revision;
}

function safeStatus(status: ManagedChannelConnectionStatus, scope: ManagedChannelConnectionScope) {
  const inherited = scope.networkId !== undefined
    && (status.source === 'platform' || status.sourceNetworkId !== scope.networkId);
  return {
    channel_id: status.channelId,
    status: status.status,
    source: status.source,
    inherited,
    available: status.available,
    revision: inherited ? '0' : status.revision,
    ...(status.artifactKind === undefined ? {} : { artifact_kind: status.artifactKind }),
    ...(status.expiresAt === undefined ? {} : { expires_at: status.expiresAt }),
    ...(status.pollAfterMs === undefined ? {} : { poll_after_ms: status.pollAfterMs }),
  };
}

function startResult(status: ManagedChannelConnectionStatus, scope: ManagedChannelConnectionScope) {
  assertLocalMutation(status, scope);
  if (status.status === 'connected') return safeStatus({
    ...status, artifactKind: undefined, expiresAt: undefined, pollAfterMs: undefined,
  }, scope);
  if (status.status !== 'awaiting_artifact' || !status.expiresAt || !status.artifactKind || !status.artifact) {
    throw new ManagedChannelConnectionError('unavailable');
  }
  if (Date.parse(status.expiresAt) <= Date.now()) throw new ManagedChannelConnectionError('unavailable');
  return {
    ...safeStatus(status, { ...scope, channelId: status.channelId }),
    artifact: { kind: status.artifactKind, value: status.artifact },
  };
}

function disconnectResult(status: ManagedChannelConnectionStatus, scope: ManagedChannelConnectionScope) {
  if (status.status !== 'disconnected' || typeof status.remoteDisconnectConfirmed !== 'boolean') {
    throw new ManagedChannelConnectionError('unavailable');
  }
  assertLocalMutation(status, scope);
  return {
    ...safeStatus(status, scope),
    remote_disconnect_confirmed: status.remoteDisconnectConfirmed,
  };
}

function assertLocalMutation(status: ManagedChannelConnectionStatus, scope: ManagedChannelConnectionScope): void {
  if (!status.available || status.revision === '0'
    || (scope.networkId === undefined ? status.source !== 'platform'
      : status.source !== 'network' || status.sourceNetworkId !== scope.networkId)) {
    throw new ManagedChannelConnectionError('unavailable');
  }
}

function connectionError(error: ManagedChannelConnectionError): Response {
  if (error.code === 'invalid_request') {
    return apiError(400, 'managed_connection_invalid_request', 'Check the connection details and try again.');
  }
  if (error.code === 'revision_conflict') {
    return apiError(409, 'managed_connection_revision_conflict', 'The channel changed. Refresh and try again.');
  }
  if (error.code === 'connection_conflict') {
    return apiError(409, 'managed_connection_conflict', 'Another connection attempt is already active.');
  }
  if (error.code === 'rate_limited') {
    return apiError(429, 'managed_connection_rate_limited', 'Wait before starting another connection attempt.', {
      'Retry-After': '30',
    });
  }
  return apiError(503, 'managed_connection_unavailable', 'This connection provider is temporarily unavailable.');
}

function boundedIdentifier(value: string | undefined): string {
  if (!value || !/^[1-9][0-9]{0,38}$/u.test(value)) throw new InvalidRequestError();
  return value;
}

function boundedProviderKey(value: string | undefined): string {
  if (!value || value.length > 160 || !/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)+$/u.test(value)) {
    throw new InvalidRequestError();
  }
  return value;
}

function validRevision(value: string, allowZero: boolean): boolean {
  return (allowZero ? /^(?:0|[1-9][0-9]*)$/u : /^[1-9][0-9]*$/u).test(value)
    && value.length <= 20;
}

function privateJSONResponse(value: unknown): Response {
  const response = jsonResponse(value);
  response.headers.set('Pragma', 'no-cache');
  return response;
}
