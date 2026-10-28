import type { PostTypeDefinition, PublishedPostPage } from '@platform/api-client';
import { fieldSourceLimits } from '@platform/field';
import type { TenantContext } from '../tenancy/resolver.ts';
import { createCoreHooks, type CoreHooks } from '../extensions/core-hooks.ts';
import { InvalidPublishedPostError, publishedPostPermalink } from './permalink.ts';
import type {
  ActiveLanguageProvider,
  PostTypeCatalog,
  PublicPostListInput,
  PublicPostReferenceInput,
  PublishedPostReference,
  PublishedPost,
  PublishedPostRecord,
  PublishedPostRepositoryContract,
} from './types.ts';

const MAX_COMPILED_POST_TYPES = 1_000;

export class InvalidPostTypeCatalogError extends Error {}

export interface PublicPostServiceContract {
  listPublished(tenant: TenantContext, input: PublicPostListInput): Promise<PublishedPostPage>;
}
export interface PublicPostReferenceServiceContract {
  listPublishedReferences(tenant: TenantContext, input: PublicPostReferenceInput): Promise<PublishedPostReference[]>;
}

export class PublicPostService implements PublicPostServiceContract, PublicPostReferenceServiceContract {
  private readonly repository: PublishedPostRepositoryContract;
  private readonly postTypes: PostTypeCatalog;
  private readonly languages: ActiveLanguageProvider;
  private readonly hooks: CoreHooks;
  private readonly sitePostTypes?: { effectiveTypes(tenant: TenantContext): Promise<readonly PostTypeDefinition[]> };

  constructor(
    repository: PublishedPostRepositoryContract,
    postTypes: PostTypeCatalog,
    languages: ActiveLanguageProvider,
    hooks: CoreHooks = createCoreHooks(),
    sitePostTypes?: { effectiveTypes(tenant: TenantContext): Promise<readonly PostTypeDefinition[]> },
  ) {
    this.repository = repository;
    this.postTypes = postTypes;
    this.languages = languages;
    this.hooks = hooks;
    this.sitePostTypes = sitePostTypes;
  }

  async listPublished(
    tenant: TenantContext,
    input: PublicPostListInput,
  ): Promise<PublishedPostPage> {
    const definitions = publicDefinitions(this.sitePostTypes
      ? await this.sitePostTypes.effectiveTypes(tenant)
      : this.postTypes.types());
    const records = await this.repository.listPublished(
      tenant,
      input,
      [...definitions.keys()],
    );
    const activeLanguages = await this.languages.list(tenant);
    const page: PublishedPostPage = {
      items: records.items.map((record) => publishedPost(
        record,
        requiredDefinition(definitions, record),
        records.permalinkStructure,
        activeLanguages,
      )),
      page: {
        limit: records.limit,
        offset: records.offset,
        total: records.total,
      },
      ...(records.archiveContext ? { archive_context: records.archiveContext } : {}),
    };
    return this.hooks.applyFilters('core.posts.public.list', page, tenant, input);
  }

  async listPublishedReferences(tenant: TenantContext, input: PublicPostReferenceInput): Promise<PublishedPostReference[]> {
    if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > fieldSourceLimits.results
      || (input.post_id !== undefined && (!/^[1-9][0-9]{0,18}$/u.test(input.post_id) || BigInt(input.post_id) > 9223372036854775807n))
      || (input.search !== undefined && (typeof input.search !== 'string' || input.search.length > fieldSourceLimits.search || /[\u0000-\u001f\u007f]/u.test(input.search)))
      || (input.locale !== undefined && !/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(input.locale))) throw new InvalidPublishedPostError('Invalid public reference request.');
    const definitions = publicDefinitions(this.sitePostTypes ? await this.sitePostTypes.effectiveTypes(tenant) : this.postTypes.types());
    const records = await this.repository.listPublishedReferences(tenant, input, [...definitions.keys()]);
    if (records.length > input.limit || records.some((record) => !definitions.has(record.post_type))) throw new InvalidPostTypeCatalogError('A public reference has no public post type.');
    return records;
  }
}

function publicDefinitions(
  definitions: readonly PostTypeDefinition[],
): ReadonlyMap<string, PostTypeDefinition> {
  if (definitions.length > MAX_COMPILED_POST_TYPES) {
    throw new InvalidPostTypeCatalogError('The compiled post type catalog exceeds its bound.');
  }
  const result = new Map<string, PostTypeDefinition>();
  for (const definition of definitions) {
    if (result.has(definition.key)) {
      throw new InvalidPostTypeCatalogError(`Post type ${definition.key} is registered more than once.`);
    }
    if (definition.public) result.set(definition.key, definition);
  }
  return result;
}

function requiredDefinition(
  definitions: ReadonlyMap<string, PostTypeDefinition>,
  record: PublishedPostRecord,
): PostTypeDefinition {
  const definition = definitions.get(record.postType);
  if (!definition) {
    throw new InvalidPostTypeCatalogError(
      `Published post ${record.id} has no public compiled post type.`,
    );
  }
  return definition;
}

function publishedPost(
  record: PublishedPostRecord,
  definition: PostTypeDefinition,
  permalinkStructure: string,
  activeLanguages: Parameters<typeof publishedPostPermalink>[3],
): PublishedPost {
  const publishedAt = isoTimestamp(record.publishedAt, record.id, 'published_at');
  const item: PublishedPost = {
    id: record.id,
    post_type: record.postType,
    template_key: record.templateKey,
    comments_enabled: definition.editor_features.includes('comments'),
    source_site_id: record.sourceSiteId,
    locale: record.locale,
    permalink_path: publishedPostPermalink(
      record,
      definition,
      permalinkStructure,
      activeLanguages,
    ),
    title: record.title,
    slug: record.slug,
    body_markdown: record.bodyMarkdown,
    category_term_ids: record.categoryTermIds,
    tag_term_ids: record.tagTermIds,
    status: 'published',
    visibility: 'public',
    published_at: publishedAt,
    created_at: isoTimestamp(record.createdAt, record.id, 'created_at'),
    updated_at: isoTimestamp(record.updatedAt, record.id, 'updated_at'),
  };
  if (record.excerpt) item.excerpt = record.excerpt;
  return item;
}

function isoTimestamp(value: Date, postId: string, field: string): string {
  if (!(value instanceof Date) || Number.isNaN(value.valueOf())) {
    throw new InvalidPublishedPostError(`Published post ${postId} has an invalid ${field}.`);
  }
  return value.toISOString();
}
