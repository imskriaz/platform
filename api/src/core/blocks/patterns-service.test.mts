import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { BlockTypeDefinition, PostTypeDefinition } from '@platform/api-client';
import type { AdminRequestContext } from '../admin-control/types.ts';
import type { AdminTransactionRunner } from '../admin-content/types.ts';
import type { BlockRepository } from './types.ts';
import { DefaultBlockPatternService } from './patterns-service.ts';
import { DefaultBlockNoteService } from './notes-service.ts';
import { BlockForbiddenError } from './errors.ts';
import { createPostCommandKey } from '@platform/api-client/post-creation-command';
import type { BlockPatternRepository, CreateBlockPatternInput } from './patterns-types.ts';
import type { BlockNoteRepository, CreateBlockNoteInput } from './notes-types.ts';

function fixture() {
  let allowed = true, requester = true, storage = true, writes = 0;
  const context = { tenant: { network_id: '7', site_id: '8' }, actor: { userId: '42', platformAdmin: true }, transactionContext: { networkId: '7', siteId: '8', userId: '42' } } as AdminRequestContext;
  const block = { client_id: 'root', parent_client_id: null, block_type: 'core.text', sort_order: 0, content: { text: 'Authored' }, metadata: {} };
  const client = { query: async (sql: string) => {
    if (!storage) throw new Error('storage full');
    if (sql.includes('lock_current_requester')) return { rows: requester ? [{ platform_admin: false, network_admin: false }] : [], rowCount: requester ? 1 : 0 };
    if (sql.includes('FOR SHARE')) return { rows: [{ author_user_id: '42', post_type: 'page', status: 'draft' }] };
    return { rows: [], rowCount: 1 };
  } } as unknown as PoolClient;
  const transaction: AdminTransactionRunner = async (ctx, operation) => { ctx.signal?.throwIfAborted(); const result = await operation(client); ctx.signal?.throwIfAborted(); return result; };
  const blocks = { postOwner: async () => ({ authorUserId: '42', postType: 'page', status: 'draft' }), get: async (_tenant: TenantContext, _postId: string, received: PoolClient) => {
    assert.equal(received, client); return { post_id: '12', revision: 'A'.repeat(43), blocks: [block] };
  } } as unknown as BlockRepository;
  const dependencies = { blocks, roles: { allowed: async (actor: { platformAdmin?: boolean }) => { assert.equal(actor.platformAdmin, false); return allowed; } },
    postTypes: { types: () => [{ key: 'page', editor_features: ['editor'], capability_key: 'core.pages' } as PostTypeDefinition] }, runTransaction: transaction };
  const patterns = new DefaultBlockPatternService({ ...dependencies, catalog: { get: () => ({ key: 'core.text', supports: [] } as unknown as BlockTypeDefinition), types: () => [] },
    repository: { create: async (received: PoolClient, _tenant: TenantContext, _user: string, input: CreateBlockPatternInput, admit?: () => Promise<void>) => { assert.equal(received, client); await admit?.(); writes++; return { ...input, id: 'pattern' } as never; }, list: async () => ({ items: [], page: { limit: 20, offset: 0, total: 0 } }) } as unknown as BlockPatternRepository });
  const notes = new DefaultBlockNoteService({ ...dependencies, repository: { create: async (received: PoolClient, _tenant: TenantContext, _post: string, _user: string, input: CreateBlockNoteInput, admit?: () => Promise<void>) => { assert.equal(received, client); await admit?.(); writes++; return { ...input, id: 'note' } as never; }, list: async () => ({ items: [], page: { limit: 50, offset: 0, total: 0 } }) } as unknown as BlockNoteRepository });
  return { context, patterns, notes, block, writes: () => writes, deny: () => { allowed = false; }, revoke: () => { requester = false; }, fail: () => { storage = false; } };
}
test('authoring effects use pinned transactions and current Page permission instead of HTTP privilege flags', async () => {
  const f = fixture();
  await f.patterns.create(f.context, '12', { command_key: createPostCommandKey(), translation_group_id: null, locale: 'en', name: 'Saved', description: '', mode: 'copied', blocks: [f.block] });
  await f.notes.create(f.context, '12', { command_key: createPostCommandKey(), client_id: 'root', body: 'Private authoring note', reply_to: null });
  assert.equal(f.writes(), 2);
});
test('revocation, foreign context, missing Page permission, cancellation and storage failure precede authoring writes', async () => {
  for (const cause of ['revoked', 'permission', 'foreign', 'cancel', 'storage']) {
    const f = fixture();
    if (cause === 'revoked') f.revoke(); if (cause === 'permission') f.deny(); if (cause === 'storage') f.fail();
    if (cause === 'foreign') f.context.transactionContext!.siteId = '9';
    if (cause === 'cancel') { const controller = new AbortController(); controller.abort(new Error('cancelled')); f.context.signal = controller.signal; }
    await assert.rejects(f.patterns.list(f.context, '12', 'en'), cause === 'storage' || cause === 'cancel' ? /storage full|cancelled/u : BlockForbiddenError);
    await assert.rejects(f.notes.create(f.context, '12', { command_key: createPostCommandKey(), client_id: 'root', body: 'Text', reply_to: null }));
    assert.equal(f.writes(), 0);
  }
});
