import assert from 'node:assert/strict';
import test from 'node:test';
import type { UserPage } from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import { UserDirectoryService, type TransactionRunner } from './service.ts';

const tenant: TenantContext = {
  network_id: '2', network_name: 'Network', site_id: '20', site_name: 'Site',
  site_icon_url: null, url: 'http://example.test', scope: 'site', surface: 'website',
  access_mode: 'public',
  origin: 'http://example.test', path_prefix: '/',
};

test('runs directory reads with authenticated RLS context and bounded pagination', async () => {
  let transactionContext: Parameters<TransactionRunner>[0] | undefined;
  let receivedPage: { limit: number; offset: number } | undefined;
  const expected: UserPage = { items: [], page: { limit: 200, offset: 0, total: 0 } };
  const service = new UserDirectoryService({
    list: async (_client, _tenant, page) => {
      receivedPage = page;
      return expected;
    },
  }, async (context, operation) => {
    transactionContext = context;
    return operation({} as PoolClient);
  });

  assert.equal(await service.list(tenant, { userId: '8', platformAdmin: false }, {
    limit: 500,
    offset: -5,
  }), expected);
  assert.deepEqual(receivedPage, { limit: 200, offset: 0 });
  assert.deepEqual(transactionContext, {
    networkId: '2', siteId: '20', userId: '8', platformAdmin: false,
  });
});

test('rejects an invalid authenticated user before opening a transaction', async () => {
  const service = new UserDirectoryService({ list: async () => assert.fail('repository called') });
  await assert.rejects(() => service.list(tenant, { userId: '0', platformAdmin: false }));
});
