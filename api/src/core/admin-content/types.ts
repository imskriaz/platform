import type {
  AdminPostListQuery,
  AdminTerm,
  AdminTermListQuery,
  PageInfo,
  Post,
  PostEditorOptions,
  PostTypeDefinition,
  PostTypeDefinitionPage,
} from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import type { TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { RoleActor, RoleAction, RoleScope } from '../roles/types.ts';

export type AdminPostPage = { items: Post[]; page: PageInfo };
export type AdminPostListInput = Required<Pick<AdminPostListQuery, 'post_type'>> &
  Omit<AdminPostListQuery, 'post_type'> & { limit: number; offset: number };

export type EditorOptionsInput = {
  post_type: string;
  locale?: string;
  search?: string;
  exclude_post_id?: string;
  limit: number;
};

export type AdminTermListInput = Required<Pick<AdminTermListQuery, 'taxonomy'>> &
  Omit<AdminTermListQuery, 'taxonomy'> & { limit: number; offset: number };
export type AdminTermPage = { items: AdminTerm[]; page: PageInfo };

export type RoleAuthorization = {
  allowed(
    actor: RoleActor,
    scope: RoleScope,
    capability: string,
    action: RoleAction,
    transactionContext?: TransactionContext,
  ): Promise<boolean>;
};

export type AdminPostAccess = {
  userId: string;
  readOwn: boolean;
  readOthers: boolean;
  readPrivate: boolean;
};

export interface AdminPostRepository {
  list(
    tenant: TenantContext,
    input: AdminPostListInput,
    access: AdminPostAccess,
  ): Promise<AdminPostPage>;
  get(tenant: TenantContext, postId: string, access: AdminPostAccess): Promise<Post | undefined>;
  type(tenant: TenantContext, postId: string): Promise<string | undefined>;
  editorOptions(
    tenant: TenantContext,
    input: EditorOptionsInput,
    access: AdminPostAccess,
  ): Promise<PostEditorOptions>;
  permalinkSettings(tenant: TenantContext): Promise<{ structure: string; primaryLocale: string }>;
}

export interface AdminTermRepository {
  list(tenant: TenantContext, input: AdminTermListInput): Promise<AdminTermPage>;
  get(tenant: TenantContext, termId: string): Promise<AdminTerm | undefined>;
}

export interface PostTypeCatalog {
  types(): readonly PostTypeDefinition[];
}

export interface ActiveLanguageProvider {
  list(tenant: TenantContext): Promise<readonly PostEditorOptions['languages'][number][]>;
}

export interface AdminPostService {
  list(tenant: TenantContext, actor: RoleActor, input: AdminPostListInput): Promise<AdminPostPage>;
  get(tenant: TenantContext, actor: RoleActor, postId: string): Promise<Post>;
  editorOptions(
    tenant: TenantContext,
    actor: RoleActor,
    input: EditorOptionsInput,
  ): Promise<PostEditorOptions>;
  listTypes(tenant: TenantContext, actor: RoleActor): Promise<PostTypeDefinitionPage>;
}

export interface AdminTermService {
  list(tenant: TenantContext, actor: RoleActor, input: AdminTermListInput): Promise<AdminTermPage>;
  get(tenant: TenantContext, actor: RoleActor, termId: string): Promise<AdminTerm>;
}

export type AdminTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;
