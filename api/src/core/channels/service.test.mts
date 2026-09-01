import assert from 'node:assert/strict';
import test from 'node:test';
import type { TenantContext } from '../tenancy/resolver.ts';
import {
  NotificationSendFailedError,
  type NotificationChannelDriver,
} from '@platform/notification-contracts';
import { DeliveryPayloadVault } from './payload-vault.ts';
import { NotificationChannelDriverRegistry } from './registry.ts';
import { NotificationDeliveryService } from './service.ts';
import { createCoreHooks, type CoreHooks } from '../extensions/core-hooks.ts';
import type { DeliveryClaim, DeliveryRecord, NotificationDeliveryRepositoryContract } from './types.ts';

const tenant: TenantContext = {
  network_id: '3', network_name: 'Network', site_id: '31', site_name: 'Site', site_icon_url: null,
  url: 'https://example.com', origin: 'https://example.com', path_prefix: '/', scope: 'site',
  status: 'public',
};
const channel = {
  id: '9', networkId: '3', effectiveNetworkId: '3', channelKey: 'core.mail', type: 'mail' as const,
  driverKey: 'test.mail', senderIdentity: 'hello@example.com', metadata: {},
};
const input = {
  type: 'mail' as const, recipient: 'MEMBER@example.com', recipientUserId: '101',
  notificationType: 'core.test.message', subject: 'Hello', body: 'A bounded message.',
  idempotencyKey: 'test.message.1',
};
const environment = {
  NOTIFICATION_PAYLOAD_KEYS: JSON.stringify({ current: Buffer.alloc(32, 7).toString('base64url') }),
  NOTIFICATION_PAYLOAD_CURRENT_KEY: 'current',
  NOTIFICATION_REQUEST_HASH_KEY: 'r'.repeat(32),
};

test('sends through the immutable channel snapshot and records provider acceptance', async () => {
  const calls: string[] = [];
  const repository = stubRepository({
    markSent: async (claimed, providerId) => { calls.push(`${claimed.id}:${providerId}`); },
  });
  const service = serviceWith(repository, {
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async (_channel, message) => {
      assert.equal(message.to, 'MEMBER@example.com');
      assert.equal(message.from, 'hello@example.com');
      assert.match(message.idempotencyKey, /^[0-9a-f]{64}$/u);
      return { providerMessageId: 'provider-7' };
    },
  });
  assert.deepEqual(await service.sendNotification(tenant, input), {
    notificationId: '44', status: 'sent', providerMessageId: 'provider-7', deduplicated: false,
  });
  assert.deepEqual(calls, ['44:provider-7']);
});

test('queues without making a synchronous provider attempt', async () => {
  let sends = 0;
  const repository = stubRepository({
    reserve: async () => ({ id: '44', requestHash: 'a'.repeat(64), status: 'pending', claimed: false, created: true }),
  });
  const service = serviceWith(repository, {
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async () => { sends += 1; return {}; },
  });
  assert.deepEqual(await service.sendNotification(tenant, { ...input, deliveryMode: 'queued' }), {
    notificationId: '44', status: 'in_progress', deduplicated: false,
  });
  assert.equal(sends, 0);
});

