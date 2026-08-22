import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient, QueryResult } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import { AuthenticationRepository } from './repository.ts';

const tenant: TenantContext = {
  network_id: '3',
  network_name: 'AlumniCommons',
  site_id: '31',
  site_name: 'Platform',
  site_icon_url: null,
  url: 'https://new.alumnicommons.com',
  scope: 'site',
  surface: 'member',
  access_mode: 'private',
  origin: 'http://alumnicommons.localhost:3000',
  path_prefix: '/',
};

test('resolves password identity before granting the narrow user write context', async () => {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const responses = [
    { rows: [{ id: '101' }] },
    { rows: [] },
    {
      rows: [{
        id: '101',
        email: 'member@example.com',
        display_name: 'Member',
        platform_admin: false,
        network_role: 'member',
        network_member: true,
        password_hash: 'scrypt$16384$8$1$AAECAwQFBgcICQoLDA0ODw$ZWTuDY0OIBMSszmD8PALOfnBcGgn1awiHOcymCK_MU4',
        failed_password_attempts: 0,
        password_locked_until: null,
      }],
    },
  ];
  const client = {
    query: async (sql: string, values: unknown[] = []) => {
      calls.push({ sql, values });
      return responses.shift() as QueryResult;
    },
  } as unknown as PoolClient;

  const state = await new AuthenticationRepository().passwordState(
    client,
    tenant,
    'email',
    'member@example.com',
  );

  assert.equal(state?.user.id, '101');
  assert.match(calls[0]?.sql ?? '', /LOWER\(users\.email\) = LOWER\(\$1\)/u);
  assert.deepEqual(calls[0]?.values, ['member@example.com', '3']);
  assert.match(calls[1]?.sql ?? '', /set_config\('app\.user_id'/u);
  assert.deepEqual(calls[1]?.values, ['101']);
  assert.match(calls[2]?.sql ?? '', /FOR UPDATE OF users/u);
  assert.deepEqual(calls[2]?.values, ['101', '3']);
});

test('does not grant a user write context when the identity is unavailable', async () => {
  let queryCount = 0;
  const client = {
    query: async () => {
      queryCount += 1;
      return { rows: [] } as unknown as QueryResult;
    },
  } as unknown as PoolClient;

  const state = await new AuthenticationRepository().passwordState(
    client,
    tenant,
    'phone',
    '+8801700000999',
  );

  assert.equal(state, undefined);
  assert.equal(queryCount, 1);
});

test('binds login OTP storage and verification to the resolved user', async () => {
  const storeCalls: Array<{ sql: string; values: unknown[] }> = [];
  const storeResponses = [
    { rows: [] },
    { rows: [] },
    { rows: [{ throttled: false, recent_requests: '0' }] },
    { rows: [] },
    { rows: [] },
  ];
  const storeClient = {
    query: async (sql: string, values: unknown[] = []) => {
      storeCalls.push({ sql, values });
      return storeResponses.shift() as QueryResult;
    },
  } as unknown as PoolClient;
  const repository = new AuthenticationRepository();

  const result = await repository.storeOtp(
    storeClient,
    tenant,
    'member@example.com',
    'email',
    '101',
    'a'.repeat(64),
    new Date(Date.now() + 60_000),
  );

  assert.equal(result, 'stored');
  assert.match(storeCalls[4]?.sql ?? '', /recipient, user_id, code_hash/u);
  assert.equal(storeCalls[4]?.values[4], '101');

  let verificationSQL = '';
  const verificationClient = {
    query: async (sql: string) => {
      verificationSQL = sql;
      return { rows: [] } as unknown as QueryResult;
    },
  } as unknown as PoolClient;
  await repository.verificationState(
    verificationClient,
    tenant,
    'email',
    'member@example.com',
    'email',
  );
  assert.match(verificationSQL, /challenge\.user_id = users\.id/u);
});
