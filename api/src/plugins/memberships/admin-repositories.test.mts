import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import type { PoolClient } from 'pg';
import type { ProfileEligibilityReader } from '../profile/eligibility.ts';
import { PostgreSQLUserMembershipPlanRepository } from './admin-repositories.ts';

test('projects only the latest Network subscription in Platform lists', async () => {
  const source = await readFile(new URL('./admin-repositories.ts', import.meta.url), 'utf8');
  const listStart = source.indexOf('class PostgreSQLNetworkSubscriptionRepository');
  const listEnd = source.indexOf('\n  get(networkId:', listStart);
  const listSource = source.slice(listStart, listEnd);

  assert.match(listSource, /WITH latest_subscription AS/g);
  assert.match(listSource, /SELECT DISTINCT ON \(network_id\)/g);
  assert.match(listSource, /ORDER BY network_id, created_at DESC, id DESC/g);
  assert.doesNotMatch(listSource, /FROM network_subscriptions AS subscription/);
});

test('membership options keep core Role eligibility when optional Profile choices are unavailable', async () => {
  const profileEligibility: ProfileEligibilityReader = {
    fields: async () => [],
    values: async () => ({}),
  };
  const repository = new PostgreSQLUserMembershipPlanRepository(
    profileEligibility,
    async (_context, operation) => operation({
      query: async () => ({
        rows: [{ id: '3', role_key: 'member', name: 'Member' }],
      }),
    } as unknown as PoolClient),
  );

  const options = await repository.options('7', { networkId: '7' });

  assert.deepEqual(options.roles, [{ role_key: 'member', name: 'Member' }]);
  assert.deepEqual(options.eligibility_fields, [{
    field_key: 'role',
    label: 'Base Role',
    source: 'base_role',
    value_kind: 'text',
    operators: ['equals', 'not_equals', 'is_empty', 'is_not_empty', 'in', 'not_in'],
    choices: [{ value: 'member', label: 'Member' }],
  }]);
});
