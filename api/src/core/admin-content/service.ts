import type { PostEditorOptions, PostTypeDefinitionPage } from '@alumnicommons/api-client';
import type { TenantContext } from '../tenancy/resolver.ts';
import type {
  ActiveLanguageProvider,
  AdminPostAccess,
  AdminPostListInput,
  AdminPostPage,
  AdminPostRepository,
  AdminPostService,
  AdminTermListInput,
  AdminTermPage,
  AdminTermRepository,
  EditorOptionsInput,
  PostTypeCatalog,
  RoleAuthorization,
} from './types.ts';
import type { RoleActor, RoleScope } from '../roles/types.ts';
import { publishedPostPermalink } from '../posts/permalink.ts';
import type { PublishedPostRecord } from '../posts/types.ts';

export class InvalidAdminContentInputError extends Error {}
export class AdminContentForbiddenError extends Error {}
export class InvalidPostTypeCatalogError extends Error {}

const SITE_SCOPE = (tenant: TenantContext): RoleScope => ({
  scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id,
});

export class DefaultAdminPostService implements AdminPostService {
  private readonly repository: AdminPostRepository;
  private readonly roles: RoleAuthorization;
  private readonly postTypes: PostTypeCatalog;
  private readonly languages: ActiveLanguageProvider;
  constructor(
    repository: AdminPostRepository,
    roles: RoleAuthorization,
    postTypes: PostTypeCatalog,
    languages: ActiveLanguageProvider,
  ) { this.repository = repository; this.roles = roles; this.postTypes = postTypes; this.languages = languages; }

  async list(tenant: TenantContext, actor: RoleActor, input: AdminPostListInput): Promise<AdminPostPage> {
    const definition = this.definition(input.post_type);
    const access = await this.access(tenant, actor, definition.capability_key, false);
    if (!access.readOwn && !access.readOthers) throw new AdminContentForbiddenError();
    const page = await this.repository.list(tenant, input, access);
    const [settings, languages] = await Promise.all([
      this.repository.permalinkSettings(tenant),
      this.languages.list(tenant),
    ]);
    return {
      ...page,
      items: page.items.map((post) => ({
        ...post,
        permalink_path: publishedPostPermalink(
          toPermalinkRecord(post, settings.primaryLocale),
          definition,
          settings.structure,
          languages,
        ),
      })),
    };
  }

  async get(tenant: TenantContext, actor: RoleActor, postId: string): Promise<AdminPostPage['items'][number]> {
    if (!/^[1-9][0-9]*$/u.test(postId)) throw new InvalidAdminContentInputError();
    const type = await this.repository.type(tenant, postId);
    if (!type) throw new InvalidAdminContentInputError();
    const definition = this.definition(type);
    const access = await this.access(tenant, actor, definition.capability_key, false);
    if (!access.readOwn && !access.readOthers) throw new AdminContentForbiddenError();
    const value = await this.repository.get(tenant, postId, access);
    if (!value) throw new AdminContentForbiddenError();
    const settings = await this.repository.permalinkSettings(tenant);
    return { ...value, permalink_path: publishedPostPermalink(toPermalinkRecord(value, settings.primaryLocale), definition, settings.structure, await this.languages.list(tenant)) };
  }

  async editorOptions(
    tenant: TenantContext,
    actor: RoleActor,
    input: EditorOptionsInput,
  ): Promise<PostEditorOptions> {
    validateEditorInput(input);
    const definition = this.definition(input.post_type);
    const access = await this.access(tenant, actor, definition.capability_key, true);
    if (!access.readOwn && !access.readOthers && !access.readPrivate && !access.canCreate) {
      throw new AdminContentForbiddenError();
    }
    const value = await this.repository.editorOptions(tenant, input, access);
    const languages = await this.languages.list(tenant);
    return { ...value, languages: [...languages] };
  }

  async listTypes(tenant: TenantContext, actor: RoleActor): Promise<PostTypeDefinitionPage> {
    const definitions = validatedTypes(this.postTypes.types());
    const items = [];
    const accessByCapability = new Map<string, Promise<AdminPostAccess & { canCreate: boolean }>>();
    for (const definition of definitions) {
      let accessPromise = accessByCapability.get(definition.capability_key);
      if (!accessPromise) {
        accessPromise = this.access(tenant, actor, definition.capability_key, true);
        accessByCapability.set(definition.capability_key, accessPromise);
      }
      const access = await accessPromise;
      if (access.readOwn || access.readOthers || access.canCreate) items.push(definition);
    }
    return { items };
  }

