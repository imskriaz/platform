import { LazyWhiskeySocketsBaileysAdapter } from './lazy-adapter.ts';
import { WhatsAppBaileysSocketCoordinator } from './coordinator.ts';
import { WhatsAppBaileysNotificationDriver } from './driver.ts';
import { PostgreSQLWhatsAppBaileysStateRepository } from './repository.ts';
import { WhatsAppBaileysAdminService } from './service.ts';
import type { NotificationTransactionRunner } from '@alumnicommons/notification-contracts';

export type WhatsAppBaileysRuntime = ReturnType<typeof createWhatsAppBaileysRuntime>;

export type WhatsAppBaileysHost = {
  runTransaction: NotificationTransactionRunner;
};

export function createWhatsAppBaileysRuntime(
  host: WhatsAppBaileysHost,
  environment: NodeJS.ProcessEnv = process.env,
) {
  const repository = new PostgreSQLWhatsAppBaileysStateRepository(host.runTransaction);
  const adapter = new LazyWhiskeySocketsBaileysAdapter();
  const coordinator = new WhatsAppBaileysSocketCoordinator();
  return Object.freeze({
    driver: new WhatsAppBaileysNotificationDriver(
      repository, adapter, coordinator, environment,
    ),
    admin: new WhatsAppBaileysAdminService(
      repository, adapter, coordinator, environment,
    ),
  });
}

type RuntimeState = typeof globalThis & {
  alumniCommonsWhatsAppBaileysRuntime?: WhatsAppBaileysRuntime;
};

export function whatsappBaileysRuntime(
  host: WhatsAppBaileysHost,
  environment: NodeJS.ProcessEnv = process.env,
): WhatsAppBaileysRuntime {
  // Package validation supplies an isolated environment and host. Return a
  // disposable composition for those callers so they cannot initialize the
  // process-wide runtime before the live API or worker is composed.
  if (environment !== process.env) return createWhatsAppBaileysRuntime(host, environment);
  const state = globalThis as RuntimeState;
  state.alumniCommonsWhatsAppBaileysRuntime ??= createWhatsAppBaileysRuntime(host, environment);
  return state.alumniCommonsWhatsAppBaileysRuntime;
}
