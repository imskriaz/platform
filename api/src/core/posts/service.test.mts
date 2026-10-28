import assert from 'node:assert/strict';
import test from 'node:test';
import type { ActiveLanguage, PostTypeDefinition } from '@platform/api-client';
import { InvalidPostTypeCatalogError, PublicPostService } from './service.ts';
import type {
  ActiveLanguageProvider,
  PostTypeCatalog,
  PublishedPostRecord,
  PublishedPostRepositoryContract,
  PublicPostReferenceInput,
} from './types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

const tenant: TenantContext = {
  network_id: '1',
  network_name: 'Network',
  site_id: '11',
  site_name: 'Site',
  site_icon_url: null,
  url: 'http://www.example.localhost:3000',
  scope: 'site',
  status: 'public',
  origin: 'http://www.example.localhost:3000',
  path_prefix: '/',
};

test('maps public records to the authoritative OpenAPI response', async () => {
  const repository = new FakeRepository([postRecord()]);
  const service = new PublicPostService(
    repository,
    catalog([postType(), postType({ key: 'private.note', public: false })]),
    languages([]),
  );

  const result = await service.listPublished(tenant, { limit: 20, offset: 5 });

  assert.deepEqual(repository.publicPostTypes, ['post']);
  assert.deepEqual(result, {
    items: [{
      id: '42',
      post_type: 'post',
      template_key: 'default',
      comments_enabled: false,
      source_site_id: '12',
      locale: 'en',
      permalink_path: '/2026/sample-post/',
      title: 'Sample post',
      slug: 'sample-post',
      body_markdown: 'Body',
      category_term_ids: ['3'],
      tag_term_ids: ['8'],
      status: 'published',
      visibility: 'public',
      published_at: '2026-08-14T10:30:05.000Z',
      created_at: '2026-08-13T00:00:00.000Z',
      updated_at: '2026-08-14T11:00:00.000Z',
    }],
    page: { limit: 20, offset: 5, total: 1 },
  });
});

test('includes a non-empty optional excerpt', async () => {
  const service = new PublicPostService(
    new FakeRepository([postRecord({ excerpt: 'Summary' })]),
    catalog([postType()]),
    languages([]),
  );
  const result = await service.listPublished(tenant, { limit: 50, offset: 0 });
  assert.equal(result.items[0]?.excerpt, 'Summary');
});

test('discussion capability follows the effective Site definition for every public post type', async () => {
  const language: ActiveLanguage = { language_key: 'language-bengali', name: 'Bengali', locale: 'bn', flag_emoji: '🇧🇩', path_segment: 'bn' };
  for (const key of ['post', 'page', 'sample.note']) {
    for (const enabled of [false, true]) {
      const repository = new FakeRepository([postRecord({ postType: key, sourceSiteId: '12', locale: 'bn' })]);
      const compiled = postType({ key, editor_features: enabled ? [] : ['comments'] });
      const effective = postType({ key, editor_features: enabled ? ['title', 'comments'] : ['title'] });
      const service = new PublicPostService(repository, catalog([compiled]), languages([language]), undefined, {
        effectiveTypes: async (site) => { assert.equal(site, tenant); return [effective]; },
      });
      const page = await service.listPublished(tenant, { limit: 1, offset: 0, post_id: '42', locale: 'bn' });
      assert.equal(page.items[0]?.comments_enabled, enabled);
      assert.equal(page.items[0]?.source_site_id, '12');
      assert.deepEqual(repository.publicPostTypes, [key]);
    }
  }
});

test('disabled or failed effective post-type reads cannot publish a compiled discussion capability', async () => {
  const repository = new FakeRepository([]);
  const service = new PublicPostService(repository,
    catalog([postType({ editor_features: ['comments'] })]), languages([]), undefined,
    { effectiveTypes: async () => [] });
  assert.deepEqual((await service.listPublished(tenant, { limit: 1, offset: 0 })).items, []);
  assert.deepEqual(repository.publicPostTypes, []);

  const failure = new Error('Post-type dependency failed');
  const failed = new PublicPostService(new FakeRepository([postRecord()]),
    catalog([postType({ editor_features: ['comments'] })]), languages([]), undefined,
    { effectiveTypes: async () => { throw failure; } });
  await assert.rejects(failed.listPublished(tenant, { limit: 1, offset: 0 }), (error) => error === failure);
});

test('public projection preserves default and selected templates on inherited localized Pages', async () => {
  const language: ActiveLanguage = { language_key: 'language-bengali', name: 'Bengali', locale: 'bn', flag_emoji: '🇧🇩', path_segment: 'bn' };
  for (const templateKey of ['default', 'page', 'page-feature']) {
    const service = new PublicPostService(
      new FakeRepository([postRecord({ postType: 'page', templateKey, sourceSiteId: '12', locale: 'bn' })]),
      catalog([postType({ key: 'page', hierarchical: true })]),
      languages([language]),
    );
    const result = await service.listPublished(tenant, { limit: 1, offset: 0, post_id: '42', locale: 'bn' });
    assert.equal(result.items[0]?.template_key, templateKey);
    assert.equal(result.items[0]?.source_site_id, '12');
    assert.equal(result.items[0]?.locale, 'bn');
    assert.equal(result.items[0]?.permalink_path, '/bn/2026/sample-post/');
  }
});

