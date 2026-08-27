import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  AdminTerm,
  Post,
  PostEditorOptions,
  PostTypeDefinition,
} from '@platform/api-client';
import {
  DefaultAdminPostService,
  DefaultAdminTermService,
  AdminContentForbiddenError,
  InvalidAdminContentInputError,
} from './service.ts';
import {
  normalizeAssignment,
  normalizeCreatePost,
  normalizeCreateTerm,
  normalizeUpdatePost,
} from './mutation-validation.ts';
import type {
  AdminPostRepository,
  AdminPostMutationRepository,
  AdminTermRepository,
  AdminTermMutationRepository,
  RoleAuthorization,
} from './types.ts';
import type { RoleActor } from '../roles/types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

const tenant: TenantContext = {
  network_id: '2', network_name: 'Network', site_id: '20', site_name: 'Site',
  site_icon_url: null, url: 'http://site.test', scope: 'site', status: 'public',
  origin: 'http://site.test', path_prefix: '/',
};
const actor: RoleActor = { userId: '7', networkId: '2' };
const definition: PostTypeDefinition = {
  key: 'post', owner: 'core',
  labels: { name: 'Posts', singular_name: 'Post', add_new_item: 'Add', edit_item: 'Edit', view_item: 'View', search_items: 'Search', not_found: 'Missing' },
  capability_key: 'core.posts', public: true, hierarchical: false, rewrite_base: 'posts',
  editor_features: ['title', 'editor'], taxonomies: ['category', 'tag'], menu_order: 0,
};

class AllowAllRoles implements RoleAuthorization {
  async allowed(): Promise<boolean> { return true; }
}

class DenyRoles implements RoleAuthorization {
  async allowed(): Promise<boolean> { return false; }
}

class PostReads implements AdminPostRepository {
  async list(): Promise<{ items: Post[]; page: { limit: number; offset: number; total: number } }> {
    return { items: [], page: { limit: 50, offset: 0, total: 0 } };
  }
  async get(): Promise<Post | undefined> { return undefined; }
  async type(): Promise<string | undefined> { return undefined; }
  async editorOptions(): Promise<PostEditorOptions> {
    return { network_id: '2', network_name: 'Network', primary_locale: 'en', languages: [], distribution_sites: [], translation_candidates: [], parent_candidates: [] };
  }
  async permalinkSettings(): Promise<{ structure: string; primaryLocale: string }> {
    return { structure: '', primaryLocale: 'en' };
  }
}

function post(overrides: Partial<Post> = {}): Post {
  return {
    id: '11', network_id: '2', site_id: '20', parent_post_id: null, menu_order: 0, author_user_id: '7', author_display_name: 'Editor', comment_count: 0, post_type: 'post', locale: 'en',
    permalink_path: '/', translation_group_id: '11', translations: [], title: 'Title', slug: 'title',
    body_markdown: '', category_term_ids: [], category_terms: [], tag_term_ids: [], tag_terms: [], distribution_site_ids: [],
    status: 'draft', visibility: 'public', created_at: '2026-08-01T00:00:00.000Z',
    updated_at: '2026-08-01T00:00:00.000Z', revision: 'a'.repeat(43), ...overrides,
  };
}

function createPostInput() {
  return {
    post_type: 'post', locale: 'en', parent_post_id: null, menu_order: 0, translation_post_id: null, visibility: 'public' as const,
    title: '  Hello  ', slug: 'Hello', excerpt: undefined, body_markdown: 'Body',
    category_term_ids: ['3', '2'], tag_term_ids: [], distribution_site_ids: [],
  };
}

test('normalizes mutation payloads using the OpenAPI bounds and canonical id order', () => {
  assert.deepEqual(normalizeCreatePost(createPostInput()), {
    ...createPostInput(), title: 'Hello', slug: 'hello', excerpt: '', category_term_ids: ['2', '3'],
  });
  assert.equal(normalizeCreatePost({ ...createPostInput(), title: '' }).title, '');
  assert.throws(() => normalizeCreatePost({ ...createPostInput(), menu_order: 1_000_001 }), InvalidAdminContentInputError);
  assert.deepEqual(normalizeAssignment({ taxonomy: 'tag', expected_term_ids: ['2'], term_ids: ['3', '1'] }), {
    taxonomy: 'tag', expected_term_ids: ['2'], term_ids: ['1', '3'],
  });
  assert.equal(normalizeCreateTerm({ taxonomy: 'category', locale: 'en', name: 'Name', slug: 'name', description: '', sort_order: 0 }).parent_term_id, null);
  assert.throws(() => normalizeUpdatePost({
    revision: 'bad', locale: 'en', parent_post_id: null, menu_order: 0, translation_post_id: null, title: 'Title', slug: 'title', excerpt: '', body_markdown: '',
    expected_category_term_ids: [], expected_tag_term_ids: [], category_term_ids: [], tag_term_ids: [], distribution_site_ids: [],
    status: 'draft', visibility: 'public', published_at: null,
  }), InvalidAdminContentInputError);
});