test('prepares queued delivery before reserving it on the caller transaction', async () => {
  const client = {} as never;
  let receivedClient: unknown;
  let hookCalls = 0;
  const repository = stubRepository({
    reserveInTransaction: async (candidate, _tenant, notification, claimImmediately) => {
      receivedClient = candidate;
      assert.equal(notification.deliveryMode, 'queued');
      assert.equal(notification.recipientUserId, '101');
      assert.match(notification.requestHash, /^[a-f0-9]{64}$/u);
      assert.equal(claimImmediately, false);
      return { id: '44', requestHash: notification.requestHash, status: 'pending', claimed: false, created: true };
    },
  });
  const service = serviceWith(repository, {
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true, send: async () => ({}),
  }, undefined, createCoreHooks([(scope) => {
    scope.addFilter('core.notifications.delivery.before_enqueue', (message) => {
      hookCalls += 1;
      return message;
    });
  }]));

  const { recipientUserId: _recipientUserId, ...unboundInput } = input;
  const prepared = await service.prepareQueuedNotification(tenant, { ...unboundInput, deliveryMode: 'queued' });
  assert.deepEqual(await service.reservePreparedQueuedInTransaction(client, tenant, prepared, '101'), {
    notificationId: '44', status: 'in_progress', deduplicated: false,
  });
  assert.equal(receivedClient, client);
  assert.equal(hookCalls, 1);
  await assert.rejects(
    service.prepareQueuedNotification(tenant, unboundInput),
    /must be queued/u,
  );
  assert.equal(hookCalls, 2);
});

test('fails closed when a preparation hook attempts to bind a recipient user', async () => {
  const service = serviceWith(stubRepository({}), {
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true, send: async () => ({}),
  }, undefined, createCoreHooks([(scope) => {
    scope.addFilter('core.notifications.delivery.before_enqueue', (message) => ({
      ...message,
      recipientUserId: '999',
    }));
  }]));
  const { recipientUserId: _recipientUserId, ...unboundInput } = input;

  await assert.rejects(
    service.prepareQueuedNotification(tenant, { ...unboundInput, deliveryMode: 'queued' }),
    /cannot bind its recipient user/u,
  );
});

test('does not contact a provider when the repository kill-switch terminalizes queued work', async () => {
  let sends = 0;
  const repository = stubRepository({
    discoverDueNetworks: async () => ['3'],
    claimDue: async () => [],
  });
  const service = serviceWith(repository, {
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async () => { sends += 1; return {}; },
  });

  assert.deepEqual(await service.processOutboxBatch(8), {
    processed: 0, sent: 0, terminalFailures: 0, retryableFailures: 0,
  });
  assert.equal(sends, 0);
});

test('applies the compiled delivery filter before validation and durable reservation', async () => {
  let reservedBody = '';
  const repository = stubRepository({
    reserve: async (_tenant, notification) => {
      reservedBody = notification.body;
      return { id: '44', requestHash: 'a'.repeat(64), status: 'pending', claimed: false, created: true };
    },
  });
  const hooks = createCoreHooks([(scope) => {
    scope.addFilter('core.notifications.delivery.before_enqueue', (message) => ({
      ...message,
      body: `${message.body} Filtered.`,
    }));
  }]);
  const service = serviceWith(repository, {
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async () => ({}),
  }, undefined, hooks);

  await service.sendNotification(tenant, { ...input, deliveryMode: 'queued' });
  assert.equal(reservedBody, 'A bounded message. Filtered.');
});

test('schedules retryable failure with exponential jitter and terminalizes rejection', async () => {
  const retryDates: Date[] = [];
  let terminal = 0;
  const retryRepository = stubRepository({
    scheduleRetry: async (_claim, next) => { retryDates.push(next); return 'pending'; },
  });
  const retryService = serviceWith(retryRepository, {
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async () => { throw new NotificationSendFailedError('temporary', true); },
  }, { now: () => 1_000, random: () => 0.5 });
  await assert.rejects(retryService.sendNotification(tenant, input), NotificationSendFailedError);
  assert.equal(retryDates[0]?.getTime(), 6_000);

  const terminalRepository = stubRepository({ markFailed: async () => { terminal += 1; } });
  const terminalService = serviceWith(terminalRepository, {
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async () => { throw new NotificationSendFailedError('rejected', false); },
  });
  await assert.rejects(terminalService.sendNotification(tenant, input), NotificationSendFailedError);
  assert.equal(terminal, 1);
});

