import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PlatformUserDirectoryService,
  PlatformUserNotFoundError,
  PlatformUsersForbiddenError,
  PlatformUsersInputError,
} from './users.ts';

const tenant = { network_id: '10', site_id: '20' } as never;

test('platform membership update uses platform RLS and protects the generated contract', async () => {
  let context: Record<string, unknown> | undefined;
  let parameters: readonly unknown[] | undefined;
  const service = new PlatformUserDirectoryService(async (value, operation) => {
    context = value;
    return operation({
      query: async (_sql: string, values: readonly unknown[]) => {
        parameters = values;
        return { rowCount: 1, rows: [] };
      },
    } as never);
  });

  const result = await service.updatePlatformUserMembership(
    tenant,
    { userId: '7', platformAdmin: true },
    '8',
    '11',
    { status: 'blocked' },
  );

  assert.deepEqual(result, { id: '8' });
  assert.deepEqual(context, {
    networkId: '11',
    siteId: '20',
    userId: '7',
    platformAdmin: true,
    networkAdmin: false,
  });
  assert.deepEqual(parameters, ['11', '8', 'blocked', true]);
});

test('member slug regeneration is replay-safe for a changed observed slug', async () => {
  let queryCount = 0;
  const service = new PlatformUserDirectoryService(async (_context, operation) => operation({
    query: async () => {
      queryCount += 1;
      if (queryCount === 1) return { rowCount: 1, rows: [] };
      return { rowCount: 1, rows: [{ member_slug: 'already-rotated' }] };
    },
  } as never));

  const result = await service.regenerateNetworkUserMemberSlug(
    tenant,
    { userId: '7', networkAdmin: true },
    '8',
    { expected_member_slug: 'stale-value' },
  );

  assert.deepEqual(result, { member_slug: 'already-rotated' });
  assert.equal(queryCount, 2);
});

test('user mutations fail closed for invalid authority and identifiers', async () => {
  const service = new PlatformUserDirectoryService();
  await assert.rejects(
    service.updatePlatformUserMembership(tenant, { userId: '7' }, '8', '11', { status: 'active' }),
    PlatformUsersForbiddenError,
  );
  await assert.rejects(
    service.regenerateNetworkUserMemberSlug(tenant, { userId: '7', networkAdmin: true }, '0', { expected_member_slug: 'current' }),
    PlatformUsersInputError,
  );
});

test('network and Site directory projections use canonical role keys and bounded Site access', async () => {
  const statements: string[] = [];
  const parameters: Array<readonly unknown[]> = [];
  let queryIndex = 0;
  const service = new PlatformUserDirectoryService(async (_context, operation) => operation({
    query: async (sql: string, values: readonly unknown[]) => {
      statements.push(sql);
      parameters.push(values);
      queryIndex += 1;
      if (queryIndex === 1) return { rows: [{ total: '1' }] };
      if (queryIndex === 2) {
        return {
          rows: [{
            id: '8',
            display_name: 'Member',
            email: 'member@example.test',
            member_slug: 'opaque-member',
            role: 'custom.editor',
            status: 'active',
            joined_at: '2026-01-01T00:00:00.000Z',
            role_editable: true,
          }],
        };
      }
      throw new Error('Unexpected query.');
    },
  } as never));

  const result = await service.listNetwork(
    tenant,
    { userId: '7', networkAdmin: true },
    { roleScope: 'site', search: 'Member', limit: 25, offset: 0 },
  );

  assert.deepEqual(result.items[0], {
    id: '8',
    display_name: 'Member',
    email: 'member@example.test',
    member_slug: 'opaque-member',
    role: 'custom.editor',
    status: 'active',
    joined_at: '2026-01-01T00:00:00.000Z',
    role_editable: true,
  });
  assert.match(statements[1] ?? '', /role_assignments/u);
  assert.match(statements[1] ?? '', /default_role/u);
  assert.deepEqual(parameters, [
    ['10', 'Member'],
    ['10', 'Member', 25, 0, 'site', '20'],
  ]);
});

test('platform role options reject a selected scope that does not exist', async () => {
  let roleListCalled = false;
  const service = new PlatformUserDirectoryService(
    async (_context, operation) => operation({
      query: async () => ({ rows: [] }),
    } as never),
    {
      list: async () => {
        roleListCalled = true;
        return { items: [] };
      },
      bulkAssign: async () => ({ updated_user_ids: [], role_key: 'user' }),
    },
  );

  await assert.rejects(
    service.listPlatformUserRoleOptions(tenant, { userId: '7', platformAdmin: true }, 'site', '10', '999'),
    PlatformUserNotFoundError,
  );
  assert.equal(roleListCalled, false);
});
