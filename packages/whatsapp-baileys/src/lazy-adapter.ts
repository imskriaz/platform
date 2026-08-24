import type {
  AuthenticationState,
  SignalDataTypeMap,
  WhatsAppBaileysAdapter,
  WhatsAppBaileysSocket,
} from './types.ts';

// Loading Baileys has a material memory cost. Keep the optional package cold
// until an enabled channel actually pairs or sends for the first time.
export class LazyWhiskeySocketsBaileysAdapter implements WhatsAppBaileysAdapter {
  #adapter: Promise<WhatsAppBaileysAdapter> | undefined;

  async initialCredentials() {
    return (await this.#load()).initialCredentials();
  }

  async serialize(value: unknown): Promise<string> {
    return (await this.#load()).serialize(value);
  }

  async deserialize(value: string): Promise<unknown> {
    return (await this.#load()).deserialize(value);
  }

  async hydrateSignalKey(type: keyof SignalDataTypeMap, value: unknown): Promise<unknown> {
    return (await this.#load()).hydrateSignalKey(type, value);
  }

  async connect(state: AuthenticationState): Promise<WhatsAppBaileysSocket> {
    return (await this.#load()).connect(state);
  }

  #load(): Promise<WhatsAppBaileysAdapter> {
    this.#adapter ??= import('./adapter.ts').then(({ WhiskeySocketsBaileysAdapter }) => (
      new WhiskeySocketsBaileysAdapter()
    ));
    return this.#adapter;
  }
}

export function permanentBaileysDisconnect(code: number | undefined): boolean {
  return code === 401 || code === 500 || code === 411 || code === 403;
}
