import { randomUUID } from 'node:crypto';
import { LazyWhiskeySocketsBaileysAdapter, permanentBaileysDisconnect } from './lazy-adapter.ts';
import { DatabaseWhatsAppBaileysAuthStore } from './auth-store.ts';
import { WhatsAppBaileysAuthVault } from './auth-vault.ts';
import type { ManagedChannelConnectionStartContext, PluginCredentialVault } from '@platform/notification-contracts';
import { WhatsAppBaileysSocketCoordinator } from './coordinator.ts';
import { withTimeout } from './timeout.ts';
import {
  InvalidWhatsAppPairingRequestError,
  WhatsAppBaileysPairingConflictError,
  WhatsAppBaileysStateUnavailableError,
  WhatsAppBaileysUnavailableError,
} from './errors.ts';
import { BAILEYS_PAIRING_ATTEMPT_META_KEY } from './repository.ts';
import type {
  WhatsAppBaileysAdapter,
  WhatsAppBaileysAdminContract,
  WhatsAppBaileysAuthStore,
  WhatsAppBaileysChannel,
  WhatsAppBaileysDisconnectInput,
  WhatsAppBaileysPairingInput,
  WhatsAppBaileysPairingMethod,
  WhatsAppBaileysScope,
  WhatsAppBaileysSocket,
  WhatsAppBaileysStateRepositoryContract,
  WhatsAppBaileysStoredStatus,
  WhatsAppBaileysStatus,
} from './types.ts';

const PAIRING_LIFETIME_MS = 120_000;
// Stay below the generic browser API timeout so the caller always receives
// the result that decides whether this pairing socket remains active.
const ARTIFACT_WAIT_MS = 10_000;
const LOGOUT_TIMEOUT_MS = 10_000;
const DISCONNECT_OPEN_TIMEOUT_MS = 15_000;
const DISCONNECT_LEASE_MS = 90_000;
const MAXIMUM_QR_CHARACTERS = 8_192;
const MAXIMUM_PAIRING_CODE_CHARACTERS = 16;

type AuthStoreFactory = (
  channel: WhatsAppBaileysChannel,
  leaseOwner?: string,
) => Promise<WhatsAppBaileysAuthStore>;
type PairingTimings = { lifetimeMs: number; artifactWaitMs: number };

type ActivePairing = {
  scope: WhatsAppBaileysScope;
  channel: WhatsAppBaileysChannel;
  leaseOwner: string;
  socket: WhatsAppBaileysSocket;
  store: WhatsAppBaileysAuthStore;
  status: WhatsAppBaileysStatus;
  complete: Deferred<void>;
  artifact: Deferred<WhatsAppBaileysStatus>;
  closing: boolean;
  completionStarted: boolean;
  persistTail: Promise<void>;
  completionWork: Promise<void>;
};

type PairingAttempt = { cancelled: boolean; deadlineAt: number; remainingMs(): number };

export class WhatsAppBaileysAdminService implements WhatsAppBaileysAdminContract {
  readonly #repository: WhatsAppBaileysStateRepositoryContract;
  readonly #adapter: WhatsAppBaileysAdapter;
  readonly #coordinator: WhatsAppBaileysSocketCoordinator;
  readonly #authStore: AuthStoreFactory;
  readonly #vault: WhatsAppBaileysAuthVault;
  readonly #timings: PairingTimings;
  readonly #active = new Map<string, ActivePairing>();
  readonly #tasks = new Map<string, Promise<void>>();

