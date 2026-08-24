import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { PostgreSQLRolePolicyStore, roleTransactionContext, type RoleTransactionRunner } from './repository.ts';

test('derives authoritative RLS identity while preserving unrelated caller context', () => {
  assert.deepEqual(roleTransactionContext(
    { userId: '42', networkId: '2', networkAdmin: true },
    { scopeType: 'site', networkId: '2', siteId: '3' },
    { authentication: true, sessionTokenHash: 'hash', platformAdmin: true, userId: 'spoofed' },
  ), {
    authentication: true,
    sessionTokenHash: 'hash',
    platformAdmin: false,
    networkId: '2',
    siteId: '3',
    userId: '42',
    networkAdmin: true,
    siteAdmin: false,
  });
});

test('maps assignment, effective definition, and sparse override rows in one transaction', async () => {
  const calls: Array<{ text: string; values: readonly unknown[] }> = [];
  const client = {
    async query(text: string, values: readonly unknown[] = []) {
      calls.push({ text, values });
      if (text.includes('FROM sites')) return { rows: [{ exists: true }] };
      if (text.includes('FROM role_assignments')) return { rows: [{ role_key: 'custom.member' }] };
      if (text.includes('JOIN role_capabilities')) {
        return { rows: [{
          scope_type: 'site', network_id: '2', site_id: '3', role_key: 'custom.member',
          capability_key: 'core.posts', capability_action: 'publish', effect: true,
        }] };
      }
      return { rows: [{
        scope_type: 'platform', network_id: '', site_id: '', role_key: 'custom.member',
        definition_state: 'defined', base_role_key: 'user', is_default: false,
      }] };
    },
  } as unknown as PoolClient;
  let usedContext: unknown;
  const runner: RoleTransactionRunner = async <T,>(context: unknown, operation: (client: PoolClient) => Promise<T>) => {
    usedContext = context;
    return operation(client);
  };
  const store = new PostgreSQLRolePolicyStore(runner);

  const result = await store.read({
    actor: { userId: '42', networkId: '2' },
    scope: { scopeType: 'site', networkId: '2', siteId: '3' },
  }, async (reader) => ({
    assigned: await reader.assignedRole(),
    definitions: await reader.definitions(),
    overrides: await reader.overrides(['custom.member', 'user', 'guest']),
  }));

  assert.deepEqual(usedContext, {
    networkId: '2', siteId: '3', userId: '42',
    platformAdmin: false, networkAdmin: false, siteAdmin: false,
  });
  assert.equal(result.assigned, 'custom.member');
  assert.deepEqual(result.definitions, [{
    scope: { scopeType: 'platform' }, roleKey: 'custom.member', state: 'defined',
    baseRoleKey: 'user', default: false,
  }]);
  assert.deepEqual(result.overrides, [{
    scope: { scopeType: 'site', networkId: '2', siteId: '3' }, roleKey: 'custom.member',
    capabilityKey: 'core.posts', action: 'publish', effect: true,
  }]);
  assert.deepEqual(calls.at(-1)?.values[0], ['custom.member', 'user', 'guest']);
  assert.match(calls[1]?.text ?? '', /network_ancestor_chain/u);
  assert.match(calls[2]?.text ?? '', /ancestor\.depth/u);
});
