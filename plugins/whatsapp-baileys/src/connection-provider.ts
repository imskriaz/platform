import {
  ManagedChannelConnectionError,
  type ManagedChannelConnectionProvider,
  type ManagedChannelConnectionStartContext,
  type ManagedChannelConnectionScope,
  type ManagedChannelConnectionStatus,
  type StartManagedChannelConnectionInput,
} from '@platform/notification-contracts';
import {
  InvalidWhatsAppPairingRequestError,
  WhatsAppBaileysPairingConflictError,
  WhatsAppBaileysPairingRateLimitedError,
  WhatsAppBaileysRevisionConflictError,
  WhatsAppBaileysStateUnavailableError,
  WhatsAppBaileysUnavailableError,
} from './errors.ts';
import type { WhatsAppBaileysAdminContract, WhatsAppBaileysStatus } from './types.ts';
import { WHATSAPP_BAILEYS_DRIVER_KEY } from './types.ts';

const POLL_AFTER_MS = 2_000;

export class WhatsAppBaileysConnectionProvider implements ManagedChannelConnectionProvider {
  readonly providerKey = WHATSAPP_BAILEYS_DRIVER_KEY;
  readonly driverKey = WHATSAPP_BAILEYS_DRIVER_KEY;
  readonly name = 'WhatsApp Web';
  readonly supportedTypes = Object.freeze(['whatsapp'] as const);
  readonly artifactKinds = Object.freeze(['qr', 'pairing_code'] as const);
  readonly community = true;
  readonly adminNotice = 'Unofficial community integration; not affiliated with WhatsApp. Send only messages recipients consented to receive.';
  readonly #admin: WhatsAppBaileysAdminContract;

  constructor(admin: WhatsAppBaileysAdminContract) {
    this.#admin = admin;
  }

  async status(scope: ManagedChannelConnectionScope): Promise<ManagedChannelConnectionStatus> {
    try {
      return this.#map(scope, await this.#admin.status(pluginScope(scope)), true, true);
    } catch (error) {
      throw managedError(error);
    }
  }

  async start(
    scope: ManagedChannelConnectionScope,
    input: StartManagedChannelConnectionInput,
    execution?: ManagedChannelConnectionStartContext,
  ): Promise<ManagedChannelConnectionStatus> {
    try {
      return this.#map(scope, await this.#admin.startPairing(pluginScope(scope), {
        method: input.artifactKind,
        ...(input.recipient === undefined ? {} : { phoneNumber: input.recipient }),
        revision: input.revision,
      }, execution), false, true);
    } catch (error) {
      throw managedError(error);
    }
  }

  async disconnect(
    scope: ManagedChannelConnectionScope,
    revision: string,
  ): Promise<ManagedChannelConnectionStatus> {
    try {
      return this.#map(scope, await this.#admin.disconnect(pluginScope(scope), { revision }));
    } catch (error) {
      throw managedError(error);
    }
  }

  #map(
    scope: ManagedChannelConnectionScope,
    status: WhatsAppBaileysStatus,
    requireSameChannel = true,
    includeArtifact = false,
  ): ManagedChannelConnectionStatus {
    if (!status.channelId || (requireSameChannel && status.channelId !== scope.channelId)) {
      throw new ManagedChannelConnectionError('revision_conflict');
    }
    const artifactKind = status.method;
    const artifact = artifactKind === 'qr' ? status.qrCode : status.pairingCode;
    return {
      channelId: status.channelId,
      status: connectionState(status.state),
      source: status.source,
      ...(status.sourceNetworkId === undefined ? {} : { sourceNetworkId: status.sourceNetworkId }),
      available: status.available,
      revision: status.revision,
      ...(artifactKind === undefined ? {} : { artifactKind }),
      ...(!includeArtifact || artifact === undefined ? {} : { artifact }),
      ...(status.expiresAt === undefined ? {} : { expiresAt: status.expiresAt, pollAfterMs: POLL_AFTER_MS }),
      ...(status.remoteLogoutConfirmed === undefined
        ? {}
        : { remoteDisconnectConfirmed: status.remoteLogoutConfirmed }),
    };
  }
}

function pluginScope(scope: ManagedChannelConnectionScope) {
  return {
    ...(scope.networkId === undefined ? {} : { networkId: scope.networkId }),
    platformAdmin: scope.platformAdmin,
    networkAdmin: scope.networkAdmin,
    ...(scope.connectionAttemptId === undefined ? {} : { connectionAttemptId: scope.connectionAttemptId }),
    ...(scope.cancelledAttemptId === undefined ? {} : { cancelledAttemptId: scope.cancelledAttemptId }),
  };
}

function connectionState(state: WhatsAppBaileysStatus['state']): ManagedChannelConnectionStatus['status'] {
  if (state === 'awaiting_scan' || state === 'awaiting_pairing') return 'awaiting_artifact';
  return state;
}

function managedError(error: unknown): ManagedChannelConnectionError {
  if (error instanceof ManagedChannelConnectionError) return error;
  if (error instanceof InvalidWhatsAppPairingRequestError) {
    return new ManagedChannelConnectionError('invalid_request');
  }
  if (error instanceof WhatsAppBaileysRevisionConflictError) {
    return new ManagedChannelConnectionError('revision_conflict');
  }
  if (error instanceof WhatsAppBaileysPairingConflictError) {
    return new ManagedChannelConnectionError('connection_conflict');
  }
  if (error instanceof WhatsAppBaileysPairingRateLimitedError) {
    return new ManagedChannelConnectionError('rate_limited');
  }
  if (error instanceof WhatsAppBaileysUnavailableError || error instanceof WhatsAppBaileysStateUnavailableError) {
    return new ManagedChannelConnectionError('unavailable');
  }
  return new ManagedChannelConnectionError('unavailable');
}
