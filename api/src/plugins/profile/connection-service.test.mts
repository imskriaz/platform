import assert from 'node:assert/strict';
import test from 'node:test';
import { ProfileConnectionService, ProfileConnectionInputError } from './connection-service.ts';
import { connectionRevision, type ProfileConnectionRow } from './connection-repository.ts';

const tenant = { network_id: '1', site_id: '2' } as never;
const actor = { userId: '7', platformAdmin: false, networkAdmin: false, siteAdmin: false };

function row(status: ProfileConnectionRow['status'] = 'pending'): ProfileConnectionRow {
  return {
    id: '3', network_id: '1', requester_user_id: '7', addressee_user_id: '8',
    requester_display_name: 'Member', addressee_display_name: 'Other', status,
    updated_at: new Date('2026-09-02T00:00:00.000Z'),
  };
}

function service(repository: Record<string, unknown>, actions: string[] = []) {
  const run = async <T,>(_context: unknown, operation: (client: never) => Promise<T>) => operation({} as never);
  const hooks = { doAction: async (name: string) => { actions.push(name); } } as never;
  return new ProfileConnectionService(repository as never, run, run, hooks);
}

test('maps Profile connections and emits typed lifecycle actions', async () => {
  const pending = row();
  const actions: string[] = [];
  const result = service({
    list: async () => ({ rows: [pending], total: 1 }),
    request: async () => pending,
    update: async () => ({ ...pending, status: 'accepted' }),
    remove: async () => ({ ...pending, status: 'removed' }),
  }, actions);
  const page = await result.list(tenant, actor, { limit: 30, offset: 0 });
  assert.equal(page.items[0]?.revision, connectionRevision(pending));
  await result.request(tenant, actor, '8', 'request-key-123456');
  await result.update(tenant, { ...actor, userId: '8' }, '7', { revision: connectionRevision(pending), status: 'accepted' });
  await result.remove(tenant, actor, '8', connectionRevision({ ...pending, status: 'accepted' }));
  assert.deepEqual(actions, ['profile.connection.requested', 'profile.connection.updated', 'profile.connection.removed']);
});

test('rejects unbounded connection list input', async () => {
  const result = service({ list: async () => ({ rows: [], total: 0 }) });
  await assert.rejects(() => result.list(tenant, actor, { limit: 0, offset: 0 }), ProfileConnectionInputError);
});
