import assert from 'node:assert/strict';
import test from 'node:test';
import type { PostEditorOptions, PostTypeDefinition } from '@platform/api-client';
import { DefaultAdminPostService, DefaultAdminTermService, AdminContentForbiddenError, InvalidAdminContentInputError } from './service.ts';
import type { AdminPostRepository, AdminTermRepository, RoleAuthorization } from './types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

const tenant: TenantContext = {
  network_id: '7', network_name: 'Network', site_id: '8', site_name: 'Site', site_icon_url: null,
  url: 'http://site.test', scope: 'site', status: 'public', origin: 'http://site.test', path_prefix: '/',
};
const definition = { key: 'post', owner: 'core', labels: { name: 'Posts', singular_name: 'Post', add_new_item: 'Add', edit_item: 'Edit', view_item: 'View', search_items: 'Search', not_found: 'Missing' }, capability_key: 'core.posts', public: true, hierarchical: false, rewrite_base: 'posts', editor_features: [], taxonomies: ['category', 'tag'], menu_order: 0 } as PostTypeDefinition;

class Roles implements RoleAuthorization {
  private readonly result: boolean;
  constructor(result = true) { this.result = result; }
  async allowed(): Promise<boolean> { return this.result; }
}
class CapturingRoles implements RoleAuthorization {
  readonly capabilities: string[] = [];
  async allowed(_actor: unknown, _scope: unknown, capability: string): Promise<boolean> {
    this.capabilities.push(capability);
    return true;
  }
}
class Posts implements AdminPostRepository {
  async list(): Promise<any> { return { items: [], page: { limit: 50, offset: 0, total: 0 } }; }
  async get(): Promise<any> { return undefined; }
  async type(): Promise<string | undefined> { return undefined; }
  async editorOptions(): Promise<PostEditorOptions> { return { network_id: '7', network_name: 'Network', primary_locale: 'en-US', languages: [], distribution_sites: [], translation_candidates: [], parent_candidates: [] }; }
  async permalinkSettings(): Promise<{ structure: string; primaryLocale: string }> { return { structure: '', primaryLocale: 'en-US' }; }
}
class Terms implements AdminTermRepository {
  async list(): Promise<any> { return { items: [], page: { limit: 50, offset: 0, total: 0 } }; }
  async get(): Promise<any> { return undefined; }
}
class PostWithItem extends Posts {
  async list(): Promise<any> {
    return { items: [{ id: '22', network_id: '7', site_id: '8', parent_post_id: null, menu_order: 0, author_user_id: '12', author_display_name: 'Editor', comment_count: 0, post_type: 'post', locale: 'en-US', permalink_path: '/', translation_group_id: '22', translations: [], title: 'Hello', slug: 'hello', body_markdown: '', category_term_ids: [], category_terms: [], tag_term_ids: [], tag_terms: [], distribution_site_ids: [], status: 'draft', visibility: 'public', created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', revision: 'r' }], page: { limit: 50, offset: 0, total: 1 } };
  }
}

class AutosavePosts extends Posts {
  autosaveUserId = '';
  async type(): Promise<string> { return 'event'; }
  async autosave(_tenant: TenantContext, userId: string): Promise<null> {
    this.autosaveUserId = userId;
    return null;
  }
}

test('filters post types by read or create capability', async () => {
    const service = new DefaultAdminPostService(new Posts(), new Roles(), { types: () => [definition] }, { list: async () => [] });
    assert.deepEqual(await service.listTypes(tenant, { userId: '12', networkId: '7' }), { items: [definition] });
});

test('fails closed when no post read capability exists', async () => {
    const service = new DefaultAdminPostService(new Posts(), new Roles(false), { types: () => [definition] }, { list: async () => [] });
    await assert.rejects(service.list(tenant, { userId: '12', networkId: '7' }, { post_type: 'post', limit: 50, offset: 0 }), AdminContentForbiddenError);
});

test('builds an authoritative post permalink from the Site settings and compiled type', async () => {
  const service = new DefaultAdminPostService(new PostWithItem(), new Roles(), { types: () => [definition] }, { list: async () => [] });
  const page = await service.list(tenant, { userId: '12', networkId: '7' }, { post_type: 'post', limit: 50, offset: 0 });
  assert.equal(page.items[0]?.permalink_path, '/posts/hello/');
});

test('authorizes autosaves with the registered custom post type capability and editor identity', async () => {
  const events = { ...definition, key: 'event', capability_key: 'events.manage' } as PostTypeDefinition;
  const repository = new AutosavePosts();
  const roles = new CapturingRoles();
  const service = new DefaultAdminPostService(repository, roles, { types: () => [events] }, { list: async () => [] });
  assert.equal(await service.autosave(tenant, { userId: '12', networkId: '7' }, '22'), null);
  assert.equal(repository.autosaveUserId, '12');
  assert.deepEqual(new Set(roles.capabilities), new Set(['events.manage']));
});

test('validates editor input and taxonomy authorization', async () => {
    const service = new DefaultAdminPostService(new Posts(), new Roles(), { types: () => [definition] }, { list: async () => [] });
    await assert.rejects(service.editorOptions(tenant, { userId: '12', networkId: '7' }, { post_type: 'post', limit: 51 }), InvalidAdminContentInputError);
    const terms = new DefaultAdminTermService(new Terms(), new Roles(false));
    await assert.rejects(terms.list(tenant, { userId: '12', networkId: '7' }, { taxonomy: 'category', locale: 'en', limit: 50, offset: 0 }), AdminContentForbiddenError);
});