  constructor(
    repository: WhatsAppBaileysStateRepositoryContract,
    adapter: WhatsAppBaileysAdapter = new LazyWhiskeySocketsBaileysAdapter(),
    coordinator: WhatsAppBaileysSocketCoordinator = new WhatsAppBaileysSocketCoordinator(),
    credentialVault: PluginCredentialVault,
    authStore?: AuthStoreFactory,
    timings: PairingTimings = { lifetimeMs: PAIRING_LIFETIME_MS, artifactWaitMs: ARTIFACT_WAIT_MS },
  ) {
    this.#repository = repository;
    this.#adapter = adapter;
    this.#coordinator = coordinator;
    const vault = new WhatsAppBaileysAuthVault(credentialVault);
    this.#vault = vault;
    this.#authStore = authStore ?? ((channel, leaseOwner) => DatabaseWhatsAppBaileysAuthStore.create(
      channel, repository, vault, adapter, leaseOwner,
    ));
    if (!Number.isSafeInteger(timings.lifetimeMs) || timings.lifetimeMs < 20 || timings.lifetimeMs > PAIRING_LIFETIME_MS
      || !Number.isSafeInteger(timings.artifactWaitMs) || timings.artifactWaitMs < 10
      || timings.artifactWaitMs > ARTIFACT_WAIT_MS) {
      throw new Error('The WhatsApp pairing timings are outside their bounded limits.');
    }
    this.#timings = timings;
  }

  async status(scope: WhatsAppBaileysScope): Promise<WhatsAppBaileysStatus> {
    const active = this.#active.get(scopeKey(scope));
    if (active) return { ...active.status };
    const stored = await this.#repository.status(scope);
    if (stored.channel && stored.pairingAttemptCiphertext) {
      return await pairingStatusFromCiphertext(this.#vault, stored.channel, stored);
    }
    let connected = stored.connected;
    if (connected && stored.channel) {
      const auth = await this.#authStore(stored.channel);
      connected = auth.state.creds.registered;
    }
    return {
      ...(stored.channel === undefined ? {} : { channelId: stored.channel.id }),
      state: connected ? 'connected' : 'disconnected',
      available: stored.available,
      source: stored.source,
      ...(stored.sourceNetworkId === undefined ? {} : { sourceNetworkId: stored.sourceNetworkId }),
      revision: stored.revision,
    };
  }

  async startPairing(
    scope: WhatsAppBaileysScope,
    input: WhatsAppBaileysPairingInput,
    execution?: ManagedChannelConnectionStartContext,
  ): Promise<WhatsAppBaileysStatus> {
    const phoneDigits = validatePairingInput(input);
    const key = scopeKey(scope);
    if (this.#active.has(key) || this.#tasks.has(key)) {
      throw new WhatsAppBaileysPairingConflictError();
    }
    const now = Date.now();
    const lifetimeMs = Math.min(this.#timings.lifetimeMs, (execution?.deadlineAt ?? now + this.#timings.lifetimeMs) - now);
    if (execution?.signal.aborted || !Number.isSafeInteger(lifetimeMs) || lifetimeMs <= 0) {
      throw new WhatsAppBaileysUnavailableError();
    }
    const startedAt = performance.now();
    const artifact = deferred<WhatsAppBaileysStatus>();
    void artifact.promise.catch(() => undefined);
    // A cancelled queued/startup attempt still owns its task until a late socket is closed.
    const attempt: PairingAttempt = {
      cancelled: false, deadlineAt: now + lifetimeMs,
      remainingMs: () => Math.max(0, Math.min(now + lifetimeMs - Date.now(), lifetimeMs - (performance.now() - startedAt))),
    };
    const cancel = () => {
      attempt.cancelled = true;
      const error = new WhatsAppBaileysUnavailableError();
      artifact.reject(error);
      const active = this.#active.get(key);
      if (active) this.#failPairing(active, error);
    };
    const expiry = setTimeout(cancel, lifetimeMs);
    expiry.unref();
    execution?.signal.addEventListener('abort', cancel, { once: true });
    const task = this.#coordinator.run(
      key,
      () => this.#runPairing(scope, input, phoneDigits, artifact, attempt),
    ).finally(() => {
      clearTimeout(expiry);
      execution?.signal.removeEventListener('abort', cancel);
    });
    this.#tasks.set(key, task);
    void task.catch((error) => artifact.reject(pairingError(error))).finally(() => {
      if (this.#tasks.get(key) === task) this.#tasks.delete(key);
    });
    try {
      execution?.waitUntil(task);
      if (execution?.signal.aborted) cancel();
      return await withTimeout(
        artifact.promise,
        Math.min(this.#timings.artifactWaitMs, attempt.remainingMs()),
        () => new WhatsAppBaileysUnavailableError(),
      );
    } catch (error) {
      cancel();
      const active = this.#active.get(key);
      if (active) {
        this.#failPairing(active, error);
        await withTimeout(
          task.catch(() => undefined),
          5_000,
          () => new WhatsAppBaileysUnavailableError(),
        ).catch(() => undefined);
      }
      throw error;
    }
  }

  async disconnect(
    scope: WhatsAppBaileysScope,
    input: WhatsAppBaileysDisconnectInput,
  ): Promise<WhatsAppBaileysStatus> {
    const key = scopeKey(scope);
    const active = this.#active.get(key);
    const stored = await this.#repository.status(scope);
    let revision: string;
    let remoteLogoutConfirmed = true;
    if (active) {
      active.closing = true;
      try {
        await withTimeout(
          active.socket.logout(),
          LOGOUT_TIMEOUT_MS,
          () => new WhatsAppBaileysUnavailableError(),
        );
      } catch {
        remoteLogoutConfirmed = false;
      }
      try {
        revision = await this.#repository.disconnect(scope, input.revision, active.leaseOwner);
      } catch (error) {
        active.complete.reject(pairingError(error));
        await withTimeout(
          this.#tasks.get(key)?.catch(() => undefined) ?? Promise.resolve(),
          5_000, () => new WhatsAppBaileysUnavailableError(),
        ).catch(() => undefined);
        throw error;
      }
      active.complete.resolve();
      await withTimeout(
        this.#tasks.get(key)?.catch(() => undefined) ?? Promise.resolve(),
        5_000,
        () => new WhatsAppBaileysUnavailableError(),
      ).catch(() => undefined);
    } else {
      const leaseOwner = randomUUID().replaceAll('-', '');
      const channel = await this.#repository.prepareDisconnect(
        scope, input.revision, leaseOwner, DISCONNECT_LEASE_MS,
      );
      try {
        remoteLogoutConfirmed = await this.#logoutPersistedSession(channel, leaseOwner);
        revision = await this.#repository.disconnect(scope, input.revision, leaseOwner);
      } catch (error) {
        await this.#repository.releaseLease(channel, leaseOwner).catch(() => undefined);
        throw error;
      }
    }
    return {
      channelId: active?.channel.id ?? stored.channel?.id,
      state: 'disconnected',
      available: stored.available,
      source: scope.networkId === undefined ? 'platform' : 'network',
      ...(scope.networkId === undefined ? {} : { sourceNetworkId: scope.networkId }),
      revision,
      remoteLogoutConfirmed,
    };
  }

  async #logoutPersistedSession(
    channel: WhatsAppBaileysChannel,
    leaseOwner: string,
  ): Promise<boolean> {
    let socket: WhatsAppBaileysSocket | undefined;
    let removeCredentials: () => void = () => undefined;
    try {
      const store = await this.#authStore(channel, leaseOwner);
      if (!store.state.creds.registered) return true;
      socket = await this.#adapter.connect(store.state);
      removeCredentials = socket.onCredentialsUpdate((update) => {
        void store.updateCredentials(update).catch(() => undefined);
      });
      await socket.waitUntilOpen(DISCONNECT_OPEN_TIMEOUT_MS);
      await withTimeout(
        socket.logout(),
        LOGOUT_TIMEOUT_MS,
        () => new WhatsAppBaileysUnavailableError(),
      );
      await store.flush();
      return true;
    } catch {
      return false;
    } finally {
      removeCredentials();
      if (socket) await withTimeout(
        socket.close(),
        5_000,
        () => new WhatsAppBaileysUnavailableError(),
      ).catch(() => undefined);
    }
  }

  async #runPairing(
    scope: WhatsAppBaileysScope,
    input: WhatsAppBaileysPairingInput,
    phoneDigits: string | undefined,
    artifact: Deferred<WhatsAppBaileysStatus>,
    attempt: PairingAttempt,
  ): Promise<void> {
    const key = scopeKey(scope);
    const assertActive = () => {
      if (attempt.cancelled || attempt.remainingMs() <= 0) throw new WhatsAppBaileysUnavailableError();
    };
    assertActive();
    const leaseOwner = scope.connectionAttemptId ?? randomUUID().replaceAll('-', '');
    if (scope.connectionAttemptId !== undefined && !/^[a-f0-9]{32}$/u.test(scope.connectionAttemptId)) {
      throw new InvalidWhatsAppPairingRequestError();
    }
    let active: ActivePairing | undefined;
    let preparedChannel: WhatsAppBaileysChannel | undefined;
    let removeConnection: () => void = () => undefined;
    let removeCredentials: () => void = () => undefined;
    let socket: WhatsAppBaileysSocket | undefined;
    try {
      const prepared = await this.#repository.preparePairing(
        scope, input.revision, leaseOwner, Math.max(1, Math.ceil(attempt.remainingMs())),
      );
      const channel: WhatsAppBaileysChannel = prepared;
      preparedChannel = channel;
      assertActive();
      const store = await this.#authStore(channel, leaseOwner);
      assertActive();
      socket = await this.#adapter.connect(store.state);
      assertActive();
      const complete = deferred<void>();
      void complete.promise.catch(() => undefined);
      active = {
        scope, channel, leaseOwner, socket, store, complete, artifact,
        closing: false, completionStarted: false, persistTail: Promise.resolve(),
        completionWork: Promise.resolve(),
        status: {
          channelId: channel.id,
          state: 'connecting', available: true,
          source: scope.networkId === undefined ? 'platform' : 'network',
          ...(scope.networkId === undefined ? {} : { sourceNetworkId: scope.networkId }),
          revision: prepared.revision,
          method: input.method,
          expiresAt: new Date(attempt.deadlineAt).toISOString(),
        },
      };
      this.#active.set(key, active);
      removeCredentials = socket.onCredentialsUpdate((update) => {
        if (active!.closing) return;
        void store.updateCredentials(update).catch((error) => this.#failPairing(active!, error));
      });
      removeConnection = socket.onConnectionUpdate((update) => {
        if (active!.closing) return;
        if (update.qr !== undefined && input.method === 'qr') {
          if (update.qr.length === 0 || update.qr.length > MAXIMUM_QR_CHARACTERS) {
            this.#failPairing(active!, new WhatsAppBaileysUnavailableError());
            return;
          }
          const status = { ...active!.status, state: 'awaiting_scan' as const, qrCode: update.qr };
          void this.#publishPairingStatus(active!, status)
            .then(() => artifact.resolve({ ...status }))
            .catch((error) => this.#failPairing(active!, error));
        }
        if (update.connection === 'open' && !active!.completionStarted) {
          active!.completionWork = this.#completePairing(active!);
        }
        if (update.connection === 'close' && !active!.closing) {
          const error = permanentBaileysDisconnect(update.disconnectCode)
            ? new WhatsAppBaileysUnavailableError()
            : new WhatsAppBaileysUnavailableError();
          this.#failPairing(active!, error);
        }
      });
      await this.#publishPairingStatus(active, active.status);
      assertActive();
      if (input.method === 'pairing_code') {
        const code = (await socket.requestPairingCode(phoneDigits!)).trim();
        assertActive();
        if (!/^[0-9 -]+$/u.test(code) || code.length === 0
          || code.length > MAXIMUM_PAIRING_CODE_CHARACTERS) {
          throw new WhatsAppBaileysUnavailableError();
        }
        active.status = { ...active.status, state: 'awaiting_pairing', pairingCode: code };
        await this.#publishPairingStatus(active, active.status);
        artifact.resolve({ ...active.status });
      }
      await complete.promise;
    } catch (error) {
      artifact.reject(pairingError(error));
      if (active) {
        active.closing = true;
        removeConnection();
        removeConnection = () => undefined;
        removeCredentials();
        removeCredentials = () => undefined;
        await active.completionWork;
        await active.persistTail.catch(() => undefined);
        await active.store.flush().catch(() => undefined);
        await this.#repository.clearAuthState(
          active.channel, active.leaseOwner,
        ).catch(() => undefined);
      }
      throw error;
    } finally {
      removeConnection();
      removeCredentials();
      if (active) {
        this.#active.delete(key);
        await active.completionWork;
        await active.persistTail.catch(() => undefined);
      }
      if (socket) await socket.close();
      if (preparedChannel) {
        await this.#repository.releaseLease(preparedChannel, leaseOwner).catch(() => undefined);
      }
    }
  }

  async #completePairing(active: ActivePairing): Promise<void> {
    if (active.closing || active.completionStarted) return;
    active.completionStarted = true;
    try {
      await active.persistTail;
      if (active.closing) return;
      if (active.status.state === 'awaiting_scan' || active.status.state === 'awaiting_pairing') {
        active.artifact.resolve({ ...active.status });
      }
      await active.store.flush();
      if (active.closing) return;
      if (!active.store.state.creds.registered) throw new WhatsAppBaileysUnavailableError();
      const revision = await this.#repository.markConnected(active.scope, active.channel, active.leaseOwner);
      active.status = {
        channelId: active.channel.id,
        state: 'connected', available: true, source: active.status.source,
        ...(active.status.sourceNetworkId === undefined ? {} : { sourceNetworkId: active.status.sourceNetworkId }),
        revision,
      };
      active.artifact.resolve({ ...active.status });
      active.complete.resolve();
    } catch (error) {
      this.#failPairing(active, error);
    }
  }

  #failPairing(active: ActivePairing, error: unknown): void {
    active.closing = true;
    active.artifact.reject(pairingError(error));
    active.complete.reject(pairingError(error));
  }

  async #publishPairingStatus(
    active: ActivePairing,
    status: WhatsAppBaileysStatus,
  ): Promise<void> {
    active.status = status;
    const write = active.persistTail.then(async () => {
      if (active.closing) return;
      const ciphertext = await this.#vault.seal(
        active.channel, BAILEYS_PAIRING_ATTEMPT_META_KEY,
        JSON.stringify(pairingAttemptPayload(status)),
      );
      if (active.closing) return;
      await this.#repository.savePairingAttempt(active.channel, active.leaseOwner, ciphertext);
    });
    active.persistTail = write;
    return write;
  }
}

