import type { PluginCredentialBinding, PluginCredentialVault } from '@platform/notification-contracts';
import { WhatsAppBaileysStateUnavailableError } from './errors.ts';
import type { WhatsAppBaileysChannel } from './types.ts';

export class WhatsAppBaileysAuthVault {
  readonly #vault: PluginCredentialVault;

  constructor(vault: PluginCredentialVault) {
    this.#vault = vault;
  }

  async seal(channel: WhatsAppBaileysChannel, metaKey: string, plaintext: string): Promise<string> {
    try {
      return await this.#vault.seal(binding(channel, metaKey), plaintext);
    } catch {
      throw new WhatsAppBaileysStateUnavailableError();
    }
  }

  async open(channel: WhatsAppBaileysChannel, metaKey: string, sealed: string): Promise<string> {
    try {
      return await this.#vault.open(binding(channel, metaKey), sealed);
    } catch {
      throw new WhatsAppBaileysStateUnavailableError();
    }
  }
}

function binding(channel: WhatsAppBaileysChannel, metaKey: string): PluginCredentialBinding {
  return Object.freeze({
    resourceId: channel.id,
    ...(channel.networkId === undefined ? {} : { networkId: channel.networkId }),
    resourceType: channel.type,
    key: metaKey,
  });
}
