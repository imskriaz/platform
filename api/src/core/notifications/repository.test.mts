import assert from 'node:assert/strict';
import test from 'node:test';
import { NotificationRepository } from './repository.ts';
import { NotificationRevisionConflictError } from './errors.ts';

const tenant = {
  network_id: '7', network_name: 'Network', site_id: '8', site_name: 'Site', site_icon_url: null,
  url: 'http://site.localhost:3000', scope: 'site' as const, surface: 'website' as const,
  access_mode: 'public' as const, origin: 'http://site.localhost:3000', path_prefix: '/',
};
const actor = {
  userId: '12',
  transactionContext: { networkId: '7', siteId: '8', userId: '12' },
};
const date = new Date('2026-08-21T10:00:00.000Z');

test('lists one bounded keyset page with a capped unread summary', async () => {
  let values: unknown[] = [];
  let query = '';
  const repository = new NotificationRepository(async (context, operation) => {
    assert.deepEqual(context, actor.transactionContext);
    return operation({
      query: async (sql: string, parameters: unknown[]) => {
        query = sql;
        values = parameters;
        return {
          rows: [
            row('20', 'unread'),
            row('19', 'read'),
            row('18', 'read'),
          ].map((item) => ({
            ...item,
            unread_count: '100',
            unread_overflow: true,
            unread_through_id: '20',
          })),
        };
      },
    } as never);
  });

  const result = await repository.list(tenant, actor, {
    status: 'inbox', beforeId: '30', limit: 2,
  });
  assert.deepEqual(values, ['7', '12', '8', 'inbox', '30', 3]);
  assert.equal((query.match(/visibility = 'inbox'/gu) ?? []).length, 2);
  assert.equal(result.items.length, 2);
  assert.equal(result.next_before_id, '19');
  assert.equal(result.unread_count, 100);
  assert.equal(result.unread_overflow, true);
  assert.equal(result.items[0]?.action_path, '/content');
});

test('treats a repeated exact-state update as idempotent and rejects stale competing state', async () => {
  let currentStatus: 'read' | 'archived' = 'read';
  const queries: string[] = [];
  const repository = new NotificationRepository(async (_context, operation) => operation({
    query: async (sql: string) => {
      queries.push(sql);
      return sql.includes('UPDATE notifications')
        ? { rows: [] }
        : { rows: [row('20', currentStatus)] };
    },
  } as never));

  assert.equal((await repository.updateState(tenant, actor, '20', {
    status: 'read', revision: date.toISOString(),
  })).status, 'read');
  assert.ok(queries.every((sql) => sql.includes("visibility = 'inbox'")));
  currentStatus = 'archived';
  await assert.rejects(
    repository.updateState(tenant, actor, '20', {
      status: 'read', revision: date.toISOString(),
    }),
    NotificationRevisionConflictError,
  );
});

function row(id: string, status: 'unread' | 'read' | 'archived') {
  return {
    id,
    site_id: null,
    title: 'Welcome',
    body: 'Your notification center is ready.',
    action_url: '/content',
    status,
    read_at: status === 'read' ? date : null,
    archived_at: status === 'archived' ? date : null,
    created_at: date,
    updated_at: date,
    revision: '2026-08-21T10:00:00.000000Z',
  };
}
