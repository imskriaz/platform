import type { BlockPattern, BlockPatternPage, CreateBlockPatternInput, UpdateBlockPatternInput } from '@platform/api-client';
export type { BlockPattern, BlockPatternSummary, BlockPatternPage, CreateBlockPatternInput, UpdateBlockPatternInput } from '@platform/api-client';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';

export interface BlockPatternRepository {
  list(client: PoolClient, tenant: TenantContext, locale: string, limit: number, offset: number): Promise<BlockPatternPage>;
  get(client: PoolClient, tenant: TenantContext, id: string, lock?: boolean): Promise<BlockPattern | undefined>;
  create(client: PoolClient, tenant: TenantContext, userId: string, input: CreateBlockPatternInput, admit?: () => Promise<void>): Promise<BlockPattern>;
  update(client: PoolClient, tenant: TenantContext, userId: string, id: string, input: UpdateBlockPatternInput): Promise<BlockPattern>;
  publish(client: PoolClient, tenant: TenantContext, userId: string, id: string, revision: string): Promise<BlockPattern>;
  remove(client: PoolClient, tenant: TenantContext, id: string, revision: string): Promise<boolean>;
}
export class InvalidBlockPatternError extends Error {}
export class BlockPatternNotFoundError extends Error {}
export class BlockPatternConflictError extends Error {}
export class BlockPatternCapacityError extends Error {}
export class BlockPatternReferencedError extends Error {}

export const BLOCK_PATTERN_LIMITS = Object.freeze({ patterns: 100, history: 20, name: 100, description: 500, bytes: 1_000_000 });