test('preserves authoritative archive context without moving routing into Themes', async () => {
  const repository = new FakeRepository([], { template: 'category', label: 'Platform news' });
  const service = new PublicPostService(repository, catalog([postType()]), languages([]));
  const result = await service.listPublished(tenant, { limit: 20, offset: 0, category: 'platform-news' });

  assert.deepEqual(result.archive_context, { template: 'category', label: 'Platform news' });
});

test('rejects duplicate post type authorities and non-public repository output', async () => {
  const duplicateService = new PublicPostService(
    new FakeRepository([]),
    catalog([postType(), postType()]),
    languages([]),
  );
  await assert.rejects(
    duplicateService.listPublished(tenant, { limit: 50, offset: 0 }),
    InvalidPostTypeCatalogError,
  );

  const privateService = new PublicPostService(
    new FakeRepository([postRecord({ postType: 'private.note' })]),
    catalog([postType({ key: 'private.note', public: false })]),
    languages([]),
  );
  await assert.rejects(
    privateService.listPublished(tenant, { limit: 50, offset: 0 }),
    InvalidPostTypeCatalogError,
  );
});

test('bounded public references use the effective catalog without loading bodies, languages or full-page hooks', async () => {
  const repository = new FakeRepository([postRecord({ postType: 'page' })]);
  repository.listPublished = async () => assert.fail('Reference lookup loaded full public Posts.');
  const service = new PublicPostService(repository, catalog([postType({ public: false })]), {
    list: async () => assert.fail('Reference lookup loaded permalink languages.'),
  }, undefined, { effectiveTypes: async () => [postType({ key: 'page' })] });
  assert.deepEqual(await service.listPublishedReferences(tenant, { limit: 200, post_id: '42', search: 'body term' }),
    [{ id: '42', title: 'Sample post', slug: 'sample-post', post_type: 'page' }]);
  assert.deepEqual(repository.publicPostTypes, ['page']);
  for (const input of [{ limit: 201 }, { limit: 0 }, { limit: 1, search: 'x'.repeat(161) }, { limit: 1, post_id: '9223372036854775808' }, { limit: 1, locale: 'invalid' }]) {
    await assert.rejects(service.listPublishedReferences(tenant, input));
  }
  const privateService = new PublicPostService(repository, catalog([postType({ key: 'page', public: false })]), languages([]));
  await assert.rejects(privateService.listPublishedReferences(tenant, { limit: 1 }), InvalidPostTypeCatalogError);
});

class FakeRepository implements PublishedPostRepositoryContract {
  public publicPostTypes: readonly string[] = [];
  private readonly items: PublishedPostRecord[];
  private readonly archiveContext?: { template: 'category' | 'tag' | 'author' | 'search'; label: string };

  constructor(items: PublishedPostRecord[], archiveContext?: { template: 'category' | 'tag' | 'author' | 'search'; label: string }) {
    this.items = items;
    this.archiveContext = archiveContext;
  }

  async listPublished(
    _tenant: TenantContext,
    input: { limit: number; offset: number },
    publicPostTypes: readonly string[],
  ) {
    this.publicPostTypes = publicPostTypes;
    return {
      items: this.items,
      limit: input.limit,
      offset: input.offset,
      total: this.items.length,
      permalinkStructure: '/%year%/%postname%/',
      ...(this.archiveContext ? { archiveContext: this.archiveContext } : {}),
    };
  }

  async listPublishedReferences(_tenant: TenantContext, _input: PublicPostReferenceInput, publicPostTypes: readonly string[]) {
    this.publicPostTypes = publicPostTypes;
    return this.items.map((record) => ({ id: record.id, title: record.title, slug: record.slug, post_type: record.postType }));
  }
}

function catalog(definitions: readonly PostTypeDefinition[]): PostTypeCatalog {
  return { types: () => definitions };
}

function languages(items: readonly ActiveLanguage[]): ActiveLanguageProvider {
  return { list: async () => [...items] };
}

function postRecord(overrides: Partial<PublishedPostRecord> = {}): PublishedPostRecord {
  return {
    id: '42',
    authorUserId: '7',
    authorSlug: 'site-editor',
    postType: 'post',
    templateKey: 'default',
    sourceSiteId: '12',
    locale: 'en',
    primaryLocale: 'en',
    title: 'Sample post',
    slug: 'sample-post',
    excerpt: '',
    bodyMarkdown: 'Body',
    categoryTermIds: ['3'],
    tagTermIds: ['8'],
    primaryCategorySlug: 'news',
    publishedAt: new Date('2026-08-14T10:30:05.000Z'),
    createdAt: new Date('2026-08-13T00:00:00.000Z'),
    updatedAt: new Date('2026-08-14T11:00:00.000Z'),
    ...overrides,
  };
}

function postType(overrides: Partial<PostTypeDefinition> = {}): PostTypeDefinition {
  return {
    key: 'post',
    owner: 'core',
    labels: {
      name: 'Posts', singular_name: 'Post', add_new_item: 'Add post', edit_item: 'Edit post',
      view_item: 'View post', search_items: 'Search posts', not_found: 'No posts found',
    },
    capability_key: 'core.posts',
    public: true,
    hierarchical: false,
    rewrite_base: '',
    editor_features: [],
    taxonomies: [],
    menu_order: 100,
    ...overrides,
  };
}
