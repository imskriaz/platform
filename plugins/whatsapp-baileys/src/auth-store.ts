import type {
  AuthenticationCreds,
  AuthenticationState,
  SignalDataSet,
  SignalDataTypeMap,
} from '@whiskeysockets/baileys';
import { WhatsAppBaileysStateUnavailableError } from './errors.ts';
import { WhatsAppBaileysAuthVault } from './auth-vault.ts';
import { BAILEYS_CREDENTIALS_META_KEY, baileysSignalMetaKey } from './repository.ts';
import type {
  WhatsAppBaileysAdapter,
  WhatsAppBaileysAuthStore,
  WhatsAppBaileysChannel,
  WhatsAppBaileysStateRepositoryContract,
} from './types.ts';

export class DatabaseWhatsAppBaileysAuthStore implements WhatsAppBaileysAuthStore {
  readonly state: AuthenticationState;
  readonly #channel: WhatsAppBaileysChannel;
  readonly #repository: WhatsAppBaileysStateRepositoryContract;
  readonly #vault: WhatsAppBaileysAuthVault;
  readonly #adapter: WhatsAppBaileysAdapter;
  readonly #leaseOwner: string | undefined;
  #writes: Promise<void> = Promise.resolve();

  private constructor(
    channel: WhatsAppBaileysChannel,
    credentials: AuthenticationCreds,
    repository: WhatsAppBaileysStateRepositoryContract,
    vault: WhatsAppBaileysAuthVault,
    adapter: WhatsAppBaileysAdapter,
    leaseOwner: string | undefined,
  ) {
    this.#channel = channel;
    this.#repository = repository;
    this.#vault = vault;
    this.#adapter = adapter;
    this.#leaseOwner = leaseOwner;
    this.state = {
      creds: credentials,
      keys: {
        get: <T extends keyof SignalDataTypeMap>(type: T, ids: string[]) => this.#get(type, ids),
        set: (data: SignalDataSet) => this.#set(data),
        clear: () => this.#queueWrite(() => this.#repository.clearSignalKeys(
          this.#channel, this.#requireLeaseOwner(),
        )),
      },
    };
  }

  static async create(
    channel: WhatsAppBaileysChannel,
    repository: WhatsAppBaileysStateRepositoryContract,
    vault: WhatsAppBaileysAuthVault,
    adapter: WhatsAppBaileysAdapter,
    leaseOwner?: string,
  ): Promise<DatabaseWhatsAppBaileysAuthStore> {
    const sealed = await repository.loadCredentials(channel);
    let credentials: AuthenticationCreds;
    if (sealed === undefined) {
      credentials = await adapter.initialCredentials();
    } else {
      const serialized = await vault.open(channel, BAILEYS_CREDENTIALS_META_KEY, sealed);
      const decoded = await adapter.deserialize(serialized);
      if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) {
        throw new WhatsAppBaileysStateUnavailableError();
      }
      credentials = decoded as AuthenticationCreds;
      credentials.pairingCode = undefined;
    }
    return new DatabaseWhatsAppBaileysAuthStore(
      channel, credentials, repository, vault, adapter, leaseOwner,
    );
  }

  updateCredentials(update: Partial<AuthenticationCreds>): Promise<void> {
    Object.assign(this.state.creds, update);
    return this.#queueWrite(async () => {
      const serialized = await this.#adapter.serialize({
        ...this.state.creds,
        pairingCode: undefined,
      });
      const sealed = await this.#vault.seal(this.#channel, BAILEYS_CREDENTIALS_META_KEY, serialized);
      await this.#repository.saveCredentials(this.#channel, this.#requireLeaseOwner(), sealed);
    });
  }

  flush(): Promise<void> {
    return this.#writes;
  }

  async #get<T extends keyof SignalDataTypeMap>(
    type: T,
    ids: string[],
  ): Promise<{ [id: string]: SignalDataTypeMap[T] }> {
    const rows = await this.#repository.readSignalKeys(this.#channel, type, ids);
    const values: { [id: string]: SignalDataTypeMap[T] } = {};
    for (const id of ids) {
      const sealed = rows.get(id);
      if (sealed === undefined) continue;
      const metaKey = baileysSignalMetaKey(type, id);
      const serialized = await this.#vault.open(this.#channel, metaKey, sealed);
      const decoded = await this.#adapter.deserialize(serialized);
      values[id] = await this.#adapter.hydrateSignalKey(type, decoded) as SignalDataTypeMap[T];
    }
    return values;
  }

  async #set(data: SignalDataSet): Promise<void> {
    return this.#queueWrite(() => this.#persistSignalData(data));
  }

  async #persistSignalData(data: SignalDataSet): Promise<void> {
    const changes: Array<{ type: keyof SignalDataTypeMap; id: string; ciphertext?: string }> = [];
    for (const [rawType, entries] of Object.entries(data)) {
      if (!entries) continue;
      const type = rawType as keyof SignalDataTypeMap;
      for (const [id, value] of Object.entries(entries)) {
        if (value === null) {
          changes.push({ type, id });
          continue;
        }
        const metaKey = baileysSignalMetaKey(type, id);
        const serialized = await this.#adapter.serialize(value);
        changes.push({ type, id, ciphertext: await this.#vault.seal(this.#channel, metaKey, serialized) });
      }
    }
    await this.#repository.writeSignalKeys(
      this.#channel, this.#requireLeaseOwner(), changes,
    );
  }

  #queueWrite(operation: () => Promise<void>): Promise<void> {
    this.#writes = this.#writes.then(operation);
    return this.#writes;
  }

  #requireLeaseOwner(): string {
    if (this.#leaseOwner === undefined) throw new WhatsAppBaileysStateUnavailableError();
    return this.#leaseOwner;
  }
}