test('does not misclassify durable acknowledgement failure after provider acceptance', async () => {
  let markedFailed = false;
  const repository = stubRepository({
    markSent: async () => { throw new Error('database unavailable'); },
    markFailed: async () => { markedFailed = true; },
  });
  const service = serviceWith(repository, {
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async () => ({ providerMessageId: 'accepted-1' }),
  });
  await assert.rejects(service.sendNotification(tenant, input), /database unavailable/u);
  assert.equal(markedFailed, false);
});

test('processes fair bounded outbox slices and contains provider failures', async () => {
  const claims = [claim('44', 1), claim('45', 10)];
  const shares: number[] = [];
  const scheduled: string[] = [];
  const failed: string[] = [];
  const repository = stubRepository({
    discoverDueNetworks: async () => ['3', '4'],
    discoverCleanupNetworks: async () => ['5'],
    claimDue: async (networkId, limit) => {
      shares.push(limit);
      return networkId === '3' ? claims : [];
    },
    scheduleRetry: async (item) => { scheduled.push(item.id); return item.attemptCount >= 10 ? 'failed' : 'pending'; },
    markFailed: async (item) => { failed.push(item.id); },
  });
  let attempts = 0;
  const service = serviceWith(repository, {
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async () => {
      attempts += 1;
      throw new NotificationSendFailedError('temporary', true);
    },
  });
  assert.deepEqual(await service.processOutboxBatch(16), {
    processed: 2, sent: 0, terminalFailures: 1, retryableFailures: 1,
  });
  assert.equal(attempts, 2);
  assert.deepEqual(scheduled.sort(), ['44', '45']);
  assert.deepEqual(failed, []);
  assert.deepEqual(shares, [4, 6]);
});

test('claims the next delivery wave only after the current wave settles', async () => {
  const pendingClaims = Array.from({ length: 9 }, (_value, index) => claim(String(100 + index)));
  let claimCalls = 0;
  let started = 0;
  let releaseFirstWave: (() => void) | undefined;
  let firstWaveStarted: (() => void) | undefined;
  const firstWaveGate = new Promise<void>((resolve) => { releaseFirstWave = resolve; });
  const startedGate = new Promise<void>((resolve) => { firstWaveStarted = resolve; });
  const repository = stubRepository({
    discoverDueNetworks: async () => ['3'],
    claimDue: async (_networkId, limit) => {
      claimCalls += 1;
      return pendingClaims.splice(0, limit);
    },
  });
  const service = serviceWith(repository, {
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async () => {
      started += 1;
      if (started === 8) firstWaveStarted?.();
      if (started <= 8) await firstWaveGate;
      return {};
    },
  });

  const processing = service.processOutboxBatch(9);
  await startedGate;
  assert.equal(claimCalls, 1);
  assert.equal(started, 8);

  releaseFirstWave?.();
  assert.deepEqual(await processing, {
    processed: 9, sent: 9, terminalFailures: 0, retryableFailures: 0,
  });
  assert.equal(claimCalls, 2);
});

test('a non-settling Plugin driver cannot block the outbox worker', async () => {
  const failed: string[] = [];
  let aborted = false;
  const repository = stubRepository({
    discoverDueNetworks: async () => ['3'],
    claimDue: async () => [claim('49')],
    markFailed: async (item) => { failed.push(item.id); },
  });
  const driver: NotificationChannelDriver = {
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async (_channel, _message, context) => {
      context.signal.addEventListener('abort', () => { aborted = true; }, { once: true });
      return new Promise(() => undefined);
    },
  };
  const service = new NotificationDeliveryService(
    repository,
    registry(driver),
    environment,
    { now: () => 1_000, random: () => 0.5 },
    undefined,
    20,
  );

  assert.deepEqual(await service.processOutboxBatch(1), {
    processed: 1, sent: 0, terminalFailures: 1, retryableFailures: 0,
  });
  assert.equal(aborted, true);
  assert.deepEqual(failed, ['49']);
});

