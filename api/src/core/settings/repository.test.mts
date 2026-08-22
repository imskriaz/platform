import assert from 'node:assert/strict';
import test from 'node:test';
import { SettingsRepository } from './repository.ts';

test('settings repository establishes resolved tenant and authority RLS context', async () => {
  let context: Record<string, unknown> | undefined;
  const client = {
    query: async (sql: string): Promise<{ rows: unknown[]; rowCount: number }> => {
      if (sql.includes('FROM networks')) {
        return { rows: [{ network_name: 'Network', phone: '+8801712345678', locale: 'en', timezone: 'UTC' }], rowCount: 1 };
      }
      throw new Error(`unexpected query: ${sql}`);
    },
  };
  const repository = new SettingsRepository(async (value, operation) => {
    context = value;
    return operation(client as never);
  });
  const result = await repository.getNetwork({
    network_id: '3', site_id: '4', platform_admin: false, network_admin: true, site_admin: true,
  });
  assert.deepEqual(result, { network_name: 'Network', phone: '+8801712345678', locale: 'en', timezone: 'UTC' });
  assert.deepEqual(context, {
    networkId: '3', siteId: '4', platformAdmin: false, networkAdmin: true, siteAdmin: true,
  });
});
