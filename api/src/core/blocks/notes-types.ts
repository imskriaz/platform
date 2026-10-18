import type { BlockAuthoringNote, BlockAuthoringNotePage, CreateBlockNoteInput, UpdateBlockNoteInput } from '@platform/api-client';
export type { BlockAuthoringNote, BlockAuthoringNotePage, CreateBlockNoteInput, UpdateBlockNoteInput } from '@platform/api-client';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';

export interface BlockNoteRepository {
  list(client: PoolClient, tenant: TenantContext, postId: string, clientId: string | undefined, limit: number, offset: number): Promise<BlockAuthoringNotePage>;
  get(client: PoolClient, tenant: TenantContext, postId: string, id: string, lock?: boolean): Promise<BlockAuthoringNote | undefined>;
  create(client: PoolClient, tenant: TenantContext, postId: string, userId: string, input: CreateBlockNoteInput, admit?: () => Promise<void>): Promise<BlockAuthoringNote>;
  update(client: PoolClient, tenant: TenantContext, postId: string, id: string, input: UpdateBlockNoteInput): Promise<BlockAuthoringNote>;
  remove(client: PoolClient, tenant: TenantContext, postId: string, id: string, revision: string): Promise<boolean>;
}
export class InvalidBlockNoteError extends Error {}
export class BlockNoteNotFoundError extends Error {}
export class BlockNoteConflictError extends Error {}
export class BlockNoteCapacityError extends Error {}
export const BLOCK_NOTE_LIMITS = Object.freeze({ notes: 100, body: 2_000, page: 50 });
