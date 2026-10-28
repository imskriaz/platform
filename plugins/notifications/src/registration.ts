import { parsePluginManifest, type PluginManifest } from '@platform/extensions';
import type { NotificationDriverRegistrationScope } from '@platform/notification-contracts';
import manifestSource from '../manifest.json' with { type: 'json' };
import { NotificationsProviderDriver } from './driver.ts';

export const notificationsManifest = parsePluginManifest(manifestSource) as PluginManifest;

export const registration = Object.freeze({
  registerNotificationDrivers(scope: NotificationDriverRegistrationScope): void {
    scope.register(new NotificationsProviderDriver(scope.credentialVault, process.env, (input, init) => scope.providerHttp.request(String(input), init ?? {})));
  },
});
