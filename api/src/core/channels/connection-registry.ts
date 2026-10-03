import type {
  ManagedChannelConnectionProvider,
  ManagedChannelConnectionProviderDescriptor,
  ManagedChannelConnectionScope,
  ManagedChannelConnectionStatus,
  ManagedChannelConnectionRegistrationScope,
  NotificationTransactionRunner,
  NotificationTransport,
} from '@platform/notification-contracts';
import { NotificationDriverUnavailableError } from './errors.ts';
import { withTransaction } from '../../database/pool.ts';
import { HostPluginCredentialVault } from '../extensions/plugin-credential-vault.ts';

type RegisteredProvider = {
  provider: ManagedChannelConnectionProvider;
  allowedScopes: readonly ('platform' | 'network' | 'site')[];
};

export type ManagedChannelConnectionRegistration = {
  owner: string;
  allowedScopes: readonly ('platform' | 'network' | 'site')[];
  registrar(scope: ManagedChannelConnectionRegistrationScope): void;
};

export class ManagedChannelConnectionRegistry {
  readonly #providers = new Map<string, RegisteredProvider>();
  #frozen = false;

  scope(
    owner: string,
    allowedScopes: readonly ('platform' | 'network' | 'site')[],
    environment: Readonly<Record<string, string | undefined>>,
    runTransaction: NotificationTransactionRunner,
  ): ManagedChannelConnectionRegistrationScope {
    if (!validOwner(owner) || !validAllowedScopes(allowedScopes)) {
      throw new Error('Managed channel connection registration scope is invalid.');
    }
    return Object.freeze({
      runTransaction,
      credentialVault: new HostPluginCredentialVault(owner, environment),
      register: (provider: ManagedChannelConnectionProvider) => this.#register(
        owner,
        allowedScopes,
        provider,
      ),
    });
  }

  descriptors(
    type: NotificationTransport,
    scope: 'platform' | 'network' | 'site',
  ): readonly ManagedChannelConnectionProviderDescriptor[] {
    return Object.freeze([...this.#providers.values()].flatMap(({ provider, allowedScopes }) => (
      allowedScopes.includes(scope) && provider.supportedTypes.includes(type)
        ? [descriptor(provider)]
        : []
    )));
  }

  resolve(
    providerKey: string,
    type: NotificationTransport,
    scope: 'platform' | 'network' | 'site',
  ): ManagedChannelConnectionProvider {
    const registered = this.#providers.get(providerKey);
    if (!registered
      || !registered.allowedScopes.includes(scope)
      || !registered.provider.supportedTypes.includes(type)) {
      throw new NotificationDriverUnavailableError();
    }
    return registered.provider;
  }

  recover(providerKey: string, scope: ManagedChannelConnectionScope): Promise<ManagedChannelConnectionStatus> {
    const registered = this.#providers.get(providerKey);
    const ownerScope = scope.networkId === undefined ? 'platform' : 'network';
    if (!registered?.allowedScopes.includes(ownerScope) || !registered.provider.recover) {
      throw new NotificationDriverUnavailableError();
    }
    return registered.provider.recover(scope);
  }

  freeze(): this {
    this.#frozen = true;
    return this;
  }

  #register(
    owner: string,
    allowedScopes: readonly ('platform' | 'network' | 'site')[],
    provider: ManagedChannelConnectionProvider,
  ): void {
    if (this.#frozen) throw new Error('The managed channel connection registry is frozen.');
    if (!provider || typeof provider !== 'object' || Array.isArray(provider)) {
      throw new Error('Managed channel connection provider registration is invalid.');
    }
    const safeName = safeDisplayText(provider.name, 160);
    const safeNotice = provider.adminNotice === undefined
      ? undefined
      : safeDisplayText(provider.adminNotice, 500);
    if (!validOwner(owner)
      || typeof provider.providerKey !== 'string'
      || typeof provider.driverKey !== 'string'
      || !provider.providerKey.startsWith(`${owner}.`)
      || !/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)+$/u.test(provider.providerKey)
      || !/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)+$/u.test(provider.driverKey)
      || !provider.driverKey.startsWith(`${owner}.`)
      || safeName === undefined
      || !Array.isArray(provider.supportedTypes)
      || provider.supportedTypes.length < 1
      || provider.supportedTypes.length > 8
      || new Set(provider.supportedTypes).size !== provider.supportedTypes.length
      || provider.supportedTypes.some((type) => typeof type !== 'string')
      || !Array.isArray(provider.artifactKinds)
      || provider.artifactKinds.length < 1
      || provider.artifactKinds.length > 2
      || new Set(provider.artifactKinds).size !== provider.artifactKinds.length
      || provider.artifactKinds.some((kind) => kind !== 'qr' && kind !== 'pairing_code')
      || typeof provider.community !== 'boolean'
      || typeof provider.status !== 'function'
      || typeof provider.start !== 'function'
      || (provider.recover !== undefined && typeof provider.recover !== 'function')
      || typeof provider.disconnect !== 'function'
      || (provider.adminNotice !== undefined && safeNotice === undefined)) {
      throw new Error('Managed channel connection provider registration is invalid.');
    }
    if (this.#providers.size >= 64) {
      throw new Error('Managed channel connection provider limit exceeded.');
    }
    for (const type of provider.supportedTypes) {
      const count = [...this.#providers.values()].filter(({ provider: existing }) => (
        existing.supportedTypes.includes(type)
      )).length;
      if (count >= 16) throw new Error('Managed channel connection provider type limit exceeded.');
    }
    if (this.#providers.has(provider.providerKey)) {
      throw new Error(`Duplicate managed channel connection provider ${JSON.stringify(provider.providerKey)}.`);
    }
    this.#providers.set(provider.providerKey, { provider, allowedScopes: Object.freeze([...allowedScopes]) });
  }
}

export function managedChannelConnections(
  registrations: readonly ManagedChannelConnectionRegistration[] = [],
  environment: NodeJS.ProcessEnv = process.env,
  runTransaction: NotificationTransactionRunner = (context, operation) => withTransaction(
    context,
    (client) => operation(client),
  ),
): ManagedChannelConnectionRegistry {
  const registry = new ManagedChannelConnectionRegistry();
  for (const registration of registrations) {
    registration.registrar(registry.scope(
      registration.owner,
      registration.allowedScopes,
      environment,
      runTransaction,
    ));
  }
  return registry.freeze();
}

function safeDisplayText(value: unknown, maximum: number): string | undefined {
  return typeof value === 'string'
    && value.length >= 1
    && value.length <= maximum
    && value.trim() === value
    && !/[\u0000-\u001F\u007F]/u.test(value)
    ? value
    : undefined;
}

function validOwner(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z][a-z0-9_-]{1,79}$/u.test(value);
}

function validAllowedScopes(value: unknown): value is readonly ('platform' | 'network' | 'site')[] {
  return Array.isArray(value)
    && value.length >= 1
    && value.length <= 3
    && new Set(value).size === value.length
    && value.every((scope) => scope === 'platform' || scope === 'network' || scope === 'site');
}

function descriptor(provider: ManagedChannelConnectionProvider): ManagedChannelConnectionProviderDescriptor {
  return Object.freeze({
    providerKey: provider.providerKey,
    driverKey: provider.driverKey,
    name: provider.name,
    supportedTypes: Object.freeze([...provider.supportedTypes]),
    artifactKinds: Object.freeze([...provider.artifactKinds]),
    community: provider.community,
    ...(provider.adminNotice === undefined ? {} : { adminNotice: provider.adminNotice }),
  });
}
