import type { PoolClient } from 'pg';
import { createPostCommandKey } from '@platform/api-client/post-creation-command';
import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  AdminTerm,
  Post,
  PostEditorOptions,
  PostTypeDefinition,
  UpdatePostInput,
  BlockTree,
} from '@platform/api-client';
import {
  DefaultAdminPostService,
  DefaultAdminTermService,
  AdminContentForbiddenError,
  AdminContentConflictError,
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
import type { BlockService } from '../blocks/types.ts';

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

const commandKey = createPostCommandKey();

test('atomic Page document uses one compiled block preparation on the owning authorized transaction', async () => {
  const page = { ...post({ post_type: 'page' }), origin_post_id: '11', inherited: false };
  const pageDefinition = { ...definition, key: 'page', capability_key: 'core.pages', hierarchical: true, taxonomies: [] };
  const client = { query: async () => ({ rows: [{ platform_admin: false, network_admin: false }] }) } as unknown as PoolClient;
  const draft: UpdatePostInput = { revision: page.revision, parent_post_id: null, menu_order: 0, locale: 'en', translation_post_id: null, title: 'Page', slug: 'page', body_markdown: '', status: 'draft', visibility: 'public', published_at: null, expected_category_term_ids: [], expected_tag_term_ids: [], category_term_ids: [], tag_term_ids: [], distribution_site_ids: [], blocks: { revision: 'b'.repeat(43), blocks: [] } };
  let preparations = 0; let effects = 0;
  const blocks = { prepareDraft: async (_tenant: unknown, _actor: unknown, postId: string, input: unknown, received: PoolClient) => {
    assert.equal(postId, '11'); assert.equal(received, client); assert.deepEqual(input, draft.blocks); preparations++; return draft.blocks!;
  }, get: async () => ({ post_id: '11', ...draft.blocks! }) as BlockTree } as unknown as BlockService;
  const repository = Object.assign(new PostReads(), {
    getForMutation: async () => page, owner: async () => ({ authorUserId: '7', postType: 'page' }),
    create: async () => ({ post: page, created: true }), delete: async () => {}, assignment: async () => ({ taxonomy: 'category', term_ids: [] }), replaceAssignment: async () => ({ taxonomy: 'category', term_ids: [] }),
    update: async (_tenant: unknown, _user: unknown, _post: unknown, _input: unknown, authorize: (client: PoolClient, owner: Post) => Promise<void>, _signal: unknown, prepare: (client: PoolClient) => Promise<unknown>) => {
      await authorize(client, page); await authorize(client, page); await prepare(client); effects++;
      return page;
    },
  });
  const service = new DefaultAdminPostService(repository as never, new AllowAllRoles(), { types: () => [pageDefinition] }, { list: async () => [{ locale: 'en' }] as never }, undefined, undefined, blocks);
  await service.update(tenant, actor, page.id, draft);
  assert.equal(preparations, 1); assert.equal(effects, 1);
});

test('Page autosave validates the active catalog inside its transaction without block publication hooks', async () => {
  const page = post({ post_type: 'page' });
  const client = { query: async () => ({ rows: [{ platform_admin: false, network_admin: false }] }) } as unknown as PoolClient;
  const snapshot: UpdatePostInput = { revision: page.revision, parent_post_id: null, menu_order: 0, locale: 'en', translation_post_id: null, title: 'Page', slug: 'page', body_markdown: '', status: 'draft', visibility: 'public', published_at: null, expected_category_term_ids: [], expected_tag_term_ids: [], category_term_ids: [], tag_term_ids: [], distribution_site_ids: [], blocks: { revision: 'b'.repeat(43), blocks: [] } };
  let validations = 0;
  const blocks = { validateDraft: async (_tenant: unknown, input: unknown, received: PoolClient, postId: string) => { assert.equal(received, client); assert.equal(postId, page.id); assert.deepEqual(input, snapshot.blocks); validations++; return snapshot.blocks!; }, prepareDraft: async () => { throw new Error('Autosave cannot publish'); } } as unknown as BlockService;
  const repository = Object.assign(new PostReads(), { owner: async () => ({ authorUserId: '7', postType: 'page' }), getForMutation: async () => page, update: async () => page, create: async () => ({ post: page, created: true }), delete: async () => {}, assignment: async () => ({ taxonomy: 'category', term_ids: [] }), replaceAssignment: async () => ({ taxonomy: 'category', term_ids: [] }),
    replaceAutosave: async (_tenant: unknown, _user: unknown, postId: string, base_revision: string, input: UpdatePostInput, authorize: (client: PoolClient, owner: Post) => Promise<void>, _signal: unknown, prepare: (client: PoolClient) => Promise<unknown>) => { await authorize(client, page); await prepare(client); return { post_id: postId, base_revision, snapshot: input, updated_at: '2026-10-13T00:00:00.000Z' }; },
  });
  const service = new DefaultAdminPostService(repository as never, new AllowAllRoles(), { types: () => [{ ...definition, key: 'page', capability_key: 'core.pages' }] }, { list: async () => [] }, undefined, undefined, blocks);
  assert.deepEqual((await service.replaceAutosave(tenant, actor, page.id, { base_revision: page.revision, snapshot })).snapshot.blocks, snapshot.blocks);
  assert.equal(validations, 1);
});
function createPostInput() {
  return {
    command_key: commandKey, post_type: 'post', locale: 'en', parent_post_id: null, menu_order: 0, translation_post_id: null, visibility: 'public' as const,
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
    create: async () => { created = true; return { post: post({ parent_post_id: '10', menu_order: 4 }), created: true }; },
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
    create: async () => ({ post: post(), created: true }), getForMutation: async () => undefined, update: async () => post(),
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

test('retired text capabilities preserve current values on update and autosave but reject edits and clears', async () => {
  const current = { ...post({ title: 'Kept title', body_markdown: 'Kept body', excerpt: 'Kept excerpt' }), origin_post_id: '11', inherited: false };
  const client = { query: async () => ({ rows: [{ platform_admin: false, network_admin: false }] }) } as unknown as PoolClient;
  let beforeFeatures: string[] = [];
  let locked = current;
  let denyEffect = false;
  let effects = 0;
  const input: UpdatePostInput = { revision: current.revision, parent_post_id: null, menu_order: 0, locale: 'en', translation_post_id: null,
    title: current.title, body_markdown: current.body_markdown, excerpt: current.excerpt, slug: 'new-address',
    status: 'draft', visibility: 'public', published_at: null, category_term_ids: [], tag_term_ids: [], expected_category_term_ids: [], expected_tag_term_ids: [], distribution_site_ids: [] };
  const repository = Object.assign(new PostReads(), {
    getForMutation: async () => current, owner: async () => ({ authorUserId: current.author_user_id, postType: current.post_type }),
    create: async () => ({ post: current, created: true }), delete: async () => {}, assignment: async () => ({ taxonomy: 'category', term_ids: [] }), replaceAssignment: async () => ({ taxonomy: 'category', term_ids: [] }),
    update: async (_tenant: unknown, _user: string, _id: string, value: UpdatePostInput, authorize: (client: PoolClient, owner: Post) => Promise<void>) => {
      await authorize(client, current); await authorize(client, locked); effects++; return { ...locked, ...value };
    },
    replaceAutosave: async (_tenant: unknown, _user: string, id: string, base: string, snapshot: UpdatePostInput, authorize: (client: PoolClient, owner: Post) => Promise<void>) => {
      await authorize(client, current); await authorize(client, locked); effects++; return { post_id: id, base_revision: base, snapshot, updated_at: current.updated_at };
    },
  });
  const service = new DefaultAdminPostService(repository as never,
    { allowed: async (_actor, _scope, _capability, _action, _context, transaction) => !transaction || !denyEffect },
    { types: () => [definition] }, { list: async () => [{ locale: 'en' }] as never }, undefined,
    { effectiveTypes: async (_tenant, transaction) => [{ ...definition, editor_features: transaction ? [] : beforeFeatures }] });
  const operations = [
    (value: UpdatePostInput) => service.update(tenant, actor, current.id, value),
    (value: UpdatePostInput) => service.replaceAutosave(tenant, actor, current.id, { base_revision: value.revision, snapshot: value }),
  ];
  for (const execute of operations) {
    for (const features of [[], ['title', 'editor', 'excerpt']]) {
      beforeFeatures = features;
      await execute(input);
      const count = effects;
      for (const field of ['title', 'body_markdown', 'excerpt'] as const) {
        for (const value of ['', 'Changed value']) await assert.rejects(execute({ ...input, [field]: value }), InvalidAdminContentInputError);
      }
      assert.equal(effects, count, 'Unsupported edits and clears cannot reach an effect');
    }
    const count = effects;
    locked = { ...current, title: 'Concurrent title', revision: 'b'.repeat(43) };
    await assert.rejects(execute(input), AdminContentConflictError);
    assert.equal(effects, count, 'The locked current value defeats stale caller proof');
    locked = { ...current, title: undefined } as unknown as typeof current;
    await assert.rejects(execute(input), InvalidAdminContentInputError);
    assert.equal(effects, count, 'Partial ownership is not an unchanged-value receipt');
    locked = current; denyEffect = true;
    await assert.rejects(execute(input), AdminContentForbiddenError);
    assert.equal(effects, count);
    denyEffect = false;
  }
});

test('NoTitle Pages can atomically save blocks while retaining their stored title', async () => {
  const current = { ...post({ post_type: 'page' }), origin_post_id: '11', inherited: true };
  const client = { query: async () => ({ rows: [{ platform_admin: false, network_admin: false }] }) } as unknown as PoolClient;
  const input: UpdatePostInput = { revision: current.revision, parent_post_id: null, menu_order: 0, locale: 'en', translation_post_id: null,
    title: current.title, slug: current.slug, body_markdown: '', status: 'draft', visibility: 'public', published_at: null,
    category_term_ids: [], tag_term_ids: [], expected_category_term_ids: [], expected_tag_term_ids: [], distribution_site_ids: [],
    blocks: { revision: 'b'.repeat(43), blocks: [] } };
  let prepared = 0;
  const blocks = { prepareDraft: async (_tenant: unknown, _actor: unknown, _id: string, _value: unknown, received: PoolClient) => {
    assert.equal(received, client); prepared++; return input.blocks!;
  }, get: async () => ({ post_id: current.id, ...input.blocks! }) } as unknown as BlockService;
  const repository = Object.assign(new PostReads(), {
    getForMutation: async () => current, owner: async () => ({ authorUserId: current.author_user_id, postType: current.post_type }),
    create: async () => ({ post: current, created: true }), delete: async () => {}, assignment: async () => ({ taxonomy: 'category', term_ids: [] }), replaceAssignment: async () => ({ taxonomy: 'category', term_ids: [] }),
    update: async (_tenant: unknown, _user: string, _id: string, value: UpdatePostInput, authorize: (client: PoolClient, owner: Post) => Promise<void>, _signal: unknown, prepare: (client: PoolClient) => Promise<unknown>) => {
      await authorize(client, current); await authorize(client, current); await prepare(client);
      assert.equal(value.title, current.title); return current;
    },
  });
  const service = new DefaultAdminPostService(repository as never, new AllowAllRoles(),
    { types: () => [{ ...definition, key: 'page', capability_key: 'core.pages', editor_features: ['editor'], taxonomies: [] }] },
    { list: async () => [{ locale: 'en' }] as never }, undefined, undefined, blocks);
  assert.equal((await service.update(tenant, actor, current.id, input)).title, current.title);
  assert.equal(prepared, 1);
});

test('authorizes and routes post creation through the mutation repository', async () => {
  let received: unknown;
  const mutation: AdminPostMutationRepository = {
    create: async (_tenant, _userId, input) => {
      received = input;
      return { post: post(), created: true };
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

test('post creation remains successful when its post-commit action fails', async () => {
  const mutation: AdminPostMutationRepository = {
    create: async () => ({ post: post(), created: true }),
    getForMutation: async () => undefined,
    update: async () => post(), delete: async () => undefined, owner: async () => undefined,
    assignment: async () => ({ taxonomy: 'category', term_ids: [] }),
    replaceAssignment: async () => ({ taxonomy: 'category', term_ids: [] }),
  };
  const service = new DefaultAdminPostService(
    Object.assign(new PostReads(), mutation),
    new AllowAllRoles(),
    { types: () => [definition] },
    { list: async () => [{ locale: 'en', label: 'English' }] as never },
    { doAction: async () => { throw new Error('hook failure'); } } as never,
  );
  const result = await service.create(tenant, actor, createPostInput());
  assert.equal(result.id, '11');
});

test('rejects post mutation without the compiled capability', async () => {
  const mutation: AdminPostMutationRepository = {
    create: async () => ({ post: post(), created: true }), getForMutation: async () => undefined, update: async () => post(),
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


test('creation replay rechecks current read/private policy and never emits a duplicate creation action', async () => {
  const committed = post({ visibility: 'private' });
  let created = true;
  let hooks = 0;
  let deniedRead = false;
  const calls: string[] = [];
  const client = { query: async (sql: string) => ({ rows: sql.includes('lock_current_requester') ? [{ platform_admin: false, network_admin: false }] : [] }) } as unknown as PoolClient;
  const mutation = {
    create: async (_tenant: TenantContext, _user: string, _input: unknown, authorize: (client: PoolClient, replay?: Post) => Promise<void>) => {
      await authorize(client);
      if (!created) await authorize(client, committed);
      return { post: committed, created };
    }, getForMutation: async () => undefined, update: async () => post(), delete: async () => undefined,
    owner: async () => undefined, assignment: async () => ({ taxonomy: 'category', term_ids: [] }),
    replaceAssignment: async () => ({ taxonomy: 'category', term_ids: [] }),
  } satisfies AdminPostMutationRepository;
  const roles: RoleAuthorization = { allowed: async (current, _scope, _capability, action, _context, transaction) => {
    if (transaction) {
      assert.equal(transaction, client); assert.equal(current.platformAdmin, false);
      calls.push(action);
      if (deniedRead && action === 'read_private') return false;
    }
    return true;
  } };
  const service = new DefaultAdminPostService(Object.assign(new PostReads(), mutation), roles, { types: () => [definition] },
    { list: async () => [{ locale: 'en', label: 'English' }] as never },
    { doAction: async () => { hooks += 1; } } as never);
  await service.create(tenant, { ...actor, platformAdmin: true }, createPostInput());
  assert.equal(hooks, 1);
  created = false;
  await service.create(tenant, actor, createPostInput());
  assert.equal(hooks, 1);
  assert.ok(calls.includes('read_own')); assert.ok(calls.includes('read_private'));
  deniedRead = true;
  await assert.rejects(service.create(tenant, actor, createPostInput()), AdminContentForbiddenError);
  assert.equal(hooks, 1);
});

test('malformed creation commands fail admission before repository effects', () => {
  for (const command_key of [createPostCommandKey(0), createPostCommandKey(Date.now() + 60_000), '', 'not-a-command', '00000000-0000-4000-8000-000000000000']) {
    assert.throws(() => normalizeCreatePost({ ...createPostInput(), command_key }), InvalidAdminContentInputError);
  }
});


test('every Post mutation rechecks current roles and active type in the owning transaction before effects', async () => {
  const client = { query: async (sql: string) => ({ rows: sql.includes('lock_current_requester') ? [{ platform_admin: false, network_admin: false }] : [] }) } as unknown as PoolClient;
  const current = post({ status: 'archived' });
  let denyCurrent = false;
  let active = true;
  let effects = 0;
  const controller = new AbortController();
  const roles: RoleAuthorization = { allowed: async (_actor, _scope, _capability, _action, _context, transaction) => !transaction || !denyCurrent };
  const runEffect = async (authorize: (client: PoolClient, owner: Post) => Promise<void>, signal?: AbortSignal) => {
    assert.equal(signal, controller.signal);
    signal?.throwIfAborted(); await authorize(client, current); effects += 1;
  };
  const repository = Object.assign(new PostReads(), {
    create: async () => ({ post: current, created: true }), getForMutation: async () => ({ ...current, origin_post_id: current.id, inherited: false }),
    owner: async () => ({ authorUserId: current.author_user_id, postType: current.post_type }),
    assignment: async () => ({ taxonomy: 'category', term_ids: [] }),
    update: async (_tenant: unknown, _user: string, _post: string, _input: unknown, authorize: (client: PoolClient, owner: Post) => Promise<void>, signal?: AbortSignal) => { await runEffect(authorize, signal); return current; },
    delete: async (_tenant: unknown, _user: string, _post: string, _revision: string, authorize: (client: PoolClient, owner: Post) => Promise<void>, signal?: AbortSignal) => runEffect(authorize, signal),
    replaceAutosave: async (_tenant: unknown, _user: string, _post: string, base: string, snapshot: unknown, authorize: (client: PoolClient, owner: Post) => Promise<void>, signal?: AbortSignal) => { await runEffect(authorize, signal); return { post_id: current.id, base_revision: base, snapshot, updated_at: current.updated_at }; },
    deleteAutosave: async (_tenant: unknown, _user: string, _post: string, authorize: (client: PoolClient, owner: Post) => Promise<void>, signal?: AbortSignal) => runEffect(authorize, signal),
    replaceAssignment: async (_tenant: unknown, _user: string, _post: string, input: { taxonomy: string; term_ids: string[] }, authorize: (client: PoolClient, owner: Post) => Promise<void>, signal?: AbortSignal) => { await runEffect(authorize, signal); return { taxonomy: input.taxonomy, term_ids: input.term_ids }; },
  });
  const service = new DefaultAdminPostService(repository as never, roles, { types: () => [definition] },
    { list: async () => [{ locale: 'en', label: 'English' }] as never }, undefined,
    { effectiveTypes: async (_tenant, transaction) => transaction && !active ? [] : [definition] });
  const snapshot = { revision: current.revision, locale: 'en', parent_post_id: null, menu_order: 0, translation_post_id: null,
    title: current.title, slug: current.slug, excerpt: '', body_markdown: '', status: 'draft' as const, visibility: 'public' as const,
    published_at: null, expected_category_term_ids: [], expected_tag_term_ids: [], category_term_ids: [], tag_term_ids: [], distribution_site_ids: [] };
  const operations = [
    () => service.update(tenant, actor, current.id, snapshot, controller.signal),
    () => service.delete(tenant, actor, current.id, current.revision, controller.signal),
    () => service.replaceAutosave(tenant, actor, current.id, { base_revision: current.revision, snapshot }, controller.signal),
    () => service.deleteAutosave(tenant, actor, current.id, controller.signal),
    () => service.replaceAssignment(tenant, actor, current.id, { taxonomy: 'category', expected_term_ids: [], term_ids: [] }, controller.signal),
  ];
  for (const operation of operations) {
    await operation(); const before = effects;
    denyCurrent = true; await assert.rejects(operation(), AdminContentForbiddenError); assert.equal(effects, before);
    denyCurrent = false; active = false; await assert.rejects(operation(), AdminContentForbiddenError); assert.equal(effects, before);
    active = true;
  }
  controller.abort(new Error('request cancelled'));
  for (const operation of operations) await assert.rejects(operation(), /request cancelled/u);
});


test('malformed Post and assignment values fail safely before string normalization', () => {
  for (const key of ['post_type', 'locale', 'title', 'slug', 'body_markdown', 'visibility', 'excerpt', 'template_key', 'post_format', 'parent_post_id']) {
    for (const value of [null, 3, {}, []]) {
      if (key === 'parent_post_id' && value === null) continue;
      assert.throws(() => normalizeCreatePost({ ...createPostInput(), [key]: value } as never), InvalidAdminContentInputError);
    }
  }
  assert.throws(() => normalizeUpdatePost(null as never), InvalidAdminContentInputError);
  assert.throws(() => normalizeAssignment({ taxonomy: 3, term_ids: [], expected_term_ids: [] } as never), InvalidAdminContentInputError);
});
