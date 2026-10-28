import { NotificationDriverUnavailableError } from './errors.ts';
import type {
  NotificationChannelDriver,
  NotificationDriverRegistrationScope,
  NotificationTransactionRunner,
  NotificationTransport,
} from '@platform/notification-contracts';
import { validNotificationTransport } from './validation.ts';
import { HostPluginCredentialVault } from '../extensions/plugin-credential-vault.ts';
import { notificationProviderHttp } from './http-driver.ts';

export class NotificationChannelDriverRegistry {
  private readonly drivers = new Map<string, NotificationChannelDriver>();
  private readonly owners = new Map<string, { owner: string; allowedScopes: readonly ('platform' | 'network' | 'site')[] }>();
  private frozen = false;

  register(driver: NotificationChannelDriver): void {
    const key = driver && typeof driver === 'object' && typeof driver.key === 'string' ? driver.key : '';
    this.registerOwned(key.split('.', 1)[0] ?? '', ['platform', 'network', 'site'], driver);
  }

  scope(
    owner: string,
    allowedScopes: readonly ('platform' | 'network' | 'site')[],
    environment: Readonly<Record<string, string | undefined>> = {},
    runTransaction: NotificationTransactionRunner = async () => {
      throw new Error('Notification driver transaction access is unavailable.');
    },
  ): NotificationDriverRegistrationScope {
    if (!/^[a-z][a-z0-9_-]{1,79}$/u.test(owner)
      || !Array.isArray(allowedScopes)
      || allowedScopes.length < 1
      || allowedScopes.length > 3
      || new Set(allowedScopes).size !== allowedScopes.length
      || allowedScopes.some((scope) => scope !== 'platform' && scope !== 'network' && scope !== 'site')) {
      throw new Error('Notification driver owners must be stable Plugin keys.');
    }
    return Object.freeze({
      runTransaction,
      credentialVault: new HostPluginCredentialVault(owner, environment),
      providerHttp: notificationProviderHttp(environment),
      register: (driver: NotificationChannelDriver) => this.registerOwned(owner, allowedScopes, driver),
    });
  }

  private registerOwned(
    owner: string,
    allowedScopes: readonly ('platform' | 'network' | 'site')[],
    driver: NotificationChannelDriver,
  ): void {
    if (this.frozen) throw new Error('The notification driver registry is frozen.');
    if (!driver || typeof driver !== 'object' || Array.isArray(driver)
      || typeof driver.key !== 'string'
      || !/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)+$/u.test(driver.key)) {
      throw new Error('Notification driver keys must be stable namespaced identifiers.');
    }
    if (!Array.isArray(driver.supportedTypes) || driver.supportedTypes.length === 0) {
      throw new Error('Notification drivers must declare at least one transport.');
    }
    if (driver.configurationMode !== undefined
      && driver.configurationMode !== 'manual'
      && driver.configurationMode !== 'managed') {
      throw new Error('Notification driver configuration mode must be manual or managed.');
    }
    if (
      driver.supportedTypes.length > 16
      || new Set(driver.supportedTypes).size !== driver.supportedTypes.length
      || driver.supportedTypes.some((type) => (
        typeof type !== 'string' || !validNotificationTransport(type)
      ))
    ) throw new Error('Notification driver transports must be unique bounded canonical keys.');
    if (typeof driver.ready !== 'function' || typeof driver.send !== 'function') {
      throw new Error('Notification drivers must implement ready and send.');
    }
    if (!driver.key.startsWith(`${owner}.`)) {
      throw new Error(`Notification driver ${driver.key} must be owned by ${owner}.`);
    }
    if (this.drivers.has(driver.key)) {
      throw new Error(`Notification driver ${driver.key} is already registered.`);
    }
    this.drivers.set(driver.key, driver);
    this.owners.set(driver.key, { owner, allowedScopes: Object.freeze([...allowedScopes]) });
  }

  freeze(): this {
    this.frozen = true;
    return this;
  }

  resolve(key: string, type: NotificationTransport): NotificationChannelDriver {
    const driver = this.drivers.get(key);
    if (!driver || !driver.supportedTypes.includes(type)) {
      throw new NotificationDriverUnavailableError();
    }
    return driver;
  }

  owner(key: string): string | undefined {
    return this.owners.get(key)?.owner;
  }

  supportsScope(key: string, scope: 'platform' | 'network'): boolean {
    return this.owners.get(key)?.allowedScopes.includes(scope) ?? false;
  }
}
