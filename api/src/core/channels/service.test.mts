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
import { TaskHandlerUnresponsiveError } from '../tasks/worker.ts';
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

test('private source adapters fence delivery and dispose bytes after acceptance, revocation and retry', async () => {
  const source = { owner: 'forms', resourceId: '7', eventId: 'response-1' };
  const claimed = claim('61');
  const vault = new DeliveryPayloadVault(environment);
  claimed.encryptedPayload = vault.seal(claimed, { ...vault.open(claimed, claimed.encryptedPayload), source, attachments: [{ id: 'private-1' }] });
  let content = Buffer.from('private bytes'); let sends = 0; let checks = 0; let revoked = false; let rejectProvider = false;
  const repository = stubRepository({ discoverDueNetworks: async () => ['3'], claimDue: async () => [claimed] });
  const service = serviceWith(repository, { key: 'test.mail', supportedTypes: ['mail'], ready: () => true, send: async (_channel, message) => {
    sends += 1; assert.equal(message.attachments?.[0]?.content, content); assert.equal(Buffer.from(message.attachments![0]!.content).toString(), 'private bytes');
    if (rejectProvider) throw new NotificationSendFailedError('Retry', true);
    return { providerMessageId: 'accepted' };
  } });
  service.registerSourceResolver('forms', {
    assertActive: async (candidate, scope) => { assert.deepEqual(candidate, source); assert.equal(scope.networkId, '3'); assert.equal(scope.siteId, '31'); checks += 1; if (revoked && checks % 2 === 0) throw new NotificationSendFailedError('Redacted'); },
    resolveAttachments: async (_source, references) => { assert.deepEqual(references, [{ id: 'private-1' }]); return [{ name: 'private.txt', contentType: 'text/plain', content }]; },
  });
  assert.equal((await service.processOutboxBatch(1)).sent, 1); assert.equal(sends, 1); assert.deepEqual(content, Buffer.alloc(content.length));
  content = Buffer.from('private bytes'); rejectProvider = true;
  assert.equal((await service.processOutboxBatch(1)).retryableFailures, 1); assert.deepEqual(content, Buffer.alloc(content.length));
  content = Buffer.from('private bytes'); rejectProvider = false; revoked = true;
  assert.equal((await service.processOutboxBatch(1)).terminalFailures, 1); assert.equal(sends, 2); assert.deepEqual(content, Buffer.alloc(content.length));
  const missing = serviceWith(repository, { key: 'test.mail', supportedTypes: ['mail'], ready: () => true, send: async () => { throw new Error('must not send'); } });
  assert.equal((await missing.processOutboxBatch(1)).terminalFailures, 1);
  assert.throws(() => service.registerSourceResolver('forms', {} as never), /duplicate/u);
});

test('notification filters cannot strip source revocation or replace private references', async () => {
  const service = serviceWith(stubRepository({}), { key: 'test.mail', supportedTypes: ['mail'], ready: () => true, send: async () => ({}) }, undefined,
    createCoreHooks([(hooks) => { hooks.addFilter('core.notifications.delivery.before_enqueue', (message) => ({ ...message, source: undefined })); }]));
  await assert.rejects(service.prepareQueuedNotification(tenant, { type: 'mail', recipient: 'a@example.test', subject: 'Private', body: 'Body', notificationType: 'forms.submission', idempotencyKey: 'private.1',
    sensitive: true, deliveryMode: 'queued', source: { owner: 'forms', resourceId: '7', eventId: 'response-1' } }), /private source identity/u);
});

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

