import type {
  PostTypeDefinition,
  PublishedPostPage,
} from '@platform/api-client';
import type { ActiveLanguagesService } from '../languages/service.ts';
import type { NormalizedPageInput } from '../pagination.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

export type PublicPostListInput = NormalizedPageInput & {
  post_id?: string;
  locale?: string;
  search?: string;
  category?: string;
  tag?: string;
  author?: string;
};

export type PublishedPost = PublishedPostPage['items'][number];
export type PublishedPostReference = Pick<PublishedPost, 'id' | 'title' | 'slug' | 'post_type'>;
export type PublicPostReferenceInput = Pick<PublicPostListInput, 'limit' | 'post_id' | 'locale' | 'search'>;

export type PublishedPostRecord = {
  id: string;
  authorUserId: string;
  authorSlug: string;
  postType: string;
  templateKey: PublishedPost['template_key'];
  sourceSiteId: string;
  locale: string;
  primaryLocale: string;
  title: string;
  slug: string;
  excerpt: string;
  bodyMarkdown: string;
  categoryTermIds: string[];
  tagTermIds: string[];
  primaryCategorySlug: string;
  publishedAt: Date;
  createdAt: Date;
  updatedAt: Date;
};

export type PublishedPostRecords = {
  items: PublishedPostRecord[];
  limit: number;
  offset: number;
  total: number;
  permalinkStructure: string;
  archiveContext?: NonNullable<PublishedPostPage['archive_context']>;
};

export interface PostTypeCatalog {
  types(): readonly PostTypeDefinition[];
}

export type ActiveLanguageProvider = Pick<ActiveLanguagesService, 'list'>;

export interface PublishedPostRepositoryContract {
  listPublishedReferences(
    tenant: TenantContext,
    input: PublicPostReferenceInput,
    publicPostTypes: readonly string[],
  ): Promise<PublishedPostReference[]>;
  listPublished(
    tenant: TenantContext,
    input: PublicPostListInput,
    publicPostTypes: readonly string[],
  ): Promise<PublishedPostRecords>;
}
