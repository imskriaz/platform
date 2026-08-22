import assert from 'node:assert/strict';
import test from 'node:test';
import type { NetworkAccessPage } from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import { AccessibleNetworksService, type TransactionRunner } from './service.ts';

const tenant: TenantContext = {
  network_id: '2', network_name: 'Network', site_id: '20', site_name: 'Site',
  site_icon_url: null, url: 'http://example.test', scope: 'site', surface: 'website',
  access_mode: 'public',
  origin: 'http://example.test', path_prefix: '/',
};

test('uses authenticated RLS context and bounded Network pagination', async () => {
  let context: Parameters<TransactionRunner>[0] | undefined;
  let receivedPage: { limit: number; offset: number } | undefined;
  const expected: NetworkAccessPage = { items: [], page: { limit: 100, offset: 4, total: 0 } };
  const service = new AccessibleNetworksService({
    list: async (_client, _actor, page) => {
      receivedPage = page;
      return expected;
    },
  }, async (value, operation) => {
    context = value;
    return operation({} as PoolClient);
  });

  assert.equal(await service.list(tenant, { userId: '8', platformAdmin: true }, {
    offset: 4,
  }), expected);
  assert.deepEqual(receivedPage, { limit: 100, offset: 4 });
  assert.deepEqual(context, {
    networkId: '2', siteId: '20', userId: '8', platformAdmin: true,
  });
});

test('rejects an invalid authenticated user before opening a transaction', async () => {
  const service = new AccessibleNetworksService({
    list: async () => assert.fail('repository called'),
  });
  await assert.rejects(() => service.list(tenant, { userId: '-1', platformAdmin: false }));
});