test('a non-settling Plugin driver poisons the runtime without inventing rejection or retry', async () => {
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
    { ...environment, TASK_CANCELLATION_GRACE_MS: '250' },
    { now: () => 1_000, random: () => 0.5 },
    undefined,
    20,
    () => undefined,
  );

  await assert.rejects(() => service.processOutboxBatch(1), TaskHandlerUnresponsiveError);
  await assert.rejects(() => service.processOutboxBatch(1), TaskHandlerUnresponsiveError);
  assert.equal(aborted, true);
  assert.deepEqual(failed, []);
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
    renew: async () => true,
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
    leaseExpiresAt: new Date(Date.now() + 120_000),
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
    leaseExpiresAt: new Date(Date.now() + 120_000),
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

test('cancelled background delivery starts no work and finishes already claimed waves before stopping', async () => {
  const controller = new AbortController();
  let discoveries = 0;
  let claims = 0;
  let sent = 0;
  const repository = stubRepository({
    discoverDueNetworks: async () => { discoveries += 1; return ['3']; },
    claimDue: async (_network, count) => { claims += 1; return Array.from({ length: count }, (_, index) => claim(String(50 + index))); },
    markSent: async () => { sent += 1; },
  });
  const service = serviceWith(repository, { key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async () => { controller.abort(); return {}; } });
  await assert.rejects(() => service.processOutboxBatch(16, controller.signal));
  assert.equal(claims, 1);
  assert.ok(sent > 0);
  assert.equal(discoveries, 1);
  await assert.rejects(() => service.processOutboxBatch(16, controller.signal));
  assert.equal(discoveries, 1);
});

test('renews outbox ownership throughout slow acceptance and releases renewal timers', async () => {
  let renewals = 0;
  let sent = 0;
  const repository = stubRepository({
    renew: async () => { renewals += 1; return true; },
    markSent: async () => { sent += 1; },
  });
  const service = new NotificationDeliveryService(repository, registry({
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async () => { await new Promise((resolve) => setTimeout(resolve, 560)); return {}; },
  }), { ...environment, TASK_LEASE_MS: '1000', TASK_RENEW_MS: '250' });
  await service.sendNotification(tenant, input);
  assert.ok(renewals >= 3);
  assert.equal(sent, 1);
  const previous = renewals;
  await new Promise((resolve) => setTimeout(resolve, 280));
  assert.equal(renewals, previous);
});

test('expiry fences providers before starting and lease loss cancels active work without false failure', async () => {
  let sends = 0;
  let writes = 0;
  const neverOwned = new NotificationDeliveryService(stubRepository({ renew: async () => false,
    markFailed: async () => { writes += 1; }, scheduleRetry: async () => { writes += 1; return 'pending'; },
  }), registry({ key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async () => { sends += 1; return {}; },
  }), environment);
  await assert.rejects(() => neverOwned.sendNotification(tenant, input), /ownership was lost/u);
  assert.equal(sends, 0);
  let renewals = 0;
  let cleaned = false;
  const running = new NotificationDeliveryService(stubRepository({
    renew: async () => ++renewals === 1,
    markFailed: async () => { writes += 1; }, scheduleRetry: async () => { writes += 1; return 'pending'; },
  }), registry({ key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async (_channel, _message, context) => new Promise<never>((_resolve, reject) => {
      context.signal.addEventListener('abort', () => { cleaned = true; reject(context.signal.reason); }, { once: true });
    }),
  }), { ...environment, TASK_LEASE_MS: '1000', TASK_RENEW_MS: '250' });
  await assert.rejects(() => running.sendNotification(tenant, input), /ownership was lost/u);
  assert.equal(cleaned, true);
  assert.equal(writes, 0);
});

test('linked cancellation reaches cooperative providers and leaves unknown acceptance recoverable', async () => {
  const controller = new AbortController();
  let cleaned = false;
  let writes = 0;
  const service = serviceWith(stubRepository({ discoverDueNetworks: async () => ['3'], claimDue: async () => [claim('70')],
    markSent: async () => { writes += 1; }, markFailed: async () => { writes += 1; },
    scheduleRetry: async () => { writes += 1; return 'pending'; },
  }), { key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async (_channel, _message, context) => new Promise<never>((_resolve, reject) => {
      context.signal.addEventListener('abort', () => { cleaned = true; reject(context.signal.reason); }, { once: true });
      controller.abort();
    }),
  });
  await assert.rejects(() => service.processOutboxBatch(1, controller.signal), /cancelled/u);
  assert.equal(cleaned, true);
  assert.equal(writes, 0);
});

test('a cooperative driver deadline releases work and preserves bounded idempotent retry', async () => {
  let retried = 0;
  let cleaned = false;
  const service = new NotificationDeliveryService(stubRepository({
    scheduleRetry: async () => { retried += 1; return 'pending'; },
  }), registry({ key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async (_channel, _message, context) => new Promise<never>((_resolve, reject) => {
      context.signal.addEventListener('abort', () => { cleaned = true; reject(context.signal.reason); }, { once: true });
    }),
  }), environment, undefined, undefined, 20);
  await assert.rejects(() => service.sendNotification(tenant, input), (error: unknown) => error instanceof NotificationSendFailedError && error.retryable);
  assert.equal(cleaned, true);
  assert.equal(retried, 1);
});

test('synchronous unresponsive delivery reports fatal once, poisons admission and never acknowledges late acceptance', async () => {
  let fatal = 0;
  let writes = 0;
  let attempts = 0;
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const service = new NotificationDeliveryService(stubRepository({ markSent: async () => { writes += 1; },
    markFailed: async () => { writes += 1; }, scheduleRetry: async () => { writes += 1; return 'pending'; },
  }), registry({ key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async () => { attempts += 1; await gate; return {}; },
  }), { ...environment, TASK_CANCELLATION_GRACE_MS: '250' }, undefined, undefined, 10, () => { fatal += 1; });
  await assert.rejects(() => service.sendNotification(tenant, input), TaskHandlerUnresponsiveError);
  await assert.rejects(() => service.sendNotification(tenant, input), TaskHandlerUnresponsiveError);
  release?.();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(fatal, 1);
  assert.equal(attempts, 1);
  assert.equal(writes, 0);
});

test('cancellation grace is bounded by owned outbox lease even when renewal stalls', { timeout: 3000 }, async () => {
  let renewals = 0;
  let fatal = 0;
  const controller = new AbortController();
  const service = new NotificationDeliveryService(stubRepository({ discoverDueNetworks: async () => ['3'], claimDue: async () => [claim('73')],
    renew: async () => ++renewals === 1 ? true : new Promise<boolean>(() => {}),
  }), registry({ key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async () => { controller.abort(); return new Promise<never>(() => {}); },
  }), { ...environment, TASK_LEASE_MS: '1000', TASK_RENEW_MS: '250', TASK_CANCELLATION_GRACE_MS: '30000' },
  undefined, undefined, undefined, () => { fatal += 1; });
  const started = Date.now();
  await assert.rejects(() => service.processOutboxBatch(1, controller.signal), TaskHandlerUnresponsiveError);
  assert.ok(Date.now() - started < 2000, 'a thirty-second grace cannot outlive a one-second lease');
  assert.equal(fatal, 1);
});

test('each Network starts and renews its claims before a later Network query can stall', async () => {
  let firstStarted: (() => void) | undefined;
  const started = new Promise<void>((resolve) => { firstStarted = resolve; });
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const service = serviceWith(stubRepository({ discoverDueNetworks: async () => ['3', '4'],
    claimDue: async (network) => {
      if (network === '3') return [claim('71')];
      await started;
      release?.();
      return [];
    },
  }), { key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async () => { firstStarted?.(); await gate; return {}; },
  });
  assert.equal((await service.processOutboxBatch(8)).sent, 1);
});

test('partially claimed waves cancel and settle owned providers after a later database failure', async () => {
  let started: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => { started = resolve; });
  let cleaned = false;
  let writes = 0;
  const service = serviceWith(stubRepository({ discoverDueNetworks: async () => ['3', '4'],
    claimDue: async (network) => { if (network === '3') return [claim('72')]; await gate; throw new Error('Claim dependency unavailable.'); },
    markFailed: async () => { writes += 1; },
  }), { key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async (_channel, _message, context) => new Promise<never>((_resolve, reject) => {
      context.signal.addEventListener('abort', () => { cleaned = true; reject(context.signal.reason); }, { once: true });
      started?.();
    }),
  });
  await assert.rejects(() => service.processOutboxBatch(8), /Claim dependency unavailable/u);
  assert.equal(cleaned, true);
  assert.equal(writes, 0);
});

