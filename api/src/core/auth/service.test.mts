import assert from 'node:assert/strict';
import test from 'node:test';
import { AuthenticationService } from './service.ts';
import type { AuthenticationRepository } from './repository.ts';
import { OtpDeliveryUnavailableError } from './errors.ts';
import { hashPassword } from './crypto.ts';
import { normalizeNotification } from '../channels/validation.ts';
import type { SendNotificationInput, UnboundPreparedQueuedNotification } from '../channels/types.ts';

function prepareQueued(input: SendNotificationInput): UnboundPreparedQueuedNotification {
  const notification = normalizeNotification(input, Buffer.from('r'.repeat(32)));
  assert.equal(notification.deliveryMode, 'queued');
  const { requestHash: _requestHash, recipientUserId: _recipientUserId, ...prepared } = notification;
  return prepared as UnboundPreparedQueuedNotification;
}

test('isolates invalid OTP delivery configuration from unrelated public runtime construction', async () => {
  const service = new AuthenticationService(undefined, {
      NODE_ENV: 'production',
      AUTH_OTP_DEV_ECHO: 'true',
    }, undefined, () => ({
      available: async () => false,
      sendNotification: async () => { throw new Error('not used'); },
      prepareQueuedNotification: async (_tenant, input) => prepareQueued(input),
      reservePreparedQueuedInTransaction: async () => { throw new Error('not used'); },
      processOutboxBatch: async () => ({ processed: 0, sent: 0, terminalFailures: 0, retryableFailures: 0 }),
    }));

  await assert.rejects(
    service.requestOtp({
      network_id: '3', network_name: 'Network', site_id: '31', site_name: 'Site', site_icon_url: null,
      url: 'https://example.com', origin: 'https://example.com', path_prefix: '/', scope: 'site',
      status: 'public',
    }, { identity_type: 'email', identity: 'member@example.com' }),
    OtpDeliveryUnavailableError,
  );
});

test('queues delivery only for a known user while returning the same public response shape', async () => {
  const recipients: Array<{ address: string; userId?: string }> = [];
  const preparedRecipients: string[] = [];
  let knownIdentity = true;
  const repository = {
    userByIdentity: async () => knownIdentity ? {
      id: '101', email: 'member@example.com', phone: null, display_name: 'Member',
      platform_admin: false, network_member: true, network_role: 'member', site_role: null,
    } : undefined,
    storeOtp: async () => 'stored' as const,
  } as unknown as AuthenticationRepository;
  const service = new AuthenticationService(repository, {
    NODE_ENV: 'production', AUTH_OTP_DEV_ECHO: 'false', AUTH_OTP_PEPPER: 'x'.repeat(32),
  }, undefined, () => ({
    available: async () => true,
    sendNotification: async () => { throw new Error('not used'); },
    prepareQueuedNotification: async (_tenant, input) => {
      assert.equal('recipientUserId' in input, false);
      preparedRecipients.push(input.recipient);
      return prepareQueued(input);
    },
    reservePreparedQueuedInTransaction: async (_client, _tenant, input, recipientUserId) => {
      assert.equal(input.deliveryMode, 'queued');
      assert.match(input.expiresAt ?? '', /^\d{4}-/u);
      recipients.push({
        address: input.recipient,
        userId: recipientUserId,
      });
      return { notificationId: '1', status: 'sent', deduplicated: false };
    },
    processOutboxBatch: async () => ({ processed: 0, sent: 0, terminalFailures: 0, retryableFailures: 0 }),
  }), async (_context, operation) => operation({} as never));
  const tenant = {
    network_id: '3', network_name: 'Network', site_id: '31', site_name: 'Site', site_icon_url: null,
    url: 'https://example.com', origin: 'https://example.com', path_prefix: '/', scope: 'site' as const,
    status: 'public' as const,
  };

  const knownResponse = await service.requestOtp(tenant, { identity_type: 'email', identity: 'member@example.com' });
  knownIdentity = false;
  const unknownResponse = await service.requestOtp(tenant, { identity_type: 'email', identity: 'unknown@example.com' });

  assert.deepEqual(recipients, [
    { address: 'member@example.com', userId: '101' },
  ]);
  assert.deepEqual(preparedRecipients, ['member@example.com', 'unknown@example.com']);
  assert.deepEqual(Object.keys(knownResponse), Object.keys(unknownResponse));
});

test('does not open an OTP transaction when notification preparation fails', async () => {
  let transactions = 0;
  const service = new AuthenticationService({} as AuthenticationRepository, {
    NODE_ENV: 'production', AUTH_OTP_DEV_ECHO: 'false', AUTH_OTP_PEPPER: 'x'.repeat(32),
  }, undefined, () => ({
    available: async () => true,
    sendNotification: async () => { throw new Error('not used'); },
    prepareQueuedNotification: async () => { throw new Error('package hook failed'); },
    reservePreparedQueuedInTransaction: async () => { throw new Error('not used'); },
    processOutboxBatch: async () => ({ processed: 0, sent: 0, terminalFailures: 0, retryableFailures: 0 }),
  }), async (_context, operation) => {
    transactions += 1;
    return operation({} as never);
  });

  await assert.rejects(service.requestOtp({
    network_id: '3', network_name: 'Network', site_id: '31', site_name: 'Site', site_icon_url: null,
    url: 'https://example.com', origin: 'https://example.com', path_prefix: '/', scope: 'site',
    status: 'public',
  }, { identity_type: 'email', identity: 'member@example.com' }), OtpDeliveryUnavailableError);
  assert.equal(transactions, 0);
});

