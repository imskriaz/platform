import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import type { PostTypeDefinition } from '@platform/api-client';
import type { TenantContext } from '../tenancy/resolver.ts';
import { authorizeCurrentPostEffect } from './current-post-authorization.ts';
import { AdminContentForbiddenError } from './errors.ts';

test('current requester/type/policy authority shares caller transaction and discards stale privilege flags', async () => {
  const order: string[] = [];
  const tenant = { network_id: '2', site_id: '20' } as TenantContext;
  const client = { query: async (sql: string) => {
    order.push(sql.includes('lock_current_requester') ? 'requester' : 'context');
    return { rows: [{ platform_admin: false, network_admin: false }] };
  } } as unknown as PoolClient;
  const definition = { key: 'sample.article', capability_key: 'core.posts' } as PostTypeDefinition;
  let active = true;
  let allowed = true;
  const roles = { allowed: async (actor: { platformAdmin?: boolean; networkAdmin?: boolean; siteAdmin?: boolean }, _scope: unknown,
    _capability: string, action: string, context: unknown, current?: PoolClient) => {
    assert.equal(current, client); assert.ok(context);
    assert.equal(actor.platformAdmin, false); assert.equal(actor.networkAdmin, false); assert.equal(actor.siteAdmin, undefined);
    assert.equal(action, 'edit_others'); order.push('policy'); return allowed;
  } };
  const provider = { effectiveTypes: async (_tenant: TenantContext, current?: PoolClient) => {
    assert.equal(current, client); order.push('type'); return active ? [definition] : [];
  } };
  const execute = () => authorizeCurrentPostEffect(client, tenant,
    { userId: '7', platformAdmin: true, networkAdmin: true, siteAdmin: true },
    { author_user_id: '8', post_type: definition.key }, 'edit', roles, { types: () => [] }, provider);
  assert.equal(await execute(), definition);
  assert.deepEqual(order, ['requester', 'context', 'type', 'policy']);
  allowed = false; await assert.rejects(execute(), AdminContentForbiddenError);
  active = false; await assert.rejects(execute(), AdminContentForbiddenError);
});

test('missing or malformed current requester fails before type resolution or effect authorization', async () => {
  for (const rows of [[], [{ platform_admin: true, network_admin: null }]]) {
    const client = { query: async () => ({ rows }) } as unknown as PoolClient;
    await assert.rejects(authorizeCurrentPostEffect(client, { network_id: '2', site_id: '20' } as TenantContext,
      { userId: '7' }, { author_user_id: '7', post_type: 'post' }, 'edit',
      { allowed: async () => assert.fail('invalid requester reached policy') },
      { types: () => assert.fail('invalid requester reached type') }), AdminContentForbiddenError);
  }
});
