import assert from 'node:assert/strict';
import test from 'node:test';
import type { TenantContext } from '../tenancy/resolver.ts';
import { CommentNotFoundError } from './errors.ts';
import { CommentsService } from './service.ts';
import type { AdminComment, CommentActor, CommentRepositoryContract } from './types.ts';

const tenant: TenantContext = {
  network_id: '1', network_name: 'Network', site_id: '2', site_name: 'Site', site_icon_url: null,
  url: 'https://example.test', scope: 'site', status: 'public', origin: 'https://example.test', path_prefix: '/',
};
const actor: CommentActor = { userId: '7', transactionContext: { networkId: '1', siteId: '2', userId: '7' } };
const roleActor = { userId: '7', siteAdmin: true };
const timestamp = '2026-08-25T10:00:00.000Z';

test('fails closed when a post type does not declare comments support', async () => {
  const service = createService(repository({ postType: async () => 'page' }), ['post']);
  await assert.rejects(service.listApproved(tenant, '3', undefined, {
    parentCommentId: null, limit: 20,
  }), CommentNotFoundError);
});

test('uses the registered-user owner edit window without elevating the transaction', async () => {
  let mode: string | undefined;
  let transaction = {};
  const current = comment({ author_user_id: '7', created_at: new Date().toISOString() });
  const repo = repository({
    get: async () => current,
    edit: async (_tenant, receivedActor, _id, _input, receivedMode) => {
      transaction = receivedActor.transactionContext;
      mode = receivedMode;
      return current;
    },
  });
  const service = createService(repo, ['post']);
  await service.edit(tenant, actor, roleActor, '4', {
    bodyMarkdown: 'Edited', attachmentAssetId: null, revision: current.revision,
  });
  assert.equal(mode, 'owner');
  assert.deepEqual(transaction, actor.transactionContext);
});

test('enforces participation capabilities before writes', async () => {
  const actions: string[] = [];
  const service = new CommentsService(
    repository({}),
    { allowed: async (_actor, _scope, _capability, action) => { actions.push(action); return true; } },
    catalog(['post']),
    { sendNotification: async () => ({ notificationId: '1', status: 'in_progress', deduplicated: false }) },
  );
  await service.submit(tenant, actor, roleActor, '3', {
    parentCommentId: null, attachmentAssetId: null, bodyMarkdown: 'Comment', idempotencyKey: 'comment-1',
  });
  await service.setReaction(tenant, actor, roleActor, '4', 'like');
  await service.setSubscription(tenant, actor, roleActor, '3', { commentId: null, subscribed: true });
  assert.deepEqual(actions, ['create', 'react', 'subscribe']);
});

test('returns committed moderation even when bounded notification enqueue fails', async () => {
  const pending = comment({ status: 'pending' });
  const approved = comment({ status: 'approved' });
  const repo = repository({
    get: async () => pending,
    moderate: async () => approved,
    subscriberUserIds: async () => ['8'],
  });
  const errors: unknown[][] = [];
  const originalError = console.error;
  console.error = (...values: unknown[]) => { errors.push(values); };
  try {
    const service = new CommentsService(
      repo,
      { allowed: async () => true },
      catalog(['post']),
      { sendNotification: async () => { throw new Error('queue offline'); } },
    );
    const result = await service.adminModerate(tenant, actor, roleActor, '4', {
      status: 'approved', revision: pending.revision,
    });
    assert.equal(result.status, 'approved');
    assert.ok(errors.some((entry) => String(entry[0]).includes('could not all be queued')));
  } finally {
    console.error = originalError;
  }
});

function createService(repo: CommentRepositoryContract, supported: string[]) {
  return new CommentsService(
    repo,
    { allowed: async () => true },
    catalog(supported),
    { sendNotification: async () => ({ notificationId: '1', status: 'in_progress', deduplicated: false }) },
  );
}

function catalog(supported: string[]) {
  return { types: () => [
    { key: 'post', editor_features: supported.includes('post') ? ['comments'] : [] },
    { key: 'page', editor_features: supported.includes('page') ? ['comments'] : [] },
  ] as never };
}

function repository(overrides: Partial<CommentRepositoryContract>): CommentRepositoryContract {
  const defaults = {
    postType: async () => 'post',
    listApproved: async () => ({ items: [], page: { limit: 20, total: 0 } }),
    listApprovedUpdates: async () => ({ items: [], page: { limit: 20, total: 0 } }),
    submit: async () => comment(), get: async () => comment(),
    adminList: async () => ({ items: [], page: { limit: 20, offset: 0, total: 0 } }),
    edit: async () => comment(), moderate: async () => comment(), delete: async () => undefined,
    setReaction: async () => comment(), setSubscription: async () => ({ subscribed: true }),
    subscriberUserIds: async () => [], setMeta: async () => comment(), deleteMeta: async () => comment(),
  } satisfies CommentRepositoryContract;
  return { ...defaults, ...overrides };
}

function comment(overrides: Partial<AdminComment> = {}): AdminComment {
  return {
    id: '4', post_id: '3', post_type: 'post', parent_comment_id: null,
    author_user_id: '7', author_display_name: 'Member', attachment_asset_id: null,
    attachment_content_url: null, body_markdown: 'Comment', status: 'pending', status_before_trash: null,
    moderated_by_user_id: null, moderated_at: null, edited_by_user_id: null, edited_at: null,
    reaction_counts: {}, viewer_reaction: null, reply_count: 0, meta: [],
    created_at: timestamp, updated_at: timestamp, revision: 'r'.repeat(43), ...overrides,
  };
}