type PairingAttemptPayload = {
  version: 1;
  state: 'connecting' | 'awaiting_scan' | 'awaiting_pairing';
  method: WhatsAppBaileysPairingMethod;
  expiresAt: string;
  qrCode?: string;
  pairingCode?: string;
};

function pairingAttemptPayload(status: WhatsAppBaileysStatus): PairingAttemptPayload {
  if (!status.method || !status.expiresAt
    || !['connecting', 'awaiting_scan', 'awaiting_pairing'].includes(status.state)) {
    throw new WhatsAppBaileysUnavailableError();
  }
  return {
    version: 1,
    state: status.state as PairingAttemptPayload['state'],
    method: status.method,
    expiresAt: status.expiresAt,
    ...(status.qrCode === undefined ? {} : { qrCode: status.qrCode }),
    ...(status.pairingCode === undefined ? {} : { pairingCode: status.pairingCode }),
  };
}

async function pairingStatusFromCiphertext(
  vault: WhatsAppBaileysAuthVault,
  channel: WhatsAppBaileysChannel,
  stored: WhatsAppBaileysStoredStatus,
): Promise<WhatsAppBaileysStatus> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await vault.open(
      channel,
      BAILEYS_PAIRING_ATTEMPT_META_KEY,
      stored.pairingAttemptCiphertext!,
    ));
  } catch {
    throw new WhatsAppBaileysStateUnavailableError();
  }
  if (!validPairingAttemptPayload(parsed)) throw new WhatsAppBaileysStateUnavailableError();
  return {
    channelId: channel.id,
    state: parsed.state,
    available: stored.available,
    source: stored.source,
    ...(stored.sourceNetworkId === undefined ? {} : { sourceNetworkId: stored.sourceNetworkId }),
    revision: stored.revision,
    method: parsed.method,
    expiresAt: parsed.expiresAt,
    ...(parsed.qrCode === undefined ? {} : { qrCode: parsed.qrCode }),
    ...(parsed.pairingCode === undefined ? {} : { pairingCode: parsed.pairingCode }),
  };
}