  private definition(key: string) {
    if (!postTypeKey(key)) throw new InvalidAdminContentInputError();
    const definition = validatedTypes(this.postTypes.types()).find((value) => value.key === key);
    if (!definition) throw new InvalidAdminContentInputError();
    return definition;
  }

  private async access(
    tenant: TenantContext,
    actor: RoleActor,
    capability: string,
    includeCreate: boolean,
  ): Promise<AdminPostAccess & { canCreate: boolean }> {
    const scope = SITE_SCOPE(tenant);
    const [readOwn, readOthers, readPrivate, canCreate] = await Promise.all([
      this.roles.allowed(actor, scope, capability, 'read_own'),
      this.roles.allowed(actor, scope, capability, 'read_others'),
      this.roles.allowed(actor, scope, capability, 'read_private'),
      includeCreate ? this.roles.allowed(actor, scope, capability, 'create') : Promise.resolve(false),
    ]);
    return { userId: actor.userId, readOwn, readOthers, readPrivate, canCreate };
  }
}

export class DefaultAdminTermService {
  private readonly repository: AdminTermRepository;
  private readonly roles: RoleAuthorization;
  constructor(repository: AdminTermRepository, roles: RoleAuthorization) { this.repository = repository; this.roles = roles; }

  async list(tenant: TenantContext, actor: RoleActor, input: AdminTermListInput): Promise<AdminTermPage> {
    if (!['category', 'tag'].includes(input.taxonomy)) throw new InvalidAdminContentInputError();
    const allowed = await this.roles.allowed(
      actor,
      SITE_SCOPE(tenant),
      'core.taxonomy',
      'view',
    );
    if (!allowed) throw new AdminContentForbiddenError();
    return this.repository.list(tenant, input);
  }

  async get(tenant: TenantContext, actor: RoleActor, termId: string): Promise<AdminTermPage['items'][number]> {
    if (!/^[1-9][0-9]*$/u.test(termId)) throw new InvalidAdminContentInputError();
    const allowed = await this.roles.allowed(actor, SITE_SCOPE(tenant), 'core.taxonomy', 'view');
    if (!allowed) throw new AdminContentForbiddenError();
    const value = await this.repository.get(tenant, termId);
    if (!value) throw new InvalidAdminContentInputError();
    return value;
  }
}

function postTypeKey(value: string): boolean {
  return /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/u.test(value) && value.length <= 60;
}

function validatedTypes(types: readonly ReturnType<PostTypeCatalog['types']>[number][]) {
  if (types.length > 1000) throw new InvalidPostTypeCatalogError();
  const seen = new Set<string>();
  for (const type of types) {
    if (seen.has(type.key) || !postTypeKey(type.key) || !type.capability_key) {
      throw new InvalidPostTypeCatalogError();
    }
    seen.add(type.key);
  }
  return types;
}

function validateEditorInput(input: EditorOptionsInput): void {
  if (!postTypeKey(input.post_type)) throw new InvalidAdminContentInputError();
  if (input.locale !== undefined && !/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(input.locale)) {
    throw new InvalidAdminContentInputError();
  }
  if (input.search !== undefined && [...input.search].length > 100) throw new InvalidAdminContentInputError();
  if (input.exclude_post_id !== undefined && !/^[1-9][0-9]*$/u.test(input.exclude_post_id)) {
    throw new InvalidAdminContentInputError();
  }
  if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 50) {
    throw new InvalidAdminContentInputError();
  }
}

function toPermalinkRecord(post: AdminPostPage['items'][number], primaryLocale: string): PublishedPostRecord {
  const createdAt = new Date(post.created_at);
  const publishedAt = post.published_at ? new Date(post.published_at) : createdAt;
  if (Number.isNaN(createdAt.valueOf()) || Number.isNaN(publishedAt.valueOf())) {
    throw new InvalidAdminContentInputError();
  }
  return {
    id: post.id,
    authorUserId: post.author_user_id,
    authorSlug: '',
    postType: post.post_type,
    sourceSiteId: post.site_id,
    locale: post.locale,
    primaryLocale,
    title: post.title,
    slug: post.slug,
    excerpt: post.excerpt ?? '',
    bodyMarkdown: post.body_markdown,
    categoryTermIds: post.category_term_ids,
    tagTermIds: post.tag_term_ids,
    primaryCategorySlug: '',
    publishedAt,
    createdAt,
    updatedAt: new Date(post.updated_at),
  };
}
