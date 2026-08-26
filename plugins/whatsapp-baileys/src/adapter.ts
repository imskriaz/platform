import makeWASocket, {
  Browsers,
  BufferJSON,
  initAuthCreds,
  proto,
  type AuthenticationState,
  type ConnectionState,
  type SignalDataTypeMap,
  type WASocket,
} from '@whiskeysockets/baileys';
import type {
  WhatsAppBaileysAdapter,
  WhatsAppBaileysConnectionUpdate,
  WhatsAppBaileysSocket,
} from './types.ts';

const CONNECT_TIMEOUT_MS = 15_000;
const QUERY_TIMEOUT_MS = 15_000;

// Baileys is intentionally isolated here because its v7 API is still an RC.
// An upgrade should only require adapting this boundary and its contract tests.
export class WhiskeySocketsBaileysAdapter implements WhatsAppBaileysAdapter {
  async initialCredentials() {
    return initAuthCreds();
  }

  async serialize(value: unknown): Promise<string> {
    return JSON.stringify(value, BufferJSON.replacer);
  }

  async deserialize(value: string): Promise<unknown> {
    return JSON.parse(value, BufferJSON.reviver);
  }

  async hydrateSignalKey(type: keyof SignalDataTypeMap, value: unknown): Promise<unknown> {
    return type === 'app-state-sync-key' && value
      ? proto.Message.AppStateSyncKeyData.fromObject(value as Record<string, unknown>)
      : value;
  }

  async connect(state: AuthenticationState): Promise<WhatsAppBaileysSocket> {
    return new WhiskeySocketsBaileysSocket(makeWASocket({
      auth: state,
      browser: Browsers.appropriate('AlumniCommons'),
      connectTimeoutMs: CONNECT_TIMEOUT_MS,
      defaultQueryTimeoutMs: QUERY_TIMEOUT_MS,
      keepAliveIntervalMs: 20_000,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      fireInitQueries: false,
      generateHighQualityLinkPreview: false,
      shouldSyncHistoryMessage: () => false,
      getMessage: async () => undefined,
      qrTimeout: 60_000,
      logger: silentLogger,
    }));
  }
}

class WhiskeySocketsBaileysSocket implements WhatsAppBaileysSocket {
  readonly #socket: WASocket;

  constructor(socket: WASocket) {
    this.#socket = socket;
  }

  onConnectionUpdate(listener: (update: WhatsAppBaileysConnectionUpdate) => void): () => void {
    const handler = (update: Partial<ConnectionState>) => listener({
      ...(update.connection === undefined ? {} : { connection: update.connection }),
      ...(update.qr === undefined ? {} : { qr: update.qr }),
      ...(update.lastDisconnect?.error === undefined
        ? {}
        : { disconnectCode: disconnectStatusCode(update.lastDisconnect.error) }),
    });
    this.#socket.ev.on('connection.update', handler);
    return () => this.#socket.ev.off('connection.update', handler);
  }

  onCredentialsUpdate(listener: (update: Partial<AuthenticationState['creds']>) => void): () => void {
    this.#socket.ev.on('creds.update', listener);
    return () => this.#socket.ev.off('creds.update', listener);
  }

  requestPairingCode(phoneDigits: string): Promise<string> {
    return this.#socket.requestPairingCode(phoneDigits);
  }

  async waitUntilOpen(timeoutMs: number): Promise<void> {
    await this.#socket.waitForConnectionUpdate(
      async (update) => update.connection === 'open' ? true : undefined,
      timeoutMs,
    );
  }

  async sendText(jid: string, body: string, messageId: string): Promise<string | undefined> {
    const result = await this.#socket.sendMessage(jid, { text: body }, { messageId });
    return result?.key.id ?? undefined;
  }

  logout(): Promise<void> {
    return this.#socket.logout('AlumniCommons administrator disconnected this device.');
  }

  close(): Promise<void> {
    return this.#socket.end(undefined);
  }
}

const silentLogger = Object.freeze({
  level: 'silent',
  child: () => silentLogger,
  trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {},
}) as never;

function disconnectStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const output = (error as { output?: { statusCode?: unknown } }).output;
  const status = output?.statusCode;
  if (typeof status === 'number') return status;
  const data = (error as { data?: { statusCode?: unknown } }).data;
  return typeof data?.statusCode === 'number' ? data.statusCode : undefined;
}
