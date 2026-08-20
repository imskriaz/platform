import assert from 'node:assert/strict';
import test from 'node:test';
import { PlatformDashboardService } from './dashboard.ts';

test('reads platform dashboard with platform RLS context and bounded counts', async () => {
  let context: Record<string, unknown> | undefined;
  const service = new PlatformDashboardService({
    read: async () => ({ network_count: 2, site_count: 3, active_user_count: 4, published_post_count: 5 }),
  }, async (value, operation) => {
    context = value;
    return operation({} as never);
  });
  const result = await service.read({ network_id: '1', site_id: '2' } as never, { userId: '7', platformAdmin: true });
  assert.deepEqual(result, { network_count: 2, site_count: 3, active_user_count: 4, published_post_count: 5 });
  assert.deepEqual(context, { networkId: '1', siteId: '2', userId: '7', platformAdmin: true });
});

test('fails closed for non-platform actors', async () => {
  const service = new PlatformDashboardService({ read: async () => ({ network_count: 0, site_count: 0, active_user_count: 0, published_post_count: 0 }) });
  assert.throws(() => service.read({ network_id: '1', site_id: '2' } as never, { userId: '7', platformAdmin: false }));
});
