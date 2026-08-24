import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import { FieldAudienceResolver } from './audience.ts';

const tenant: TenantContext = {
  network_id: '3', network_name: 'Network', site_id: '31', site_name: 'Site',
  site_icon_url: null, url: 'http://example.test', scope: 'site', status: 'public', origin: 'http://example.test', path_prefix: '/',
};

test('resolves role lineage, Member Type, and active membership plan on the caller transaction', async () => {
  const client = {
    query: async () => ({
      rows: [{
        network_member: true,
        member_type_key: 'alumni',
        user_memberships: ['annual', 'supporter'],
      }],
    }),
  } as unknown as PoolClient;
  let receivedClient: PoolClient | undefined;
  const resolver = new FieldAudienceResolver({
    audienceRoleKeys: async (_actor, _scope, _context, roleClient) => {
      receivedClient = roleClient;
      return ['custom.member', 'user', 'guest'];
    },
  });

  const result = await resolver.resolve(tenant, {
    userId: '42', platformAdmin: false, networkAdmin: false, siteAdmin: false,
  }, client);

  assert.equal(receivedClient, client);
  assert.deepEqual(result, {
    context: {
      roles: ['custom.member', 'user', 'guest'],
      member_types: ['alumni'],
      user_memberships: ['annual', 'supporter'],
    },
    networkMember: true,
  });
});

test('fails closed to an empty member audience when no effective membership remains', async () => {
  const client = {
    query: async () => ({
      rows: [{ network_member: false, member_type_key: null, user_memberships: [] }],
    }),
  } as unknown as PoolClient;
  const resolver = new FieldAudienceResolver({ audienceRoleKeys: async () => ['user', 'guest'] });
  const result = await resolver.resolve(tenant, {
    userId: '42', platformAdmin: false, networkAdmin: false, siteAdmin: false,
  }, client);
  assert.equal(result.networkMember, false);
  assert.deepEqual(result.context.member_types, []);
  assert.deepEqual(result.context.user_memberships, []);
});