function validPairingAttemptPayload(value: unknown): value is PairingAttemptPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Partial<PairingAttemptPayload>;
  if (candidate.version !== 1
    || !['connecting', 'awaiting_scan', 'awaiting_pairing'].includes(candidate.state ?? '')
    || !['qr', 'pairing_code'].includes(candidate.method ?? '')
    || typeof candidate.expiresAt !== 'string') return false;
  const expiresAt = Date.parse(candidate.expiresAt);
  const now = Date.now();
  if (!Number.isFinite(expiresAt) || expiresAt <= now
    || expiresAt > now + PAIRING_LIFETIME_MS + 5_000) return false;
  if (candidate.state === 'awaiting_scan') {
    return candidate.method === 'qr' && typeof candidate.qrCode === 'string'
      && candidate.qrCode.length > 0 && candidate.qrCode.length <= MAXIMUM_QR_CHARACTERS
      && candidate.pairingCode === undefined;
  }
  if (candidate.state === 'awaiting_pairing') {
    return candidate.method === 'pairing_code' && typeof candidate.pairingCode === 'string'
      && /^[0-9 -]+$/u.test(candidate.pairingCode)
      && candidate.pairingCode.length > 0
      && candidate.pairingCode.length <= MAXIMUM_PAIRING_CODE_CHARACTERS
      && candidate.qrCode === undefined;
  }
  return candidate.qrCode === undefined && candidate.pairingCode === undefined;
}

function validatePairingInput(input: WhatsAppBaileysPairingInput): string | undefined {
  if (input.method === 'qr') {
    if (input.phoneNumber !== undefined) throw new InvalidWhatsAppPairingRequestError();
    return undefined;
  }
  if (input.method !== 'pairing_code' || !input.phoneNumber
    || !/^\+[1-9][0-9]{7,14}$/u.test(input.phoneNumber)) {
    throw new InvalidWhatsAppPairingRequestError();
  }
  return input.phoneNumber.slice(1);
}

function scopeKey(scope: WhatsAppBaileysScope): string {
  return scope.networkId === undefined ? 'platform' : `network:${scope.networkId}`;
}

function pairingError(error: unknown): Error {
  return error instanceof Error ? error : new WhatsAppBaileysUnavailableError();
}

type Deferred<T> = {
  promise: Promise<T>;
  resolve(value: T | PromiseLike<T>): void;
  reject(reason?: unknown): void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: Deferred<T>['resolve'];
  let reject!: Deferred<T>['reject'];
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}
