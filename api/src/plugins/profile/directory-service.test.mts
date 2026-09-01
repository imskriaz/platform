import assert from 'node:assert/strict';
import test from 'node:test';
import type { MemberPage } from '@platform/api-client';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import {
  MemberDirectoryService,
  memberDirectoryInput,
  type MemberDirectoryTransactionRunner,
} from './directory-service.ts';

const tenant: TenantContext = {
  network_id: '2', network_name: 'Network', site_id: '20', site_name: 'Site',
  site_icon_url: null, url: 'http://example.test', scope: 'site', status: 'public',
  origin: 'http://example.test', path_prefix: '/',
};

test('runs Profile directory reads with authenticated RLS context and bounded input', async () => {
  let transactionContext: Parameters<MemberDirectoryTransactionRunner>[0] | undefined;
  let receivedInput: { limit: number; offset: number; search: string } | undefined;
  const expected: MemberPage = { items: [], page: { limit: 200, offset: 0, total: 0 } };
  const service = new MemberDirectoryService({
    list: async (_client, _tenant, input) => {
      receivedInput = input;
      return expected;
    },
  }, async (context, operation) => {
    transactionContext = context;
    return operation({} as PoolClient);
  });

  assert.equal(await service.list(tenant, { userId: '8', platformAdmin: false }, {
    limit: 500,
    offset: -5,
    search: '  Amina  ',
  }), expected);
  assert.deepEqual(receivedInput, { limit: 200, offset: 0, search: 'Amina' });
  assert.deepEqual(transactionContext, {
    networkId: '2', siteId: '20', userId: '8', platformAdmin: false,
  });
});

test('rejects invalid actors and unbounded or control-character search before a transaction', async () => {
  const service = new MemberDirectoryService({ list: async () => assert.fail('repository called') });
  await assert.rejects(() => service.list(tenant, { userId: '0', platformAdmin: false }));
  assert.throws(() => memberDirectoryInput({ search: 'x'.repeat(101) }));
  assert.throws(() => memberDirectoryInput({ search: 'member\nname' }));
});
