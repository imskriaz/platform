import assert from 'node:assert/strict';
import test from 'node:test';
import type { BlockTree, BlockTypeDefinition, PostTypeDefinition, ReplaceBlocks } from '@alumnicommons/api-client';
import { DefaultBlockService } from './service.ts';
import { BlockForbiddenError } from './errors.ts';
import type { BlockRepository } from './types.ts';
import type { RoleAuthorization } from '../admin-content/types.ts';

const tenant = {
  network_id: '7', network_name: 'Network', site_id: '8', site_name: 'Site', site_icon_url: null,
  url: 'http://site.test', scope: 'site' as const, surface: 'website' as const, access_mode: 'public' as const,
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

class Roles implements RoleAuthorization {
  private readonly result: boolean;
  constructor(result = true) { this.result = result; }
  async allowed(): Promise<boolean> { return this.result; }
}
class Repository implements BlockRepository {
  async get(): Promise<BlockTree> { return tree; }
  async getPublic(): Promise<BlockTree> { return tree; }
  async postOwner(): Promise<{ authorUserId: string; postType: string; status: string }> { return { authorUserId: '42', postType: 'post', status: 'draft' }; }
  async replace(_tenant: typeof tenant, postId: string, _revision: string, blocks: ReplaceBlocks['blocks']): Promise<BlockTree> {
    return { post_id: postId, revision: tree.revision, blocks };
  }
}

test('authorizes block reads and replaces validated trees through one Core service', async () => {
  const service = new DefaultBlockService(new Repository(), { types: () => [blockType], get: (key) => key === blockType.key ? blockType : undefined }, { types: () => [postType] }, new Roles());
  assert.deepEqual(await service.get(tenant, { userId: '42' }, '12'), tree);
  const input = { revision: tree.revision, blocks: [{ client_id: 'heading', block_type: blockType.key, parent_client_id: null, sort_order: 0, content: { text: 'Hello' } }] } satisfies ReplaceBlocks;
  assert.equal((await service.replace(tenant, { userId: '42' }, '12', input)).blocks[0]?.block_type, blockType.key);
});

test('fails closed when block access is denied', async () => {
  const service = new DefaultBlockService(new Repository(), { types: () => [blockType], get: () => blockType }, { types: () => [postType] }, new Roles(false));
  await assert.rejects(service.get(tenant, { userId: '42' }, '12'), BlockForbiddenError);
});