test('permits parents only through hierarchical compiled post type definitions', async () => {
  let created = false;
  const mutation: AdminPostMutationRepository = {
    create: async () => { created = true; return post({ parent_post_id: '10', menu_order: 4 }); },
    getForMutation: async () => undefined,
    update: async () => post(), delete: async () => undefined, owner: async () => undefined,
    assignment: async () => ({ taxonomy: 'category', term_ids: [] }),
    replaceAssignment: async () => ({ taxonomy: 'category', term_ids: [] }),
  };
  const repository = Object.assign(new PostReads(), mutation);
  const languages = { list: async () => [{ language_key: 'english', name: 'English', locale: 'en', flag_emoji: '🇬🇧', path_segment: 'en' }] };
  const input = { ...createPostInput(), parent_post_id: '10', menu_order: 4 };
  const flat = new DefaultAdminPostService(repository, new AllowAllRoles(), { types: () => [definition] }, languages);
  await assert.rejects(() => flat.create(tenant, actor, input), InvalidAdminContentInputError);
  assert.equal(created, false);

  const hierarchical = { ...definition, key: 'page', hierarchical: true, editor_features: ['title', 'editor', 'page-attributes'], taxonomies: [] };
  const pages = new DefaultAdminPostService(repository, new AllowAllRoles(), { types: () => [hierarchical] }, languages);
  await pages.create(tenant, actor, { ...input, post_type: 'page', category_term_ids: [] });
  assert.equal(created, true);
});

test('rejects values for editor features the post type did not register', async () => {
  const mutation: AdminPostMutationRepository = {
    create: async () => post(), getForMutation: async () => undefined, update: async () => post(),
    delete: async () => undefined, owner: async () => undefined,
    assignment: async () => ({ taxonomy: 'category', term_ids: [] }),
    replaceAssignment: async () => ({ taxonomy: 'category', term_ids: [] }),
  };
  const service = new DefaultAdminPostService(
    Object.assign(new PostReads(), mutation),
    new AllowAllRoles(),
    { types: () => [{ ...definition, editor_features: [] }] },
    { list: async () => [{ language_key: 'english', name: 'English', locale: 'en', flag_emoji: '🇬🇧', path_segment: 'en' }] },
  );
  await assert.rejects(() => service.create(tenant, actor, createPostInput()), InvalidAdminContentInputError);
  await service.create(tenant, actor, { ...createPostInput(), title: '', body_markdown: '' });
});

test('authorizes and routes post creation through the mutation repository', async () => {
  let received: unknown;
  const mutation: AdminPostMutationRepository = {
    create: async (_tenant, _userId, input) => {
      received = input;
      return post();
    },
    getForMutation: async () => undefined,
    update: async () => post(),
    delete: async () => undefined,
    owner: async () => undefined,
    assignment: async () => ({ taxonomy: 'category', term_ids: [] }),
    replaceAssignment: async () => ({ taxonomy: 'category', term_ids: [] }),
  };
  const repository = Object.assign(new PostReads(), mutation);
  const service = new DefaultAdminPostService(repository, new AllowAllRoles(), { types: () => [definition] }, {
    list: async () => [{ language_key: 'english', name: 'English', locale: 'en', flag_emoji: '🇬🇧', path_segment: 'en' }],
  });
  const result = await service.create(tenant, actor, createPostInput());
  assert.equal(result.id, '11');
  assert.deepEqual(received, { ...createPostInput(), title: 'Hello', slug: 'hello', excerpt: '', category_term_ids: ['2', '3'] });
});

test('rejects post mutation without the compiled capability', async () => {
  const mutation: AdminPostMutationRepository = {
    create: async () => post(), getForMutation: async () => undefined, update: async () => post(),
    delete: async () => undefined, owner: async () => undefined,
    assignment: async () => ({ taxonomy: 'category', term_ids: [] }),
    replaceAssignment: async () => ({ taxonomy: 'category', term_ids: [] }),
  };
  const service = new DefaultAdminPostService(Object.assign(new PostReads(), mutation), new DenyRoles(), { types: () => [definition] }, {
    list: async () => [{ language_key: 'english', name: 'English', locale: 'en', flag_emoji: '🇬🇧', path_segment: 'en' }],
  });
  await assert.rejects(() => service.create(tenant, actor, createPostInput()), AdminContentForbiddenError);
});

test('authorizes term creation and uses the term mutation repository', async () => {
  let received: unknown;
  const term: AdminTerm = {
    id: '5', network_id: '2', inherited: false, translation_group_id: '5', taxonomy: 'category', locale: 'en', name: 'News', slug: 'news', description: '', sort_order: 0,
    status: 'active', post_count: 0, created_at: '2026-08-01T00:00:00.000Z', updated_at: '2026-08-01T00:00:00.000Z', revision: 'b'.repeat(43),
  };
  const reads: AdminTermRepository = {
    list: async () => ({ items: [], page: { limit: 50, offset: 0, total: 0 } }),
    get: async () => undefined,
  };
  const mutation: AdminTermMutationRepository = {
    create: async (_tenant, input) => { received = input; return term; },
    getForMutation: async () => undefined,
    update: async () => term,
    delete: async () => undefined,
  };
  const service = new DefaultAdminTermService(Object.assign(reads, mutation), new AllowAllRoles());
  assert.equal((await service.create(tenant, actor, { taxonomy: 'category', locale: 'en', name: ' News ', slug: 'News', description: '', sort_order: 0 })).id, '5');
  assert.deepEqual(received, { taxonomy: 'category', locale: 'en', parent_term_id: null, translation_term_id: null, name: 'News', slug: 'news', description: '', sort_order: 0 });
});
