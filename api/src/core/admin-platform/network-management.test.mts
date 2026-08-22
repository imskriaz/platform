import assert from 'node:assert/strict';
import test from 'node:test';
import { NetworkManagementForbiddenError, NetworkManagementInputError, NetworkManagementService } from './network-management.ts';

const tenant = { network_id: '10', site_id: '20' } as never;
const site = {
  name: 'Community',
  url: 'community.localhost:3000',
  url_aliases: ['www.community.localhost:3000'],
  tagline: 'A community',
  administration_email: 'admin@example.com',
  phone: '+8801712345678',
  surface: 'member' as const,
  access_mode: 'private' as const,
  locale: 'en-US',
  timezone: 'Asia/Dhaka',
  date_format: 'yyyy-MM-dd',
  icon_asset_id: null,
};

test('creates a Network and permanent root Site in one platform RLS transaction', async () => {
  const statements: { sql: string; values?: readonly unknown[] }[] = [];
  let context: Record<string, unknown> | undefined;
  const service = new NetworkManagementService(async (value, operation) => {
    context = value;
    return operation({
      query: async (sql: string, values?: readonly unknown[]) => {
        statements.push({ sql, values });
        if (sql.trimStart().startsWith('INSERT INTO networks')) return { rowCount: 1, rows: [{ id: '11' }] };
        if (sql.trimStart().startsWith('INSERT INTO sites')) return { rowCount: 1, rows: [{ id: '21' }] };
        return { rowCount: 1, rows: [] };
      },
    } as never);
  });

  const result = await service.createNetwork(tenant, { userId: '7', platformAdmin: true }, {
    name: 'Network',
    phone: '+8801712345678',
    default_locale: 'en-US',
    default_timezone: 'Asia/Dhaka',
    root_site: site,
  });

  assert.deepEqual(result, { id: '11' });
  assert.deepEqual(context, { networkId: '10', siteId: '20', userId: '7', platformAdmin: true, networkAdmin: false });
  const siteInsert = statements.find((statement) => statement.sql.trimStart().startsWith('INSERT INTO sites'));
  const networkInsert = statements.find((statement) => statement.sql.trimStart().startsWith('INSERT INTO networks'));
  assert.deepEqual(networkInsert?.values, ['Network', '+8801712345678', 'en-US', 'Asia/Dhaka']);
  assert.deepEqual(siteInsert?.values?.slice(0, 4), ['11', 'Community', 'http://community.localhost:3000', true]);
});

test('fails closed for unauthorized and protected Site changes', async () => {
  const service = new NetworkManagementService(async (_context, operation) => operation({
    query: async () => ({ rowCount: 1, rows: [{ is_primary: true, url: 'http://localhost:3000' }] }),
  } as never), 'http://localhost:3000');

  await assert.rejects(service.createNetworkSite(tenant, { userId: '7' }, { ...site, status: 'active' }), NetworkManagementForbiddenError);
  await assert.rejects(service.deletePlatformSite(tenant, { userId: '7', platformAdmin: true }, '20'), NetworkManagementInputError);
});
