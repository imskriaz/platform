import { createHash } from 'node:crypto';
import type { Block, BlockTree, ReplaceBlocks } from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import { withTransaction } from '../../database/pool.ts';
import type { AdminTransactionRunner } from '../admin-content/types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { BlockRepository, BlockNodeInput } from './types.ts';
import { BlockRevisionConflictError } from './errors.ts';

type BlockRow = {
  id: string;
  post_id: string;
  client_id: string;
  parent_client_id: string | null;
  block_type: string;
  sort_order: number;
  content_json: Record<string, unknown>;
};

const BLOCK_COLUMNS = `
  page_block.id::TEXT AS id,
  page_block.post_id::TEXT AS post_id,
  page_block.client_id,
  parent.client_id AS parent_client_id,
  page_block.block_type,
  page_block.sort_order,
  page_block.content_json`;

export class PostgresBlockRepository implements BlockRepository {
  private readonly runTransaction: AdminTransactionRunner;
  constructor(runTransaction: AdminTransactionRunner = withTransaction) { this.runTransaction = runTransaction; }

  async get(tenant: TenantContext, postId: string): Promise<BlockTree> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => readTree(client, tenant, postId));
  }

  async getPublic(tenant: TenantContext, postId: string): Promise<BlockTree | undefined> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const post = await client.query<{ status: string }>(
        `SELECT status FROM post WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT AND status='published' AND visibility='public' LIMIT 1`,
        [postId, tenant.network_id, tenant.site_id],
      );
      return post.rows[0] ? readTree(client, tenant, postId) : undefined;
    });
  }

  async postOwner(tenant: TenantContext, postId: string): Promise<{ authorUserId: string; postType: string; status: string } | undefined> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const result = await client.query<{ author_user_id: string | null; post_type: string; status: string }>(
        `SELECT author_user_id::TEXT AS author_user_id, post_type, status FROM post WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT LIMIT 1`,
        [postId, tenant.network_id, tenant.site_id],
      );
      const row = result.rows[0];
      return row ? { authorUserId: row.author_user_id ?? '', postType: row.post_type, status: row.status } : undefined;
    });
  }

  async replace(tenant: TenantContext, postId: string, expectedRevision: string, blocks: readonly BlockNodeInput[]): Promise<BlockTree> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      await client.query('SELECT id FROM post WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT FOR UPDATE', [postId, tenant.network_id, tenant.site_id]);
      const current = await readTree(client, tenant, postId);
      if (current.revision !== expectedRevision) {
        if (sameBlocks(current.blocks, blocks)) return current;
        throw new BlockRevisionConflictError();
      }
      await client.query(`DELETE FROM page_block WHERE post_id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT`, [postId, tenant.network_id, tenant.site_id]);
      const byClient = new Map<string, string>();
      for (const block of orderedBlocks(blocks)) {
        const parentId = block.parent_client_id ? byClient.get(block.parent_client_id) : undefined;
        const result = await client.query<{ id: string }>(`
          INSERT INTO page_block (network_id, site_id, post_id, client_id, parent_block_id, block_type, sort_order, content_json)
          VALUES ($1::BIGINT,$2::BIGINT,$3::BIGINT,$4,$5::BIGINT,$6,$7,$8::JSONB)
          RETURNING id::TEXT AS id`,
        [tenant.network_id, tenant.site_id, postId, block.client_id, parentId ?? null, block.block_type, block.sort_order, JSON.stringify(block.content)]);
        const id = result.rows[0]?.id;
        if (!id) throw new Error('Block insert did not return an id.');
        byClient.set(block.client_id, id);
      }
      return readTree(client, tenant, postId);
    });
  }
}

async function readTree(client: PoolClient, tenant: TenantContext, postId: string): Promise<BlockTree> {
  const result = await client.query<BlockRow>(`
    SELECT ${BLOCK_COLUMNS}
    FROM page_block
    LEFT JOIN page_block parent ON parent.id=page_block.parent_block_id AND parent.post_id=page_block.post_id
    WHERE page_block.network_id=$1::BIGINT AND page_block.site_id=$2::BIGINT AND page_block.post_id=$3::BIGINT
    ORDER BY page_block.parent_block_id NULLS FIRST, page_block.sort_order, page_block.id`,
  [tenant.network_id, tenant.site_id, postId]);
  const blocks = result.rows.map((row): Block => ({
    client_id: row.client_id,
    block_type: row.block_type,
    parent_client_id: row.parent_client_id,
    sort_order: row.sort_order,
    content: row.content_json,
  }));
  return { post_id: postId, blocks, revision: revision(result.rows) };
}

function revision(rows: readonly BlockRow[]): string {
  return createHash('sha256').update(JSON.stringify(rows.map((row) => [row.client_id, row.parent_client_id, row.block_type, row.sort_order, row.content_json]))).digest('base64url');
}

function sameBlocks(current: readonly Block[], next: readonly BlockNodeInput[]): boolean {
  return JSON.stringify(current) === JSON.stringify(next);
}

function orderedBlocks(blocks: readonly BlockNodeInput[]): readonly BlockNodeInput[] {
  const result: BlockNodeInput[] = [];
  const remaining = [...blocks];
  while (remaining.length) {
    const index = remaining.findIndex((block) => !block.parent_client_id || result.some((parent) => parent.client_id === block.parent_client_id));
    if (index < 0) throw new Error('Block tree cannot be ordered.');
    result.push(...remaining.splice(index, 1));
  }
  return result;
}
