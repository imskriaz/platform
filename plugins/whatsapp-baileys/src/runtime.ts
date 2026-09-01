import { LazyWhiskeySocketsBaileysAdapter } from './lazy-adapter.ts';
import { WhatsAppBaileysSocketCoordinator } from './coordinator.ts';
import { WhatsAppBaileysNotificationDriver } from './driver.ts';
import { PostgreSQLWhatsAppBaileysStateRepository } from './repository.ts';
import { WhatsAppBaileysAdminService } from './service.ts';
import type { NotificationTransactionRunner, PluginCredentialVault } from '@platform/notification-contracts';

export type WhatsAppBaileysRuntime = ReturnType<typeof createWhatsAppBaileysRuntime>;

const runtimes = new WeakMap<PluginCredentialVault, WhatsAppBaileysRuntime>();

export type WhatsAppBaileysHost = {
  runTransaction: NotificationTransactionRunner;
  credentialVault: PluginCredentialVault;
};

export function createWhatsAppBaileysRuntime(
  host: WhatsAppBaileysHost,
) {
  const repository = new PostgreSQLWhatsAppBaileysStateRepository(host.runTransaction);
  const adapter = new LazyWhiskeySocketsBaileysAdapter();
  const coordinator = new WhatsAppBaileysSocketCoordinator();
  return Object.freeze({
    driver: new WhatsAppBaileysNotificationDriver(
      repository, adapter, coordinator, host.credentialVault,
    ),
    admin: new WhatsAppBaileysAdminService(
      repository, adapter, coordinator, host.credentialVault,
    ),
  });
}

export function whatsappBaileysRuntime(
  host: WhatsAppBaileysHost,
): WhatsAppBaileysRuntime {
  const existing = runtimes.get(host.credentialVault);
  if (existing) return existing;
  const runtime = createWhatsAppBaileysRuntime(host);
  runtimes.set(host.credentialVault, runtime);
  return runtime;
}
