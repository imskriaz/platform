import type {
  ManagedChannelConnectionRegistrationScope,
  NotificationDriverRegistrationScope,
} from '@alumnicommons/notification-contracts';
import { WhatsAppBaileysConnectionProvider } from './connection-provider.ts';
import { registerWhatsAppBaileysNotificationDrivers } from './register.ts';
import { whatsappBaileysRuntime } from './runtime.ts';

export const registration = Object.freeze({
  registerNotificationDrivers(scope: NotificationDriverRegistrationScope): void {
    registerWhatsAppBaileysNotificationDrivers(scope);
  },
  registerManagedChannelConnections(scope: ManagedChannelConnectionRegistrationScope): void {
    const runtime = whatsappBaileysRuntime(
      { runTransaction: scope.runTransaction },
      scope.environment as NodeJS.ProcessEnv,
    );
    scope.register(new WhatsAppBaileysConnectionProvider(runtime.admin));
  },
});
