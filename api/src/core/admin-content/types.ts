import type {
  AdminPostListQuery,
  AdminTerm,
  AdminTermListQuery,
  CreateAdminTermInput,
  CreatePostInput,
  PageInfo,
  Post,
  PostEditorOptions,
  PostTermAssignment,
  PostTypeDefinition,
  PostTypeDefinitionPage,
  ReplacePostTermAssignmentInput,
  UpdateAdminTermInput,
  UpdatePostInput,
  ReplaceBlocks,
} from '@platform/api-client';
import type { PoolClient } from 'pg';
import type { TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { RoleActor, RoleAction, RoleScope } from '../roles/types.ts';
import type { PostEffectAuthorization } from './current-post-authorization.ts';

export type AdminPostPage = { items: Post[]; page: PageInfo };
export type AdminPostRevision = { id: string; post_id: string; author_user_id: string; author_display_name: string; snapshot: UpdatePostInput; created_at: string };
export type AdminPostRevisionPage = { items: AdminPostRevision[]; page: PageInfo };
export type AdminPostAutosave = { post_id: string; base_revision: string; snapshot: UpdatePostInput; updated_at: string };
export type PreparePostBlocks = (client: PoolClient) => Promise<ReplaceBlocks>;
export type AdminPostListInput = Required<Pick<AdminPostListQuery, 'post_type'>> &
  Omit<AdminPostListQuery, 'post_type'> & { limit: number; offset: number; hierarchical?: boolean };

export type EditorOptionsInput = {
  post_type: string;
  locale?: string;
  search?: string;
  exclude_post_id?: string;
  limit: number;
  hierarchical?: boolean;
};

export type AdminTermListInput = Required<Pick<AdminTermListQuery, 'taxonomy'>> &
  Omit<AdminTermListQuery, 'taxonomy'> & { limit: number; offset: number };
export type AdminTermPage = { items: AdminTerm[]; page: PageInfo };
export type PostMutationInput = CreatePostInput & { excerpt: string };
export type PostUpdateMutationInput = UpdatePostInput & { excerpt: string };
export type PostMutationTarget = Post & {
  origin_post_id: string;
  inherited: boolean;
};
export type TermMutationInput = Omit<CreateAdminTermInput, 'parent_term_id'>
  & Required<Pick<CreateAdminTermInput, 'description' | 'sort_order'>> & { parent_term_id: string | null };
export type TermUpdateMutationInput = Omit<UpdateAdminTermInput, 'parent_term_id'> & { parent_term_id: string | null };

export type RoleAuthorization = {
  audienceRoleKeys?(actor: RoleActor, scope: RoleScope, transactionContext?: TransactionContext, client?: PoolClient): Promise<readonly string[]>;
  allowed(
    actor: RoleActor,
    scope: RoleScope,
    capability: string,
    action: RoleAction,
    transactionContext?: TransactionContext,
    client?: PoolClient,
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
  revisions?(tenant: TenantContext, postId: string, limit: number, offset: number): Promise<AdminPostRevisionPage>;
  autosave?(tenant: TenantContext, userId: string, postId: string): Promise<AdminPostAutosave | null>;
  replaceAutosave?(tenant: TenantContext, userId: string, postId: string, baseRevision: string, snapshot: UpdatePostInput, authorizeEffect: PostEffectAuthorization, signal?: AbortSignal, prepareBlocks?: PreparePostBlocks): Promise<AdminPostAutosave>;
  deleteAutosave?(tenant: TenantContext, userId: string, postId: string, authorizeEffect: PostEffectAuthorization, signal?: AbortSignal): Promise<void>;
}

export interface AdminPostMutationRepository {
  create(tenant: TenantContext, userId: string, input: PostMutationInput, authorizeEffect: (client: PoolClient, replay?: Post) => Promise<void>, signal?: AbortSignal): Promise<{ post: Post; created: boolean }>;
  getForMutation(tenant: TenantContext, postId: string): Promise<PostMutationTarget | undefined>;
  update(tenant: TenantContext, userId: string, postId: string, input: PostUpdateMutationInput, authorizeEffect: PostEffectAuthorization, signal?: AbortSignal, prepareBlocks?: PreparePostBlocks): Promise<Post>;
  delete(tenant: TenantContext, userId: string, postId: string, expectedRevision: string, authorizeEffect: PostEffectAuthorization, signal?: AbortSignal): Promise<void>;
  owner(tenant: TenantContext, postId: string): Promise<{ authorUserId: string; postType: string } | undefined>;
  assignment(tenant: TenantContext, postId: string, taxonomy: string): Promise<PostTermAssignment>;
  replaceAssignment(
    tenant: TenantContext,
    userId: string,
    postId: string,
    input: ReplacePostTermAssignmentInput,
    authorizeEffect: PostEffectAuthorization,
    signal?: AbortSignal,
  ): Promise<PostTermAssignment>;
}

export type TermEffectAuthorization = (client: PoolClient) => Promise<void>;
export interface AdminTermMutationRepository {
  create(tenant: TenantContext, input: TermMutationInput, context: TransactionContext, authorize: TermEffectAuthorization): Promise<AdminTerm>;
  getForMutation(tenant: TenantContext, termId: string, context: TransactionContext, authorize: TermEffectAuthorization): Promise<AdminTerm | undefined>;
  update(tenant: TenantContext, termId: string, input: TermUpdateMutationInput, context: TransactionContext, authorize: TermEffectAuthorization): Promise<AdminTerm>;
  delete(tenant: TenantContext, termId: string, expectedRevision: string, context: TransactionContext, authorize: TermEffectAuthorization): Promise<void>;
}

export interface AdminTermRepository {
  list(tenant: TenantContext, input: AdminTermListInput, context: TransactionContext, authorize: TermEffectAuthorization): Promise<AdminTermPage>;
  get(tenant: TenantContext, termId: string, context: TransactionContext, authorize: TermEffectAuthorization): Promise<AdminTerm | undefined>;
}

export interface PostTypeCatalog {
  types(): readonly PostTypeDefinition[];
}

export interface SitePostTypeProvider {
  effectiveTypes(tenant: TenantContext, client?: PoolClient): Promise<readonly PostTypeDefinition[]>;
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
  revisions(tenant: TenantContext, actor: RoleActor, postId: string, limit: number, offset: number): Promise<AdminPostRevisionPage>;
  autosave(tenant: TenantContext, actor: RoleActor, postId: string): Promise<AdminPostAutosave | null>;
  replaceAutosave(tenant: TenantContext, actor: RoleActor, postId: string, input: { base_revision: string; snapshot: UpdatePostInput }, signal?: AbortSignal): Promise<AdminPostAutosave>;
  deleteAutosave(tenant: TenantContext, actor: RoleActor, postId: string, signal?: AbortSignal): Promise<void>;
  create(tenant: TenantContext, actor: RoleActor, input: CreatePostInput, signal?: AbortSignal): Promise<Post>;
  update(tenant: TenantContext, actor: RoleActor, postId: string, input: UpdatePostInput, signal?: AbortSignal): Promise<Post>;
  delete(tenant: TenantContext, actor: RoleActor, postId: string, expectedRevision: string, signal?: AbortSignal): Promise<void>;
  assignment(tenant: TenantContext, actor: RoleActor, postId: string, taxonomy: string): Promise<PostTermAssignment>;
  replaceAssignment(
    tenant: TenantContext,
    actor: RoleActor,
    postId: string,
    input: ReplacePostTermAssignmentInput,
    signal?: AbortSignal,
  ): Promise<PostTermAssignment>;
}

export interface AdminTermService {
  list(tenant: TenantContext, actor: RoleActor, input: AdminTermListInput, context?: TransactionContext): Promise<AdminTermPage>;
  get(tenant: TenantContext, actor: RoleActor, termId: string, context?: TransactionContext): Promise<AdminTerm>;
  create(tenant: TenantContext, actor: RoleActor, input: CreateAdminTermInput, context?: TransactionContext): Promise<AdminTerm>;
  update(tenant: TenantContext, actor: RoleActor, termId: string, input: UpdateAdminTermInput, context?: TransactionContext): Promise<AdminTerm>;
  delete(tenant: TenantContext, actor: RoleActor, termId: string, expectedRevision: string, context?: TransactionContext): Promise<void>;
}

export type AdminTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;
