import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient, QueryResult } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import { AuthenticationRepository } from './repository.ts';
import { validateContractSchema } from '@platform/api-client/validation';

const tenant: TenantContext = {
  network_id: '3',
  network_name: 'Platform',
  site_id: '31',
  site_name: 'Platform',
  site_icon_url: null,
  url: 'https://new.platform.com',
  scope: 'site',
  status: 'private',
  origin: 'http://platform.localhost:3000',
  path_prefix: '/',
};

test('session membership is a contract-valid boolean when the Network join is absent or inactive', async () => {
  for (const membership of [true, false, null]) {
    const expiresAt = new Date('2030-01-01T00:00:00Z');
    const client = { query: async () => ({ rows: [{
      id: '101', email: 'admin@example.com', display_name: 'Administrator', platform_admin: true,
      network_role: membership === true ? 'network_admin' : '', network_member: membership,
      expires_at: expiresAt,
    }] }) } as unknown as PoolClient;
    const session = await new AuthenticationRepository().sessionByHash(client, tenant, 'a'.repeat(64));
    assert.ok(session);
    assert.equal(session.user.network_member, membership === true);
    assert.equal(session.user.network_role, membership === true ? 'network_admin' : undefined);
    assert.equal(session.expiresAt, expiresAt);
    validateContractSchema('AuthSession', { authenticated: true, user: session.user });
  }
});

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
  assert.doesNotMatch(calls[2]?.sql ?? '', /FOR UPDATE OF users/u);
  assert.deepEqual(calls[2]?.values, ['101', '3']);
});

test('revalidates and locks password state only when completing a successful sign-in', async () => {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const passwordHash = 'scrypt$16384$8$1$AAECAwQFBgcICQoLDA0ODw$ZWTuDY0OIBMSszmD8PALOfnBcGgn1awiHOcymCK_MU4';
  const responses = [
    { rows: [] },
    { rows: [{
      id: '101', email: 'member@example.com', display_name: 'Member', platform_admin: false,
      network_role: 'member', network_member: true, password_hash: passwordHash,
      failed_password_attempts: 0, password_locked_until: null,
    }] },
    { rows: [] },
    { rows: [] },
    { rows: [] },
  ];
  const client = { query: async (sql: string, values: unknown[] = []) => {
    calls.push({ sql, values });
    return responses.shift() as QueryResult;
  } } as unknown as PoolClient;

  const user = await new AuthenticationRepository().completePasswordSignIn(
    client, tenant, '101', passwordHash, 'a'.repeat(64), 'web', new Date('2030-01-01T00:00:00Z'),
  );

  assert.equal(user?.id, '101');
  assert.match(calls[1]?.sql ?? '', /FOR UPDATE OF users/u);
  assert.match(calls[1]?.sql ?? '', /users\.password_hash = \$3/u);
  assert.match(calls[1]?.sql ?? '', /password_locked_until IS NULL OR users\.password_locked_until <= NOW/u);
  assert.ok(calls.some((call) => /INSERT INTO user_session/u.test(call.sql)));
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

test('authentication resolves the nearest inherited Network membership', async () => {
  let sql = '';
  await new AuthenticationRepository().targetUser({
    query: async (query: string) => {
      sql = query;
      return { rows: [] } as unknown as QueryResult;
    },
  } as unknown as PoolClient, '8', '101');

  assert.match(sql, /effective_network_membership\(\$1::BIGINT, users\.id\)/u);
  assert.match(sql, /membership\.membership_status = 'active'/u);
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
    'mail',
    '101',
    'a'.repeat(64),
    new Date(Date.now() + 60_000),
  );

  assert.equal(result, 'stored');
  assert.match(storeCalls[2]?.sql ?? '', /scope_requests/u);
  assert.match(storeCalls[2]?.sql ?? '', /global_requests/u);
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
    'mail',
  );
  assert.match(verificationSQL, /challenge\.user_id = users\.id/u);
});

test('enforces the Site/Network quota even when the recipient has no prior row', async () => {
  const calls: string[] = [];
  const responses = [
    { rows: [] },
    { rows: [] },
    { rows: [{
      throttled: false, recent_requests: '0', scope_requests: '300', global_requests: '300',
    }] },
  ];
  const result = await new AuthenticationRepository().storeOtp({
    query: async (sql: string) => {
      calls.push(sql);
      return responses.shift() as QueryResult;
    },
  } as unknown as PoolClient, tenant, 'new@example.com', 'mail', undefined,
  'a'.repeat(64), new Date(Date.now() + 60_000));

  assert.equal(result, 'limited');
  assert.equal(calls.length, 3);
  assert.doesNotMatch(calls[2] ?? '', /global_requests\s+FROM otp\s+WHERE network_id/isu);
});

test('scopes quota locks by Site without a shared global login lock', async () => {
  const values: unknown[][] = [];
  const repository = new AuthenticationRepository();
  const run = (networkId: string, siteId: string) => repository.storeOtp({
    query: async (_sql: string, parameters: unknown[] = []) => {
      values.push(parameters);
      if (values.length % 5 === 3) return { rows: [{
        throttled: false, recent_requests: '0', scope_requests: '0', global_requests: '0',
      }] } as unknown as QueryResult;
      return { rows: [] } as unknown as QueryResult;
    },
  } as unknown as PoolClient, {
    ...tenant, network_id: networkId, site_id: siteId,
  }, `${networkId}@example.com`, 'mail', undefined, 'a'.repeat(64), new Date(Date.now() + 60_000));

  await run('3', '31');
  await run('4', '41');
  assert.equal(values[0]?.[0], 'auth:otp:login:scope:3:31');
  assert.equal(values[5]?.[0], 'auth:otp:login:scope:4:41');
  assert.ok(values.flat().every((value) => value !== 'auth:otp:login:global'));
});
