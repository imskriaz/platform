import type { NotificationDriverRegistrationScope } from '@platform/notification-contracts';
import { whatsappBaileysRuntime } from './runtime.ts';

export function registerWhatsAppBaileysNotificationDrivers(
  registry: NotificationDriverRegistrationScope,
): void {
  registry.register(whatsappBaileysRuntime(
    { runTransaction: registry.runTransaction },
    registry.environment as NodeJS.ProcessEnv,
  ).driver);
}
