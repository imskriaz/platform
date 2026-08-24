import assert from 'node:assert/strict';
import test from 'node:test';
import { createCoreHooks } from '../extensions/core-hooks.ts';
import { NotificationService } from './service.ts';
import { InvalidNotificationInputError } from './errors.ts';

const tenant = {
  network_id: '7', network_name: 'Network', site_id: '8', site_name: 'Site', site_icon_url: null,
  url: 'http://site.localhost:3000', scope: 'site' as const, surface: 'website' as const,
  access_mode: 'public' as const, origin: 'http://site.localhost:3000', path_prefix: '/',
};
const principal = {
  id: '12', email: 'member@example.com', phone: null, display_name: 'Member',
  platform_admin: false, network_member: true, network_role: 'member' as const, site_role: null,
};
const page = {
  items: [], next_before_id: null, unread_count: 1, unread_overflow: false, unread_through_id: '9',
};

test('uses the authenticated principal as the only notification recipient authority', async () => {
  let receivedActor: { userId: string; transactionContext: { networkId?: string; siteId?: string; userId?: string } } | undefined;
  const service = new NotificationService({
    list: async (_tenant, actor) => {
      receivedActor = actor;
      return page;
    },
    updateState: async () => { throw new Error('not used'); },
    markAllRead: async () => 0,
  });

  assert.deepEqual(await service.list(tenant, principal, { status: 'inbox', limit: 20 }), page);
  assert.deepEqual(receivedActor, {
    userId: '12',
    transactionContext: {
      networkId: '7', siteId: '8', userId: '12',
      platformAdmin: false, networkAdmin: false, siteAdmin: false,
    },
  });
});

test('emits state hooks after durable changes and keeps hook failures non-destructive', async () => {
  const actions: string[] = [];
  const hooks = createCoreHooks([
    (registry) => registry.addAction(
      'core.notifications.inbox.state_changed',
      async (_tenant, _principal, id, status) => {
        actions.push(`${id}:${status}`);
        throw new Error('observer unavailable');
      },
    ),
  ]);
  const service = new NotificationService({
    list: async () => page,
    updateState: async (_tenant, _actor, id, input) => ({
      id, site_id: null, title: 'Title', body: 'Body', action_path: null,
      status: input.status, read_at: null, archived_at: null,
      created_at: '2026-08-21T10:00:00.000Z', revision: '2026-08-21T10:00:01.000Z',
    }),
    markAllRead: async () => 2,
  }, hooks);

  const originalError = console.error;
  console.error = () => undefined;
  try {
    const updated = await service.updateState(tenant, principal, '9', {
      status: 'read', revision: '2026-08-21T10:00:00.000Z',
    });
    assert.equal(updated.status, 'read');
    assert.deepEqual(await service.markAllRead(tenant, principal, { throughId: '9' }), {
      updated_count: 2,
    });
  } finally {
    console.error = originalError;
  }
  assert.deepEqual(actions, ['9:read', '*:read']);
  await assert.rejects(
    service.updateState(tenant, principal, '0', {
      status: 'read', revision: '2026-08-21T10:00:00.000Z',
    }),
    InvalidNotificationInputError,
  );
});
