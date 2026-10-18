import type { PostEffectAuthorization } from '../admin-content/current-post-authorization.ts';
import type { PoolClient } from 'pg';
import type { AdminTransactionRunner } from '../admin-content/types.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { BlockTree, BlockTypeDefinition, PostTypeDefinition, ReplaceBlocks } from '@platform/api-client';
import { DefaultBlockService } from './service.ts';
import { BlockForbiddenError } from './errors.ts';
import { InvalidBlockInputError } from './errors.ts';
import { normalizeBlockTree } from './validation.ts';
import type { BlockRepository } from './types.ts';
import type { RoleAuthorization } from '../admin-content/types.ts';

const tenant = {
  network_id: '7', network_name: 'Network', site_id: '8', site_name: 'Site', site_icon_url: null,
  url: 'http://site.test', scope: 'site' as const, status: 'public' as const,
  origin: 'http://site.test', path_prefix: '/',
};
const postType = {
  key: 'post', owner: 'core', labels: {
    name: 'Posts', singular_name: 'Post', add_new_item: 'Add post', edit_item: 'Edit post',
    view_item: 'View post', search_items: 'Search posts', not_found: 'No posts found',
  }, capability_key: 'core.posts',
  public: true, hierarchical: false, rewrite_base: '', editor_features: [], taxonomies: [], menu_order: 0,
} as PostTypeDefinition;
const blockType = {
  key: 'core.heading', owner: 'core', category: 'Content', label: 'Heading', icon: 'heading', supports: [], render_type: 'component',
} as BlockTypeDefinition;
const tree: BlockTree = { post_id: '12', revision: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', blocks: [] };

test('nested document block inputs reject malformed nodes at the same canonical trust boundary', () => {
  const catalog = { types: () => [blockType], get: (key: string) => key === blockType.key ? blockType : undefined };
  for (const input of [null, [], {}, { revision: tree.revision, blocks: [null] }, { revision: tree.revision, blocks: ['html'] }, { revision: tree.revision, blocks: [], script: 'alert(1)' }, { revision: tree.revision, blocks: [{ client_id: 'id', block_type: 'core.heading', sort_order: 0, content: {}, metadata: {}, parent_client_id: 1 }] }]) {
    assert.throws(() => normalizeBlockTree(input as never, catalog), InvalidBlockInputError);
  }
  const block = { client_id: 'first', block_type: blockType.key, parent_client_id: null, sort_order: 0, content: {}, metadata: {} };
  assert.throws(() => normalizeBlockTree({ revision: tree.revision, blocks: [block, { ...block, client_id: 'second' }] }, catalog), InvalidBlockInputError);
});

class Roles implements RoleAuthorization {
  private readonly result: boolean;
  constructor(result = true) { this.result = result; }
  async allowed(): Promise<boolean> { return this.result; }
}
class Repository implements BlockRepository {
  async get(): Promise<BlockTree> { return tree; }
  async getPublic(): Promise<BlockTree> { return tree; }
  async postOwner(): Promise<{ authorUserId: string; postType: string; status: string }> { return { authorUserId: '42', postType: 'post', status: 'draft' }; }
  async replace(_tenant: typeof tenant, postId: string, _revision: string, blocks: ReplaceBlocks['blocks'], client: PoolClient | undefined, authorizeEffect: PostEffectAuthorization): Promise<BlockTree> {
    await authorizeEffect(client!, { author_user_id: '42', post_type: 'post' });
    return { post_id: postId, revision: tree.revision, blocks };
  }
}

test('authorizes block reads and replaces validated trees through one Core service', async () => {
  const service = new DefaultBlockService(new Repository(), { types: () => [blockType], get: (key) => key === blockType.key ? blockType : undefined }, { types: () => [postType] }, new Roles(), undefined, undefined, undefined, transaction);
  assert.deepEqual(await service.get(tenant, { userId: '42' }, '12'), tree);
  const input = { revision: tree.revision, blocks: [{ client_id: 'heading', block_type: blockType.key, parent_client_id: null, sort_order: 0, content: { text: 'Hello' }, metadata: {} }] } satisfies ReplaceBlocks;
  assert.equal((await service.replace(tenant, { userId: '42' }, '12', input)).blocks[0]?.block_type, blockType.key);
});

test('metadata is required, bounded and canonical independently of block content', () => {
  const catalog = { types: () => [blockType], get: () => blockType };
  const block = { client_id: 'metadata', block_type: blockType.key, parent_client_id: null, sort_order: 0, content: { text: 'Preserved' }, metadata: {} };
  for (const metadata of [undefined, null, [], { name: '' }, { name: ' padded' }, { name: 'x'.repeat(81) }, { name: 'bad\u007f' },
    { lock: { move: true } }, { lock: { move: true, remove: 'false' } }, { visibility: { mobile: false, tablet: true } },
    { visibility: { mobile: false, tablet: true, desktop: true, extra: false } }, { notes: 'Private' }]) {
    assert.throws(() => normalizeBlockTree({ revision: tree.revision, blocks: [{ ...block, metadata }] } as never, catalog), /metadata is invalid/u);
  }
  const metadata = { name: '😀'.repeat(80), lock: { move: true, remove: false }, visibility: { mobile: false, tablet: true, desktop: true } };
  const normalized = normalizeBlockTree({ revision: tree.revision, blocks: [{ ...block, metadata }] }, catalog);
  assert.deepEqual(normalized.blocks[0]?.metadata, metadata);
  assert.notEqual(normalized.blocks[0]?.metadata, metadata);
  assert.deepEqual(normalized.blocks[0]?.content, block.content);
});

test('fails closed when block access is denied', async () => {
  const service = new DefaultBlockService(new Repository(), { types: () => [blockType], get: () => blockType }, { types: () => [postType] }, new Roles(false));
  await assert.rejects(service.get(tenant, { userId: '42' }, '12'), BlockForbiddenError);
});

const transaction: AdminTransactionRunner = async (context, operation) => {
  context.signal?.throwIfAborted();
  const result = await operation({ query: async (sql: string) => ({ rows: sql.includes('lock_current_requester') ? [{ platform_admin: false, network_admin: false }] : [] }) } as unknown as PoolClient);
  context.signal?.throwIfAborted();
  return result;
};


test('block mutation rejects revoked current authority and cancellation before persistence', async () => {
  let writes = 0;
  const repository = new Repository();
  repository.replace = async () => { writes += 1; return tree; };
  const service = new DefaultBlockService(repository, { types: () => [blockType], get: () => blockType }, { types: () => [postType] },
    { allowed: async (_actor, _scope, _capability, _action, _context, client) => !client }, undefined, undefined, undefined, transaction);
  await assert.rejects(service.replace(tenant, { userId: '42', platformAdmin: true }, '12', { revision: tree.revision, blocks: [] }), BlockForbiddenError);
  const controller = new AbortController(); controller.abort(new Error('cancelled'));
  await assert.rejects(service.replace(tenant, { userId: '42' }, '12', { revision: tree.revision, blocks: [] }, controller.signal), /cancelled/u);
  assert.equal(writes, 0);
});