test('advances and wraps independent delivery and cleanup Network cursors', async () => {
  const dueAfter: Array<string | undefined> = [];
  const cleanupAfter: Array<string | undefined> = [];
  let discovery = 0;
  const repository = stubRepository({
    discoverDueNetworks: async (_limit, afterNetworkId) => {
      dueAfter.push(afterNetworkId);
      discovery += 1;
      return discovery === 1 ? ['11', '19'] : ['23', '2'];
    },
    discoverCleanupNetworks: async (_limit, afterNetworkId) => {
      cleanupAfter.push(afterNetworkId);
      return cleanupAfter.length === 1 ? ['7'] : ['17', '3'];
    },
    claimDue: async () => [],
  });
  const service = serviceWith(repository, {
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true, send: async () => ({}),
  });

  await service.processOutboxBatch(16);
  await service.processOutboxBatch(16);

  assert.deepEqual(dueAfter, [undefined, '19']);
  assert.deepEqual(cleanupAfter, [undefined, '7']);
});

test('fails availability closed without the durable payload key ring', async () => {
  const repository = stubRepository({});
  const service = new NotificationDeliveryService(repository, registry({
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true, send: async () => ({}),
  }), {});
  assert.equal(await service.available(tenant, 'mail'), false);
});

test('resolves drivers from the latest atomically replaced registry snapshot', async () => {
  const repository = stubRepository({
    resolveChannel: async () => channel,
  });
  let drivers = registry({
    key: 'test.mail', supportedTypes: ['mail'], ready: () => false, send: async () => ({}),
  });
  const service = new NotificationDeliveryService(repository, () => drivers, environment);
  assert.equal(await service.available(tenant, 'mail'), false);
  drivers = registry({
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true, send: async () => ({}),
  });
  assert.equal(await service.available(tenant, 'mail'), true);
});

test('dispatches a bounded Plugin-defined custom transport through its compiled driver', async () => {
  const customChannel = {
    id: '12', networkId: '3', effectiveNetworkId: '3', channelKey: 'acme.chat', type: 'acme.chat' as const,
    driverKey: 'acme.chat-api', metadata: {},
  };
  const binding = {
    id: '46', networkId: '3', siteId: '31', channelId: '12', requestHash: 'b'.repeat(64),
    idempotencyKey: 'custom.46', attemptCount: 1,
    leaseToken: '00000000-0000-4000-8000-000000000046',
  };
  const customClaim = {
    ...binding,
    encryptedPayload: new DeliveryPayloadVault(environment).seal(binding, {
      channel: customChannel,
      message: { type: 'acme.chat', to: 'room:alumni', body: 'Hello room' },
    }),
  };
  const repository = stubRepository({
    reserve: async () => ({
      id: '46', requestHash: binding.requestHash, status: 'sending',
      claimed: true, created: true, claim: customClaim,
    }),
  });
  let sentTo = '';
  const service = serviceWith(repository, {
    key: 'acme.chat-api', supportedTypes: ['acme.chat'], ready: () => true,
    send: async (_configured, message) => { sentTo = message.to; return {}; },
  });
  await service.sendNotification(tenant, {
    type: 'acme.chat', recipient: 'room:alumni', notificationType: 'acme.chat.message',
    body: 'Hello room', idempotencyKey: 'custom.46',
  });
  assert.equal(sentTo, 'room:alumni');
});

