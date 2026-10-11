import assert from 'node:assert/strict';
import test from 'node:test';
import type { AdminTerm, PostEditorOptions, PostTypeDefinition } from '@platform/api-client';
import { DefaultAdminPostService, DefaultAdminTermService, AdminContentForbiddenError, AdminContentNotFoundError, InvalidAdminContentInputError } from './service.ts';
import type { AdminPostRepository, AdminTermRepository, AdminTermMutationRepository, RoleAuthorization, TermMutationInput } from './types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { PoolClient } from 'pg';
import type { TransactionContext } from '../../database/pool.ts';
import { isPositiveContentId, normalizeCreateTerm } from './mutation-validation.ts';
import { adminTermFieldLimits } from '@platform/api-client/validation';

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

test('post detail distinguishes missing/deleted from malformed and permission-denied records before publishing data', async () => {
  const repository = new Posts();
  let typeCalls = 0; let getCalls = 0; let roleCalls = 0;
  let postType: string | undefined;
  let allowed = false;
  const item = (await new PostWithItem().list()).items[0];
  let value: typeof item;
  repository.type = async () => { typeCalls++; return postType; };
  repository.get = async () => { getCalls++; return value; };
  const roles: RoleAuthorization = { allowed: async () => { roleCalls++; return allowed; } };
  const service = new DefaultAdminPostService(repository, roles, { types: () => [definition] }, { list: async () => [] });
  const actor = { userId: '12', networkId: tenant.network_id };
  for (const id of ['', '0', '-1', '01', 'malformed']) {
    await assert.rejects(() => service.get(tenant, actor, id), InvalidAdminContentInputError);
  }
  assert.equal(typeCalls, 0); assert.equal(roleCalls, 0); assert.equal(getCalls, 0);
  // The scoped repository returns no type for missing, deleted or tenant-hidden content.
  await assert.rejects(() => service.get(tenant, actor, '22'), AdminContentNotFoundError);
  assert.equal(typeCalls, 1); assert.equal(roleCalls, 0); assert.equal(getCalls, 0);
  postType = 'post';
  await assert.rejects(() => service.get(tenant, actor, '22'), AdminContentForbiddenError);
  assert.equal(roleCalls, 3); assert.equal(getCalls, 0);
  allowed = true;
  await assert.rejects(() => service.get(tenant, actor, '22'), AdminContentForbiddenError);
  assert.equal(getCalls, 1);
  value = item;
  const result = await service.get(tenant, actor, '22');
  assert.equal(result.id, item.id); assert.equal(result.permalink_path, '/posts/hello/');
  assert.equal(getCalls, 2);
  // A later deletion has the same canonical missing outcome and publishes no prior record.
  postType = undefined;
  await assert.rejects(() => service.get(tenant, actor, '22'), AdminContentNotFoundError);
  assert.equal(getCalls, 2);
  const unavailable = new Error('repository unavailable');
  repository.type = async () => { throw unavailable; };
  await assert.rejects(() => service.get(tenant, actor, '22'), (error: unknown) => error === unavailable);
  assert.equal(getCalls, 2);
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

const term: AdminTerm = { id: '22', network_id: '7', inherited: false, translation_group_id: '22', parent_term_id: null,
  taxonomy: 'category', locale: 'en', name: 'News', slug: 'news', description: '', sort_order: 0, status: 'active', post_count: 0,
  created_at: '2026-10-11T00:00:00Z', updated_at: '2026-10-11T00:00:00Z', revision: 'a'.repeat(43) };
const termActor = { userId: '12', networkId: '7' };
const termScope: TransactionContext = { networkId: '7', siteId: '8', userId: '12' };

function termServiceFixture(roles: RoleAuthorization = new Roles()) {
  const state = { effects: 0, contexts: [] as TransactionContext[], created: undefined as TermMutationInput | undefined };
  const client = { query: async (sql: string) => ({ rows: sql.includes('lock_current_requester') ? [{ platform_admin: false, network_admin: false }] : [] }) } as unknown as PoolClient;
  const effect = async (context: TransactionContext, authorize: (client: PoolClient) => Promise<void>) => {
    state.contexts.push(context);
    await authorize(client);
    state.effects++;
  };
  const repository: AdminTermRepository & AdminTermMutationRepository = {
    list: async (_tenant, input, context, authorize) => { await effect(context, authorize); return { items: [term], page: { limit: input.limit, offset: input.offset, total: 1 } }; },
    get: async (_tenant, _id, context, authorize) => { await effect(context, authorize); return term; },
    create: async (_tenant, input, context, authorize) => { await effect(context, authorize); state.created = input; return term; },
    getForMutation: async (_tenant, _id, context, authorize) => { await effect(context, authorize); return term; },
    update: async (_tenant, _id, _input, context, authorize) => { await effect(context, authorize); return term; },
    delete: async (_tenant, _id, _revision, context, authorize) => { await effect(context, authorize); },
  };
  return { service: new DefaultAdminTermService(repository, roles), state, client };
}

function termServiceCalls(service: DefaultAdminTermService, context: TransactionContext, actor = termActor) {
  const input = { taxonomy: 'category' as const, locale: 'en', name: 'News', slug: 'news' };
  return [
    () => service.list(tenant, actor, { taxonomy: 'category', locale: 'en', limit: 50, offset: 0 }, context),
    () => service.get(tenant, actor, '22', context),
    () => service.create(tenant, actor, input, context),
    () => service.update(tenant, actor, '22', { name: 'Edited', slug: 'edited', description: '', sort_order: 0, status: 'active', revision: term.revision }, context),
    () => service.delete(tenant, actor, '22', term.revision, context),
  ];
}

test('taxonomy service rejects foreign actor/request scope, cancellation and expiry before repository work', async () => {
  const { service, state } = termServiceFixture();
  for (const context of [{ ...termScope, networkId: '9' }, { ...termScope, siteId: '9' }, { ...termScope, userId: '13' }]) {
    for (const invoke of termServiceCalls(service, context)) await assert.rejects(invoke, AdminContentForbiddenError);
  }
  for (const invoke of termServiceCalls(service, termScope, { ...termActor, networkId: '9' })) await assert.rejects(invoke, AdminContentForbiddenError);
  const controller = new AbortController(); controller.abort();
  for (const invoke of termServiceCalls(service, { ...termScope, signal: controller.signal })) await assert.rejects(invoke, /abort/i);
  const expired = new Error('Expired actor lease.');
  for (const invoke of termServiceCalls(service, { ...termScope, assertActive: () => { throw expired; } })) await assert.rejects(invoke, (error: unknown) => error === expired);
  assert.equal(state.effects, 0);
  assert.equal(state.contexts.length, 0);
});

test('taxonomy service refreshes actor privilege and rechecks capability on the effect transaction client', async () => {
  const actors: { platformAdmin?: boolean; networkAdmin?: boolean }[] = [];
  const clients: (PoolClient | undefined)[] = [];
  const roles: RoleAuthorization = { allowed: async (actor, _scope, _capability, _action, _context, client) => {
    actors.push(actor); clients.push(client); return client === undefined;
  } };
  const { service, state, client } = termServiceFixture(roles);
  await assert.rejects(() => service.create(tenant, { ...termActor, platformAdmin: true, networkAdmin: true }, { taxonomy: 'category', locale: 'en', name: 'News', slug: 'news' }, termScope), AdminContentForbiddenError);
  assert.deepEqual(clients, [undefined, client]);
  assert.equal(actors[0].platformAdmin, true);
  assert.equal(actors[1].platformAdmin, false);
  assert.equal(actors[1].networkAdmin, false);
  assert.equal(state.effects, 0);
});

test('taxonomy service supplies requester identity, cancellation and owner defaults through every CRUD operation', async () => {
  const { service, state } = termServiceFixture();
  const controller = new AbortController();
  let activeChecks = 0;
  const assertActive = () => { activeChecks++; };
  const context = { ...termScope, signal: controller.signal, assertActive };
  for (const invoke of termServiceCalls(service, context)) await invoke();
  assert.equal(state.effects, 6); // Update reads and mutates within separately fenced transactions.
  for (const scope of state.contexts) {
    assert.equal(scope.userId, termActor.userId);
    assert.equal(scope.networkId, tenant.network_id);
    assert.equal(scope.siteId, tenant.site_id);
    assert.equal(scope.signal, controller.signal);
    assert.equal(scope.assertActive, assertActive);
  }
  assert.ok(activeChecks > 0);
  assert.equal(state.created?.description, '');
  assert.equal(state.created?.sort_order, 0);
  assert.equal(state.created?.parent_term_id, null);
});

test('content identifiers enforce PostgreSQL bigint bounds without parsing unbounded digits or wrong types', async () => {
  assert.equal(isPositiveContentId('9223372036854775807'), true);
  for (const id of ['9223372036854775808', '1'.repeat(20), '9'.repeat(100_000), '0', '01', '-1', 22, null, undefined, {}]) assert.equal(isPositiveContentId(id), false);
  const { service, state } = termServiceFixture();
  for (const id of ['9223372036854775808', '1'.repeat(20), '', 22, undefined] as string[]) {
    await assert.rejects(() => service.get(tenant, termActor, id), InvalidAdminContentInputError);
    await assert.rejects(() => service.delete(tenant, termActor, id, term.revision), InvalidAdminContentInputError);
    await assert.rejects(() => service.update(tenant, termActor, id, { name: 'Edited', slug: 'edited', description: '', sort_order: 0, status: 'active', revision: term.revision }), InvalidAdminContentInputError);
  }
  for (const parent_term_id of ['9223372036854775808', '1'.repeat(20), 22, {}]) {
    assert.throws(() => normalizeCreateTerm({ taxonomy: 'category', locale: 'en', name: 'News', slug: 'news', parent_term_id } as never), InvalidAdminContentInputError);
  }
  assert.equal(state.effects, 0);
  assert.equal(state.contexts.length, 0);
});

test('Terms domain accepts full Unicode authoring bounds and rejects overflow without repository effects', async () => {
  const input = { taxonomy: 'category' as const, locale: 'en', name: '😀'.repeat(adminTermFieldLimits.name),
    slug: 's'.repeat(adminTermFieldLimits.slug), description: '😀'.repeat(adminTermFieldLimits.description) };
  const { service, state } = termServiceFixture();
  await service.create(tenant, termActor, input);
  assert.equal(state.created?.name, input.name);
  assert.equal(state.created?.description, input.description);
  const acceptedEffects = state.effects;
  for (const field of ['name', 'slug', 'description'] as const) {
    await assert.rejects(() => service.create(tenant, termActor, { ...input,
      [field]: input[field] + (field === 'slug' ? 's' : '😀') }), InvalidAdminContentInputError);
  }
  assert.equal(state.effects, acceptedEffects);
});
