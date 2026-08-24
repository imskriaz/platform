import assert from 'node:assert/strict';
import test from 'node:test';
import { AuthenticationService } from './service.ts';
import type { AuthenticationRepository } from './repository.ts';
import { OtpDeliveryUnavailableError } from './errors.ts';

test('isolates invalid OTP delivery configuration from unrelated public runtime construction', async () => {
  const service = new AuthenticationService(undefined, {
      NODE_ENV: 'production',
      AUTH_OTP_DEV_ECHO: 'true',
    }, undefined, () => ({
      available: async () => false,
      sendNotification: async () => { throw new Error('not used'); },
      processOutboxBatch: async () => ({ processed: 0, sent: 0, terminalFailures: 0, retryableFailures: 0 }),
    }));

  await assert.rejects(
    service.requestOtp({
      network_id: '3', network_name: 'Network', site_id: '31', site_name: 'Site', site_icon_url: null,
      url: 'https://example.com', origin: 'https://example.com', path_prefix: '/', scope: 'site',
      surface: 'website', access_mode: 'public',
    }, { identity_type: 'email', identity: 'member@example.com' }),
    OtpDeliveryUnavailableError,
  );
});

test('queues delivery only for a known user while returning the same public response shape', async () => {
  const recipients: Array<{ address: string; userId?: string }> = [];
  let knownIdentity = true;
  const repository = {
    userByIdentity: async () => knownIdentity ? {
      id: '101', email: 'member@example.com', phone: null, display_name: 'Member',
      platform_admin: false, network_member: true, network_role: 'member', site_role: null,
    } : undefined,
    storeOtp: async () => 'stored' as const,
    invalidateLoginOtp: async () => undefined,
  } as unknown as AuthenticationRepository;
  const service = new AuthenticationService(repository, {
    NODE_ENV: 'production', AUTH_OTP_DEV_ECHO: 'false', AUTH_OTP_PEPPER: 'x'.repeat(32),
  }, undefined, () => ({
    available: async () => true,
    sendNotification: async (_tenant, input) => {
      assert.equal(input.deliveryMode, 'queued');
      assert.ok(input.expiresAt instanceof Date);
      recipients.push({
        address: input.recipient,
        ...(input.recipientUserId === undefined ? {} : { userId: input.recipientUserId }),
      });
      return { notificationId: '1', status: 'sent', deduplicated: false };
    },
    processOutboxBatch: async () => ({ processed: 0, sent: 0, terminalFailures: 0, retryableFailures: 0 }),
  }), async (_context, operation) => operation({} as never));
  const tenant = {
    network_id: '3', network_name: 'Network', site_id: '31', site_name: 'Site', site_icon_url: null,
    url: 'https://example.com', origin: 'https://example.com', path_prefix: '/', scope: 'site' as const,
    surface: 'website' as const, access_mode: 'public' as const,
  };

  const knownResponse = await service.requestOtp(tenant, { identity_type: 'email', identity: 'member@example.com' });
  knownIdentity = false;
  const unknownResponse = await service.requestOtp(tenant, { identity_type: 'email', identity: 'unknown@example.com' });

  assert.deepEqual(recipients, [
    { address: 'member@example.com', userId: '101' },
  ]);
  assert.deepEqual(Object.keys(knownResponse), Object.keys(unknownResponse));
});

test('uses a unique delivery command identity independent of the six-digit OTP value', async () => {
  const idempotencyKeys: string[] = [];
  const repository = {
    userByIdentity: async () => ({
      id: '101', email: 'member@example.com', phone: null, display_name: 'Member',
      platform_admin: false, network_member: true, network_role: 'member', site_role: null,
    }),
    storeOtp: async () => 'stored' as const,
    invalidateLoginOtp: async () => undefined,
  } as unknown as AuthenticationRepository;
  const service = new AuthenticationService(repository, {
    NODE_ENV: 'production', AUTH_OTP_DEV_ECHO: 'false', AUTH_OTP_PEPPER: 'x'.repeat(32),
  }, undefined, () => ({
    available: async () => true,
    sendNotification: async (_tenant, input) => {
      idempotencyKeys.push(input.idempotencyKey);
      return { notificationId: String(idempotencyKeys.length), status: 'sent', deduplicated: false };
    },
    processOutboxBatch: async () => ({ processed: 0, sent: 0, terminalFailures: 0, retryableFailures: 0 }),
  }), async (_context, operation) => operation({} as never));
  const tenant = {
    network_id: '3', network_name: 'Network', site_id: '31', site_name: 'Site', site_icon_url: null,
    url: 'https://example.com', origin: 'https://example.com', path_prefix: '/', scope: 'site' as const,
    surface: 'website' as const, access_mode: 'public' as const,
  };

  await service.requestOtp(tenant, { identity_type: 'email', identity: 'member@example.com' });
  await service.requestOtp(tenant, { identity_type: 'email', identity: 'member@example.com' });

  assert.equal(new Set(idempotencyKeys).size, 2);
  assert.ok(idempotencyKeys.every((key) => /^auth\.login-otp\.[0-9a-f]{32}$/u.test(key)));
});
