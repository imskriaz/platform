import { ManagedChannelConnectionError, type ManagedChannelConnectionStatus } from '@platform/notification-contracts';

/** Validate both compiled and installed providers before publishing their result. */
export function normalizeManagedConnectionStatus(value: unknown): ManagedChannelConnectionStatus {
  const unavailable = () => { throw new ManagedChannelConnectionError('unavailable'); };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return unavailable();
  const status = value as Record<string, unknown>;
  if (typeof status.channelId !== 'string' || !/^[1-9][0-9]{0,38}$/u.test(status.channelId)
    || typeof status.status !== 'string' || !['disconnected', 'connecting', 'awaiting_artifact', 'connected'].includes(status.status)
    || (status.source !== 'platform' && status.source !== 'network')
    || typeof status.available !== 'boolean'
    || typeof status.revision !== 'string' || !/^(?:0|[1-9][0-9]{0,19})$/u.test(status.revision)
    || (status.source === 'platform' && status.sourceNetworkId !== undefined)
    || (status.source === 'network' && (typeof status.sourceNetworkId !== 'string' || !/^[1-9][0-9]{0,38}$/u.test(status.sourceNetworkId)))
    || (status.artifactKind !== undefined && status.artifactKind !== 'qr' && status.artifactKind !== 'pairing_code')
    || (status.expiresAt !== undefined && !validExpiry(status.expiresAt))
    || (status.pollAfterMs !== undefined && (!Number.isSafeInteger(status.pollAfterMs) || Number(status.pollAfterMs) < 1_000 || Number(status.pollAfterMs) > 5_000))
    || (status.remoteDisconnectConfirmed !== undefined && (typeof status.remoteDisconnectConfirmed !== 'boolean' || status.status !== 'disconnected'))
    || (status.status === 'awaiting_artifact' && (status.artifactKind === undefined || status.expiresAt === undefined || status.pollAfterMs === undefined))
    || (status.artifact !== undefined && (status.status !== 'awaiting_artifact' || typeof status.artifact !== 'string'
      || status.artifact.length < 1 || status.artifact.length > (status.artifactKind === 'pairing_code' ? 16 : 8_192)))) return unavailable();
  // Copy only declared fields: provider objects and undeclared secrets never escape.
  return Object.freeze({
    channelId: status.channelId, status: status.status, source: status.source,
    available: status.available, revision: status.revision,
    ...(status.sourceNetworkId === undefined ? {} : { sourceNetworkId: status.sourceNetworkId }),
    ...(status.artifactKind === undefined ? {} : { artifactKind: status.artifactKind }),
    ...(status.artifact === undefined ? {} : { artifact: status.artifact }),
    ...(status.expiresAt === undefined ? {} : { expiresAt: status.expiresAt }),
    ...(status.pollAfterMs === undefined ? {} : { pollAfterMs: status.pollAfterMs }),
    ...(status.remoteDisconnectConfirmed === undefined ? {} : { remoteDisconnectConfirmed: status.remoteDisconnectConfirmed }),
  }) as ManagedChannelConnectionStatus;
}

function validExpiry(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 40
    || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/u.test(value)
    || !Number.isFinite(Date.parse(value))) return false;
  // Date.parse alone normalizes impossible civil dates such as February 31.
  const day = value.slice(0, 10);
  return new Date(`${day}T00:00:00.000Z`).toISOString().slice(0, 10) === day;
}
