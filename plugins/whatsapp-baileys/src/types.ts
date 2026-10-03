import type {
  AuthenticationCreds,
  AuthenticationState,
  SignalDataSet,
  SignalDataTypeMap,
} from '@whiskeysockets/baileys';
import type { ConfiguredChannel, ManagedChannelConnectionStartContext } from '@platform/notification-contracts';

export const WHATSAPP_BAILEYS_DRIVER_KEY = 'whatsapp-baileys.web';

export type WhatsAppBaileysScope = {
  networkId?: string;
  platformAdmin: boolean;
  networkAdmin: boolean;
  connectionAttemptId?: string;
  cancelledAttemptId?: string;
};

export type WhatsAppBaileysPairingMethod = 'qr' | 'pairing_code';
export type WhatsAppBaileysConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'awaiting_scan'
  | 'awaiting_pairing'
  | 'connected';

export type WhatsAppBaileysPairingInput = {
  method: WhatsAppBaileysPairingMethod;
  phoneNumber?: string;
  revision: string;
};

export type WhatsAppBaileysDisconnectInput = { revision: string };

export type WhatsAppBaileysStatus = {
  channelId?: string;
  state: WhatsAppBaileysConnectionState;
  available: boolean;
  source: 'platform' | 'network';
  sourceNetworkId?: string;
  revision: string;
  method?: WhatsAppBaileysPairingMethod;
  qrCode?: string;
  pairingCode?: string;
  expiresAt?: string;
  remoteLogoutConfirmed?: boolean;
};

export interface WhatsAppBaileysAdminContract {
  status(scope: WhatsAppBaileysScope): Promise<WhatsAppBaileysStatus>;
  startPairing(
    scope: WhatsAppBaileysScope,
    input: WhatsAppBaileysPairingInput,
    execution?: ManagedChannelConnectionStartContext,
  ): Promise<WhatsAppBaileysStatus>;
  disconnect(
    scope: WhatsAppBaileysScope,
    input: WhatsAppBaileysDisconnectInput,
  ): Promise<WhatsAppBaileysStatus>;
}

export type WhatsAppBaileysChannel = Pick<
  ConfiguredChannel,
  'id' | 'networkId' | 'channelKey' | 'type' | 'driverKey'
> & { effectiveNetworkId?: string };

export type WhatsAppBaileysStoredStatus = {
  channel?: WhatsAppBaileysChannel;
  source: 'platform' | 'network';
  sourceNetworkId?: string;
  revision: string;
  available: boolean;
  connected: boolean;
  pairingAttemptCiphertext?: string;
};

export interface WhatsAppBaileysStateRepositoryContract {
  status(scope: WhatsAppBaileysScope): Promise<WhatsAppBaileysStoredStatus>;
  preparePairing(
    scope: WhatsAppBaileysScope,
    revision: string,
    leaseOwner: string,
    leaseTtlMs: number,
  ): Promise<WhatsAppBaileysChannel & { revision: string }>;
  markConnected(
    scope: WhatsAppBaileysScope,
    channel: WhatsAppBaileysChannel,
    leaseOwner: string,
  ): Promise<string>;
  savePairingAttempt(
    channel: WhatsAppBaileysChannel,
    leaseOwner: string,
    ciphertext: string,
  ): Promise<void>;
  prepareDisconnect(
    scope: WhatsAppBaileysScope,
    revision: string,
    leaseOwner: string,
    leaseTtlMs: number,
  ): Promise<WhatsAppBaileysChannel>;
  disconnect(
    scope: WhatsAppBaileysScope,
    revision: string,
    leaseOwner: string,
  ): Promise<string>;
  acquireLease(channel: WhatsAppBaileysChannel, owner: string, ttlMs: number): Promise<boolean>;
  releaseLease(channel: WhatsAppBaileysChannel, owner: string): Promise<void>;
  loadCredentials(channel: WhatsAppBaileysChannel): Promise<string | undefined>;
  saveCredentials(
    channel: WhatsAppBaileysChannel,
    leaseOwner: string,
    ciphertext: string,
  ): Promise<void>;
  readSignalKeys(
    channel: WhatsAppBaileysChannel,
    type: keyof SignalDataTypeMap,
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, string>>;
  writeSignalKeys(
    channel: WhatsAppBaileysChannel,
    leaseOwner: string,
    changes: readonly { type: keyof SignalDataTypeMap; id: string; ciphertext?: string }[],
  ): Promise<void>;
  clearSignalKeys(channel: WhatsAppBaileysChannel, leaseOwner: string): Promise<void>;
  clearAuthState(channel: WhatsAppBaileysChannel, leaseOwner: string): Promise<void>;
}

export interface WhatsAppBaileysAuthStore {
  readonly state: AuthenticationState;
  updateCredentials(update: Partial<AuthenticationCreds>): Promise<void>;
  flush(): Promise<void>;
}

export type WhatsAppBaileysConnectionUpdate = {
  connection?: 'connecting' | 'open' | 'close';
  qr?: string;
  disconnectCode?: number;
};

export interface WhatsAppBaileysSocket {
  onConnectionUpdate(listener: (update: WhatsAppBaileysConnectionUpdate) => void): () => void;
  onCredentialsUpdate(listener: (update: Partial<AuthenticationCreds>) => void): () => void;
  requestPairingCode(phoneDigits: string): Promise<string>;
  waitUntilOpen(timeoutMs: number): Promise<void>;
  sendText(jid: string, body: string, messageId: string): Promise<string | undefined>;
  logout(): Promise<void>;
  close(): Promise<void>;
}

export interface WhatsAppBaileysAdapter {
  initialCredentials(): Promise<AuthenticationCreds>;
  serialize(value: unknown): Promise<string>;
  deserialize(value: string): Promise<unknown>;
  hydrateSignalKey(type: keyof SignalDataTypeMap, value: unknown): Promise<unknown>;
  connect(state: AuthenticationState): Promise<WhatsAppBaileysSocket>;
}

export type { AuthenticationCreds, AuthenticationState, SignalDataSet, SignalDataTypeMap };
