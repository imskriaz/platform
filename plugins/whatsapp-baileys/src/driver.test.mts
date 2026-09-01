import assert from 'node:assert/strict';
import test from 'node:test';
import {
  WHATSAPP_BAILEYS_QUEUE_WAIT_TIMEOUT_MS,
  WhatsAppBaileysSocketCoordinator,
} from './coordinator.ts';
import {
  deterministicMessageId,
  recipientJid,
  WHATSAPP_BAILEYS_DELIVERY_BOUNDS,
  WhatsAppBaileysNotificationDriver,
} from './driver.ts';
import type {
  WhatsAppBaileysAdapter,
  WhatsAppBaileysAuthStore,
  WhatsAppBaileysStateRepositoryContract,
} from './types.ts';
import { WhatsAppBaileysStateUnavailableError } from './errors.ts';
import type { PluginCredentialVault } from '@platform/notification-contracts';

const credentialVault = {} as PluginCredentialVault;

const channel = {
  id: '8', networkId: '3', channelKey: 'core.whatsapp', type: 'whatsapp' as const,
  driverKey: 'whatsapp-baileys.web', metadata: {},
};

test('maps E.164 recipients to JIDs and reuses a deterministic provider message id', async () => {
  const sends: unknown[][] = [];
  let released = 0;
  const repository = {
    acquireLease: async () => true,
    releaseLease: async () => { released += 1; },
    clearAuthState: async () => undefined,
  } as unknown as WhatsAppBaileysStateRepositoryContract;
  const socket = {
    onConnectionUpdate: () => () => undefined,
    onCredentialsUpdate: () => () => undefined,
    waitUntilOpen: async () => undefined,
    sendText: async (...values: unknown[]) => { sends.push(values); return undefined; },
    close: async () => undefined,
  };
  const adapter = { connect: () => socket } as unknown as WhatsAppBaileysAdapter;
  const auth = {
    state: { creds: { registered: true }, keys: {} },
    updateCredentials: async () => undefined,
    flush: async () => undefined,
  } as unknown as WhatsAppBaileysAuthStore;
  const driver = new WhatsAppBaileysNotificationDriver(
    repository, adapter, new WhatsAppBaileysSocketCoordinator(), credentialVault, async () => auth,
  );
  const result = await driver.send(channel, {
    idempotencyKey: 'a'.repeat(64), type: 'whatsapp', to: '+8801700000000', body: 'Hello',
  });
  assert.equal(sends[0]?.[0], '8801700000000@s.whatsapp.net');
  assert.equal(sends[0]?.[2], deterministicMessageId('a'.repeat(64)));
  assert.equal(result.providerMessageId, sends[0]?.[2]);
  assert.equal(released, 1);
  assert.equal(recipientJid('+14155552671'), '14155552671@s.whatsapp.net');
});

test('fails terminally and disables the channel when durable auth state is absent', async () => {
  let invalidated = 0;
  const repository = {
    acquireLease: async () => true,
    releaseLease: async () => undefined,
    clearAuthState: async () => { invalidated += 1; },
  } as unknown as WhatsAppBaileysStateRepositoryContract;
  const auth = {
    state: { creds: { registered: false }, keys: {} },
    updateCredentials: async () => undefined,
    flush: async () => undefined,
  } as unknown as WhatsAppBaileysAuthStore;
  const driver = new WhatsAppBaileysNotificationDriver(
    repository, {} as WhatsAppBaileysAdapter, new WhatsAppBaileysSocketCoordinator(), credentialVault, async () => auth,
  );
  await assert.rejects(
    driver.send(channel, {
      idempotencyKey: 'b'.repeat(64), type: 'whatsapp', to: '+8801700000000', body: 'Hello',
    }),
    (error: unknown) => error instanceof Error
      && (error as { retryable?: unknown }).retryable === false,
  );
  assert.equal(invalidated, 1);
});

test('retries without clearing credentials when encrypted state is temporarily unavailable', async () => {
  let invalidated = 0;
  const repository = {
    acquireLease: async () => true,
    releaseLease: async () => undefined,
    clearAuthState: async () => { invalidated += 1; },
  } as unknown as WhatsAppBaileysStateRepositoryContract;
  const driver = new WhatsAppBaileysNotificationDriver(
    repository,
    {} as WhatsAppBaileysAdapter,
    new WhatsAppBaileysSocketCoordinator(),
    credentialVault,
    async () => { throw new WhatsAppBaileysStateUnavailableError(); },
  );

  await assert.rejects(
    driver.send(channel, {
      idempotencyKey: 'c'.repeat(64), type: 'whatsapp', to: '+8801700000000', body: 'Hello',
    }),
    (error: unknown) => error instanceof Error
      && (error as { retryable?: unknown }).retryable === true,
  );
  assert.equal(invalidated, 0);
});

test('closes the socket when the host delivery deadline is aborted', async () => {
  let closed = 0;
  let released = 0;
  const repository = {
    acquireLease: async () => true,
    releaseLease: async () => { released += 1; },
    clearAuthState: async () => undefined,
  } as unknown as WhatsAppBaileysStateRepositoryContract;
  const socket = {
    onConnectionUpdate: () => () => undefined,
    onCredentialsUpdate: () => () => undefined,
    waitUntilOpen: async () => undefined,
    sendText: () => new Promise<string>(() => undefined),
    close: async () => { closed += 1; },
  };
  const auth = {
    state: { creds: { registered: true }, keys: {} },
    updateCredentials: async () => undefined,
    flush: async () => undefined,
  } as unknown as WhatsAppBaileysAuthStore;
  const controller = new AbortController();
  const driver = new WhatsAppBaileysNotificationDriver(
    repository,
    { connect: async () => socket } as unknown as WhatsAppBaileysAdapter,
    new WhatsAppBaileysSocketCoordinator(),
    credentialVault,
    async () => auth,
  );
  const sending = driver.send(channel, {
    idempotencyKey: 'd'.repeat(64), type: 'whatsapp', to: '+8801700000000', body: 'Hello',
  }, { signal: controller.signal, deadlineAt: Date.now() + 30_000 });
  setImmediate(() => controller.abort());

  await assert.rejects(sending, (error: unknown) => error instanceof Error
    && (error as { retryable?: unknown }).retryable === true);
  assert.equal(closed, 1);
  assert.equal(released, 1);
});

test('rejects non-E.164 recipients before opening a socket', () => {
  assert.throws(() => recipientJid('01700000000'), /invalid/u);
  assert.equal(deterministicMessageId('same'), deterministicMessageId('same'));
});

test('bounds queue and provider work below both channel and outbox leases', () => {
  const providerWork = WHATSAPP_BAILEYS_DELIVERY_BOUNDS.openTimeoutMs
    + WHATSAPP_BAILEYS_DELIVERY_BOUNDS.sendTimeoutMs
    + WHATSAPP_BAILEYS_DELIVERY_BOUNDS.closeTimeoutMs
    + WHATSAPP_BAILEYS_DELIVERY_BOUNDS.databaseMarginMs;
  assert.ok(providerWork < WHATSAPP_BAILEYS_DELIVERY_BOUNDS.leaseMs);
  assert.ok(WHATSAPP_BAILEYS_QUEUE_WAIT_TIMEOUT_MS + providerWork < 75_000);
});
