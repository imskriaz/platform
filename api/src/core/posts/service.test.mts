import assert from 'node:assert/strict';
import test from 'node:test';
import type { ActiveLanguage, PostTypeDefinition } from '@platform/api-client';
import { InvalidPostTypeCatalogError, PublicPostService } from './service.ts';
import type {
  ActiveLanguageProvider,
  PostTypeCatalog,
  PublishedPostRecord,
  PublishedPostRepositoryContract,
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
