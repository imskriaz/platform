import assert from 'node:assert/strict';
import test from 'node:test';
import { marketplaceSubmitterMemberTypeKey, PostgreSQLMarketplaceSubmitterEligibility } from './eligibility.ts';

const actor = {
  user_id: '41',
  network_id: '7',
  site_id: '11',
  platform_admin: false,
  network_admin: false,
};

test('requires the configured active Member Type for Marketplace submission', async () => {
  const calls: unknown[][] = [];
  const eligibility = new PostgreSQLMarketplaceSubmitterEligibility('developer', async (context, operation) => {
    assert.deepEqual(context, {
      userId: '41', networkId: '7', siteId: '11', platformAdmin: false, networkAdmin: false,
    });
    return operation({
      async query<Row>(_sql: string, values: readonly unknown[]) {
        calls.push([...values]);
        return { rows: [{ eligible: true } as Row] };
      },
    });
  });

  assert.equal(await eligibility.eligible(actor), true);
  assert.deepEqual(calls, [['7', '41', 'developer']]);
});

test('fails closed when the configured Member Type is not assigned', async () => {
  const eligibility = new PostgreSQLMarketplaceSubmitterEligibility('developer', async (_context, operation) =>
    operation({ async query<Row>() { return { rows: [{ eligible: false } as Row] }; } }));

  assert.equal(await eligibility.eligible(actor), false);
});

test('rejects an invalid configured Member Type key', () => {
  assert.throws(
    () => new PostgreSQLMarketplaceSubmitterEligibility('../developer', async () => false as never),
    /MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY is invalid/u,
  );
});

test('publisher database and eligibility share bounded Member Type configuration', () => {
  for (const value of ['developer', 'publisher_team', 'publisher.team', 'publisher-team', 'x'.repeat(100)]) {
    assert.equal(marketplaceSubmitterMemberTypeKey(value), value);
  }
  for (const value of ['', null, 4, '../developer', ' Developer', 'x'.repeat(101)]) {
    assert.throws(() => marketplaceSubmitterMemberTypeKey(value), /MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY is invalid/u);
  }
});