test('provider concurrency rejects excess synchronous work without creating waiting driver promises', async () => {
  let active = 0;
  let maximum = 0;
  let rejected = 0;
  let release: (() => void) | undefined;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const service = serviceWith(stubRepository({ scheduleRetry: async () => { rejected += 1; return 'pending'; } }), {
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true,
    send: async () => { active += 1; maximum = Math.max(maximum, active); await gate; active -= 1; return {}; },
  });
  const requests = Array.from({ length: 10 }, () => service.sendNotification(tenant, input).catch((error: unknown) => error));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(maximum, 8);
  assert.equal(rejected, 2);
  release?.();
  await Promise.all(requests);
  assert.equal(active, 0);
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
    leaseExpiresAt: new Date(Date.now() + 120_000),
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
    renew: async () => true,
    markSent: async () => undefined,
    scheduleRetry: async () => 'pending',
    markFailed: async () => undefined,
    cleanupTerminal: async () => 0,
    ...overrides,
  };
}


test('reserves external prepared delivery without inventing a recipient user', async () => {
  const client = {} as never;
  const repository = stubRepository({ reserveInTransaction: async (candidate, _tenant, message, immediate) => {
    assert.equal(candidate, client);
    assert.equal(message.recipientUserId, undefined);
    assert.equal(message.visibility, 'delivery_only');
    assert.equal(immediate, false);
    return { id: '44', requestHash: message.requestHash, status: 'pending', claimed: false, created: true };
  } });
  const service = serviceWith(repository, { key: 'test.mail', supportedTypes: ['mail'], ready: () => true, send: async () => { throw new Error('must queue'); } });
  const { recipientUserId: _user, ...unbound } = input;
  const prepared = await service.prepareQueuedNotification(tenant, { ...unbound, visibility: 'delivery_only', deliveryMode: 'queued' });
  assert.equal((await service.reservePreparedQueuedInTransaction(client, tenant, prepared)).status, 'in_progress');
});