test('retries a payload after an operator restores its retired encryption key', async () => {
  const oldKey = Buffer.alloc(32, 4).toString('base64url');
  const currentKey = Buffer.alloc(32, 8).toString('base64url');
  const oldEnvironment = {
    NOTIFICATION_PAYLOAD_KEYS: JSON.stringify({ old: oldKey }),
    NOTIFICATION_PAYLOAD_CURRENT_KEY: 'old', NOTIFICATION_REQUEST_HASH_KEY: 'r'.repeat(32),
  };
  const binding = {
    id: '47', networkId: '3', siteId: '31', channelId: channel.id,
    requestHash: 'c'.repeat(64), idempotencyKey: 'rotation.47', attemptCount: 1,
    leaseToken: '00000000-0000-4000-8000-000000000047',
  };
  const encryptedPayload = new DeliveryPayloadVault(oldEnvironment).seal(binding, {
    channel, message: { type: 'mail', to: 'MEMBER@example.com', subject: 'Hello', body: 'Recover me' },
  });
  const claimed = { ...binding, encryptedPayload };
  let scheduled = 0;
  const missingKeyRepository = stubRepository({
    discoverDueNetworks: async () => ['3'], claimDue: async () => [claimed],
    scheduleRetry: async () => { scheduled += 1; return 'pending'; },
  });
  const driver = {
    key: 'test.mail', supportedTypes: ['mail'] as const, ready: () => true,
    send: async () => ({}),
  };
  const missingKeyEnvironment = {
    NOTIFICATION_PAYLOAD_KEYS: JSON.stringify({ current: currentKey }),
    NOTIFICATION_PAYLOAD_CURRENT_KEY: 'current', NOTIFICATION_REQUEST_HASH_KEY: 'r'.repeat(32),
  };
  const missingKeyService = new NotificationDeliveryService(
    missingKeyRepository, registry(driver), missingKeyEnvironment,
  );
  assert.equal((await missingKeyService.processOutboxBatch(1)).retryableFailures, 1);
  assert.equal(scheduled, 1);

  let sent = 0;
  const restoredRepository = stubRepository({
    discoverDueNetworks: async () => ['3'], claimDue: async () => [{ ...claimed, attemptCount: 2 }],
    markSent: async () => { sent += 1; },
  });
  const restoredEnvironment = {
    NOTIFICATION_PAYLOAD_KEYS: JSON.stringify({ old: oldKey, current: currentKey }),
    NOTIFICATION_PAYLOAD_CURRENT_KEY: 'current', NOTIFICATION_REQUEST_HASH_KEY: 'r'.repeat(32),
  };
  const restoredService = new NotificationDeliveryService(restoredRepository, registry(driver), restoredEnvironment);
  assert.equal((await restoredService.processOutboxBatch(1)).sent, 1);
  assert.equal(sent, 1);
});

function serviceWith(
  repository: NotificationDeliveryRepositoryContract,
  driver: NotificationChannelDriver,
  clock = { now: Date.now, random: Math.random },
  hooks?: CoreHooks,
) {
  return new NotificationDeliveryService(repository, registry(driver), environment, clock, hooks);
}

function claim(id: string, attemptCount = 1): DeliveryClaim {
  const binding = {
    id, networkId: '3', siteId: '31', channelId: channel.id,
    requestHash: 'a'.repeat(64), idempotencyKey: `test.${id}`,
    attemptCount, leaseToken: `00000000-0000-4000-8000-${id.padStart(12, '0')}`,
  };
  return {
    ...binding,
    encryptedPayload: new DeliveryPayloadVault(environment).seal(binding, {
      channel,
      message: { type: 'mail', to: 'MEMBER@example.com', from: 'hello@example.com', subject: 'Hello', body: 'A bounded message.' },
    }),
  };
}

function registry(driver: NotificationChannelDriver) {
  const result = new NotificationChannelDriverRegistry();
  result.register(driver);
  return result.freeze();
}

function stubRepository(overrides: Partial<NotificationDeliveryRepositoryContract>): NotificationDeliveryRepositoryContract {
  const claimed = claim('44');
  const reservation: DeliveryRecord = {
    id: claimed.id, requestHash: claimed.requestHash, status: 'sending',
    claimed: true, created: true, claim: claimed,
  };
  return {
    resolveChannel: async () => channel,
    reserveInTransaction: async () => reservation,
    reserve: async () => reservation,
    discoverDueNetworks: async () => [],
    discoverCleanupNetworks: async () => [],
    claimDue: async () => [],
    markSent: async () => undefined,
    scheduleRetry: async () => 'pending',
    markFailed: async () => undefined,
    cleanupTerminal: async () => 0,
    ...overrides,
  };
}