test('uses a unique delivery command identity independent of the six-digit OTP value', async () => {
  const idempotencyKeys: string[] = [];
  const repository = {
    userByIdentity: async () => ({
      id: '101', email: 'member@example.com', phone: null, display_name: 'Member',
      platform_admin: false, network_member: true, network_role: 'member', site_role: null,
    }),
    storeOtp: async () => 'stored' as const,
  } as unknown as AuthenticationRepository;
  const service = new AuthenticationService(repository, {
    NODE_ENV: 'production', AUTH_OTP_DEV_ECHO: 'false', AUTH_OTP_PEPPER: 'x'.repeat(32),
  }, undefined, () => ({
    available: async () => true,
    sendNotification: async () => { throw new Error('not used'); },
    prepareQueuedNotification: async (_tenant, input) => prepareQueued(input),
    reservePreparedQueuedInTransaction: async (_client, _tenant, input) => {
      idempotencyKeys.push(input.idempotencyKey);
      return { notificationId: String(idempotencyKeys.length), status: 'sent', deduplicated: false };
    },
    processOutboxBatch: async () => ({ processed: 0, sent: 0, terminalFailures: 0, retryableFailures: 0 }),
  }), async (_context, operation) => operation({} as never));
  const tenant = {
    network_id: '3', network_name: 'Network', site_id: '31', site_name: 'Site', site_icon_url: null,
    url: 'https://example.com', origin: 'https://example.com', path_prefix: '/', scope: 'site' as const,
    status: 'public' as const,
  };

  await service.requestOtp(tenant, { identity_type: 'email', identity: 'member@example.com' });
  await service.requestOtp(tenant, { identity_type: 'email', identity: 'member@example.com' });

  assert.equal(new Set(idempotencyKeys).size, 2);
  assert.ok(idempotencyKeys.every((key) => /^auth\.login-otp\.[0-9a-f]{32}$/u.test(key)));
});

test('creates a known-user OTP and its queued delivery in one transaction', async () => {
  const client = { transaction: 'same-client' } as never;
  const calls: string[] = [];
  const contexts: unknown[] = [];
  let transactionOpen = false;
  const repository = {
    userByIdentity: async (candidate: unknown) => {
      assert.equal(candidate, client);
      calls.push('user');
      return {
        id: '101', email: 'member@example.com', phone: null, display_name: 'Member',
        platform_admin: false, network_member: true, network_role: 'member', site_role: null,
      };
    },
    storeOtp: async (candidate: unknown) => {
      assert.equal(candidate, client);
      calls.push('otp');
      return 'stored' as const;
    },
  } as unknown as AuthenticationRepository;
  const service = new AuthenticationService(repository, {
    NODE_ENV: 'production', AUTH_OTP_DEV_ECHO: 'false', AUTH_OTP_PEPPER: 'x'.repeat(32),
  }, undefined, () => ({
    available: async () => true,
    sendNotification: async () => { throw new Error('not used'); },
    prepareQueuedNotification: async (_tenant, input) => {
      assert.equal(transactionOpen, false);
      calls.push('prepare');
      return prepareQueued(input);
    },
    reservePreparedQueuedInTransaction: async (candidate, _tenant, _notification, recipientUserId) => {
      assert.equal(candidate, client);
      assert.equal(recipientUserId, '101');
      calls.push('notification');
      return { notificationId: '1', status: 'in_progress', deduplicated: false };
    },
    processOutboxBatch: async () => ({ processed: 0, sent: 0, terminalFailures: 0, retryableFailures: 0 }),
  }), async (context, operation) => {
    contexts.push(context);
    transactionOpen = true;
    try {
      return await operation(client);
    } finally {
      transactionOpen = false;
    }
  });

  await service.requestOtp({
    network_id: '3', network_name: 'Network', site_id: '31', site_name: 'Site', site_icon_url: null,
    url: 'https://example.com', origin: 'https://example.com', path_prefix: '/', scope: 'site',
    status: 'public',
  }, { identity_type: 'email', identity: 'member@example.com' });

  assert.deepEqual(calls, ['prepare', 'user', 'otp', 'notification']);
  assert.deepEqual(contexts, [{
    networkId: '3', siteId: '31', authentication: true, notificationDelivery: true,
  }]);
});

test('releases the database transaction while deriving a password key', async () => {
  const events: string[] = [];
  const user = {
    id: '101', email: 'member@example.com', phone: null, display_name: 'Member',
    platform_admin: false, network_member: true, network_role: 'member' as const, site_role: null,
  };
  const passwordHash = await hashPassword('Welcome123!');
  const repository = {
    passwordState: async () => {
      events.push('read-state');
      return { user, passwordHash, failedAttempts: 0 };
    },
    completePasswordSignIn: async () => {
      events.push('complete-sign-in');
      return user;
    },
  } as unknown as AuthenticationRepository;
  const service = new AuthenticationService(
    repository,
    { NODE_ENV: 'production' },
    undefined,
    undefined,
    async (_context, operation) => {
      events.push('transaction-start');
      const result = await operation({} as never);
      events.push('transaction-end');
      return result;
    },
  );

  const result = await service.verifyPassword({
    network_id: '3', network_name: 'Network', site_id: '31', site_name: 'Site', site_icon_url: null,
    url: 'https://example.com', origin: 'https://example.com', path_prefix: '/', scope: 'site',
    status: 'public',
  }, {
    identity_type: 'email', identity: 'member@example.com', password: 'Welcome123!', client_type: 'web',
  });

  assert.equal(result.authenticated, true);
  assert.deepEqual(events, [
    'transaction-start', 'read-state', 'transaction-end',
    'transaction-start', 'complete-sign-in', 'transaction-end',
  ]);
});
