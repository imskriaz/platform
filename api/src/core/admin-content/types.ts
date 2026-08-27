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
} from '@platform/api-client';
import type { PoolClient } from 'pg';
import type { TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { RoleActor, RoleAction, RoleScope } from '../roles/types.ts';

export type AdminPostPage = { items: Post[]; page: PageInfo };
export type AdminPostRevision = { id: string; post_id: string; author_user_id: string; author_display_name: string; snapshot: UpdatePostInput; created_at: string };
export type AdminPostRevisionPage = { items: AdminPostRevision[]; page: PageInfo };
export type AdminPostAutosave = { post_id: string; base_revision: string; snapshot: UpdatePostInput; updated_at: string };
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
export type TermMutationInput = Omit<CreateAdminTermInput, 'parent_term_id'> & { parent_term_id: string | null };
export type TermUpdateMutationInput = Omit<UpdateAdminTermInput, 'parent_term_id'> & { parent_term_id: string | null };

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
  revisions?(tenant: TenantContext, postId: string, limit: number, offset: number): Promise<AdminPostRevisionPage>;
  autosave?(tenant: TenantContext, userId: string, postId: string): Promise<AdminPostAutosave | null>;
  replaceAutosave?(tenant: TenantContext, userId: string, postId: string, baseRevision: string, snapshot: UpdatePostInput): Promise<AdminPostAutosave>;
  deleteAutosave?(tenant: TenantContext, userId: string, postId: string): Promise<void>;
}

export interface AdminPostMutationRepository {
  create(tenant: TenantContext, userId: string, input: PostMutationInput): Promise<Post>;
  getForMutation(tenant: TenantContext, postId: string): Promise<PostMutationTarget | undefined>;
  update(tenant: TenantContext, userId: string, postId: string, input: PostUpdateMutationInput): Promise<Post>;
  delete(tenant: TenantContext, postId: string, expectedRevision: string): Promise<void>;
  owner(tenant: TenantContext, postId: string): Promise<{ authorUserId: string; postType: string } | undefined>;
  assignment(tenant: TenantContext, postId: string, taxonomy: string): Promise<PostTermAssignment>;
  replaceAssignment(
    tenant: TenantContext,
    postId: string,
    input: ReplacePostTermAssignmentInput,
  ): Promise<PostTermAssignment>;
}

export interface AdminTermMutationRepository {
  create(tenant: TenantContext, input: TermMutationInput): Promise<AdminTerm>;
  getForMutation(tenant: TenantContext, termId: string): Promise<AdminTerm | undefined>;
  update(tenant: TenantContext, termId: string, input: TermUpdateMutationInput): Promise<AdminTerm>;
  delete(tenant: TenantContext, termId: string, expectedRevision: string): Promise<void>;
}

export interface AdminTermRepository {
  list(tenant: TenantContext, input: AdminTermListInput): Promise<AdminTermPage>;
  get(tenant: TenantContext, termId: string): Promise<AdminTerm | undefined>;
}

export interface PostTypeCatalog {
  types(): readonly PostTypeDefinition[];
}

export interface SitePostTypeProvider {
  effectiveTypes(tenant: TenantContext): Promise<readonly PostTypeDefinition[]>;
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
  replaceAutosave(tenant: TenantContext, actor: RoleActor, postId: string, input: { base_revision: string; snapshot: UpdatePostInput }): Promise<AdminPostAutosave>;
  deleteAutosave(tenant: TenantContext, actor: RoleActor, postId: string): Promise<void>;
  create(tenant: TenantContext, actor: RoleActor, input: CreatePostInput): Promise<Post>;
  update(tenant: TenantContext, actor: RoleActor, postId: string, input: UpdatePostInput): Promise<Post>;
  delete(tenant: TenantContext, actor: RoleActor, postId: string, expectedRevision: string): Promise<void>;
  assignment(tenant: TenantContext, actor: RoleActor, postId: string, taxonomy: string): Promise<PostTermAssignment>;
  replaceAssignment(
    tenant: TenantContext,
    actor: RoleActor,
    postId: string,
    input: ReplacePostTermAssignmentInput,
  ): Promise<PostTermAssignment>;
}

export interface AdminTermService {
  list(tenant: TenantContext, actor: RoleActor, input: AdminTermListInput): Promise<AdminTermPage>;
  get(tenant: TenantContext, actor: RoleActor, termId: string): Promise<AdminTerm>;
  create(tenant: TenantContext, actor: RoleActor, input: CreateAdminTermInput): Promise<AdminTerm>;
  update(tenant: TenantContext, actor: RoleActor, termId: string, input: UpdateAdminTermInput): Promise<AdminTerm>;
  delete(tenant: TenantContext, actor: RoleActor, termId: string, expectedRevision: string): Promise<void>;
}

export type AdminTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;
