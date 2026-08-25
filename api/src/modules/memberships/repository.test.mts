import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import {
  PostgreSQLUserMembershipRepository,
  membershipTransactionContext,
  type MembershipTransactionRunner,
} from './repository.ts';
import type { MembershipActor } from './types.ts';
import type { ProfileEligibilityReader } from '../profile/eligibility.ts';

const actor: MembershipActor = {
  user_id: '3',
  network_id: '7',
  platform_admin: false,
  network_admin: true,
};

test('User Membership list is bounded, tenant-scoped, and omits lifecycle command identity', async () => {
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const repository = new PostgreSQLUserMembershipRepository(profileEligibility, runner(async (sql, values) => {
    calls.push({ sql, values });
    return { rows: [{ total: '1', item: summaryRow() }], rowCount: 1 };
  }));

  const page = await repository.list(
    '7',
    { search: 'Grad%_uate', status: 'active', limit: 25, offset: 50 },
    membershipTransactionContext(actor, '7'),
  );

  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0]?.values, ['7', String.raw`%Grad\%\_uate%`, 'active', 25, 50]);
  assert.match(calls[0]?.sql ?? '', /matching_memberships AS MATERIALIZED/u);
  assert.match(calls[0]?.sql ?? '', /ORDER BY created_at DESC, membership_sort_id DESC/u);
  assert.deepEqual(page.page, { limit: 25, offset: 50, total: 1, has_more: false });
  assert.equal(page.items[0]?.plan_key, 'graduate_plus');
  assert.equal('idempotency_key' in (page.items[0] ?? {}), false);
  assert.equal('user_membership_plan_id' in (page.items[0] ?? {}), false);
  assert.match(page.items[0]?.revision ?? '', /^[A-Za-z0-9_-]{43}$/u);
});

test('User Membership list preserves the total for an empty out-of-range page', async () => {
  const repository = new PostgreSQLUserMembershipRepository(profileEligibility, runner(async () => ({
    rows: [{ total: '17', item: null }],
    rowCount: 1,
  })));

  const page = await repository.list(
    '7',
    { search: '', limit: 25, offset: 50 },
    membershipTransactionContext(actor, '7'),
  );

  assert.deepEqual(page.items, []);
  assert.deepEqual(page.page, { limit: 25, offset: 50, total: 17, has_more: false });
});

test('User Membership detail is constrained by Network and membership identity', async () => {
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  const repository = new PostgreSQLUserMembershipRepository(profileEligibility, runner(async (sql, values) => {
    calls.push({ sql, values });
    return { rows: values[1] === '41' ? [summaryRow()] : [], rowCount: values[1] === '41' ? 1 : 0 };
  }));
  const context = membershipTransactionContext(actor, '7');

  assert.equal((await repository.get('7', '41', context))?.id, '41');
  assert.equal(await repository.get('7', '42', context), undefined);
  assert.deepEqual(calls.map(({ values }) => values), [['7', '41'], ['7', '42']]);
  assert.ok(calls.every(({ sql }) => sql.includes('membership.network_id = $1::BIGINT AND membership.id = $2::BIGINT')));
});

test('membership lifecycle delegates Profile eligibility semantics to the Profile contract', async () => {
  const [membershipSource, profileSource] = await Promise.all([
    import('node:fs/promises').then(({ readFile }) => readFile(
    new URL('./repository.ts', import.meta.url),
    'utf8',
    )),
    import('node:fs/promises').then(({ readFile }) => readFile(
      new URL('../profile/eligibility.ts', import.meta.url),
      'utf8',
    )),
  ]);
  assert.match(membershipSource, /this\.#profileEligibility\.values/u);
  assert.doesNotMatch(membershipSource, /root\.context_key = 'profile'/u);
  assert.match(profileSource, /FROM effective_network_membership\(\$1::BIGINT, \$2::BIGINT\)/u);
  assert.match(profileSource, /root\.network_id IS NULL[\s\S]*network_ancestor_chain\(\$1::BIGINT\)/u);
  assert.match(profileSource, /duplicate field key/u);
});

const profileEligibility: ProfileEligibilityReader = {
  fields: async () => [],
  values: async () => ({}),
};

function runner(
  query: (sql: string, values: readonly unknown[]) => Promise<{ rows: unknown[]; rowCount: number }>,
): MembershipTransactionRunner {
  return async (_context, operation) => operation({ query } as unknown as PoolClient);
}

function summaryRow() {
  return {
    id: '41',
    network_id: '7',
    user_id: '9',
    status: 'active',
    started_at: '2026-08-23T00:00:00Z',
    expires_at: null,
    cancelled_at: null,
    ended_at: null,
    updated_at: '2026-08-24T00:00:00Z',
    user_display_name: 'Graduate Member',
    user_email: 'member@example.com',
    plan_key: 'graduate_plus',
    plan_name: 'Graduate Plus',
    assigned_role_key: 'member',
    assigned_role_name: 'Member',
  };
}
