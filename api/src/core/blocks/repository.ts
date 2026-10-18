import type { PostEffectAuthorization } from '../admin-content/current-post-authorization.ts';
import { createHash } from 'node:crypto';
import { parseBlockMetadata } from '@platform/extensions';
import type { Block, BlockTree } from '@platform/api-client';
import type { PoolClient } from 'pg';
import { withTransaction } from '../../database/pool.ts';
import type { AdminTransactionRunner } from '../admin-content/types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { BlockRepository, BlockNodeInput } from './types.ts';
import { BlockNotFoundError, BlockRevisionConflictError } from './errors.ts';

type BlockRow = {
  id: string;
  post_id: string;
  client_id: string;
  parent_client_id: string | null;
  block_type: string;
  sort_order: number;
  content_json: Record<string, unknown>;
  metadata_json: unknown;
};

const BLOCK_COLUMNS = `
  page_block.id::TEXT AS id,
  page_block.post_id::TEXT AS post_id,
  page_block.client_id,
  parent.client_id AS parent_client_id,
  page_block.block_type,
  page_block.sort_order,
  page_block.content_json,
  page_block.metadata_json`;

export class PostgresBlockRepository implements BlockRepository {
  private readonly runTransaction: AdminTransactionRunner;
  constructor(runTransaction: AdminTransactionRunner = withTransaction) { this.runTransaction = runTransaction; }

  async get(tenant: TenantContext, postId: string, transactionClient?: PoolClient): Promise<BlockTree> {
    const operation = async (client: PoolClient) => {
      const source = await effectivePostLocation(client, tenant, postId);
      if (!source) throw new BlockNotFoundError();
      return readTree(client, postId, source.networkId, source.siteId);
    };
    return transactionClient ? operation(transactionClient) : this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, operation);
  }

  async getPublic(tenant: TenantContext, postId: string, transactionClient?: PoolClient): Promise<BlockTree | undefined> {
    const operation = async (client: PoolClient) => {
      const post = await client.query<{ source_network_id: string; source_site_id: string }>(
        `SELECT effective.source_network_id::TEXT AS source_network_id,
                effective.source_site_id::TEXT AS source_site_id
         FROM effective_published_site_posts($1::BIGINT, $2::BIGINT) AS effective
         WHERE effective.post_id=$3::BIGINT
         LIMIT 1`,
        [tenant.network_id, tenant.site_id, postId],
      );
      const source = post.rows[0];
      return source
        ? readTree(client, postId, source.source_network_id, source.source_site_id)
        : undefined;
    };
    return transactionClient ? operation(transactionClient) : this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, operation);
  }

  async postOwner(tenant: TenantContext, postId: string, transactionClient?: PoolClient): Promise<{ authorUserId: string; postType: string; status: string } | undefined> {
    const operation = async (client: PoolClient) => {
      const result = await client.query<{ author_user_id: string | null; post_type: string; status: string }>(
        `SELECT post.author_user_id::TEXT AS author_user_id, post.post_type, post.status
         FROM post
         WHERE post.id=$3::BIGINT
           AND (
             (post.network_id=$1::BIGINT AND post.site_id=$2::BIGINT)
             OR EXISTS (
               SELECT 1
               FROM effective_published_site_posts($1::BIGINT, $2::BIGINT) AS effective
               WHERE effective.post_id=post.id
             )
           )
         LIMIT 1`,
        [tenant.network_id, tenant.site_id, postId],
      );
      const row = result.rows[0];
      return row ? { authorUserId: row.author_user_id ?? '', postType: row.post_type, status: row.status } : undefined;
    };
    return transactionClient ? operation(transactionClient) : this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, operation);
  }

  async replace(tenant: TenantContext, postId: string, expectedRevision: string, blocks: readonly BlockNodeInput[], transactionClient: PoolClient | undefined, authorizeEffect: PostEffectAuthorization): Promise<BlockTree> {
    const operation = async (client: PoolClient) => {
      const identity = await client.query<{ origin_post_id: string }>('SELECT origin_post_id::TEXT FROM post WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT', [postId, tenant.network_id, tenant.site_id]);
      if (!identity.rows[0]) throw new BlockNotFoundError();
      // Serialize standalone block writes with inherited document overrides.
      await client.query('SELECT pg_advisory_xact_lock(1129270868, $1::INTEGER)', [Number(BigInt(identity.rows[0].origin_post_id) % 2_147_483_647n)]);
      const owner = await client.query<{ id: string; author_user_id: string | null; post_type: string }>(
        'SELECT id::TEXT AS id, author_user_id::TEXT, post_type FROM post WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT FOR UPDATE',
        [postId, tenant.network_id, tenant.site_id],
      );
      if (!owner.rows[0]) throw new BlockNotFoundError();
      await authorizeEffect(client, { author_user_id: owner.rows[0].author_user_id ?? '', post_type: owner.rows[0].post_type });
      const current = await readTree(client, postId, tenant.network_id, tenant.site_id);
      if (current.revision !== expectedRevision) {
        if (sameBlocks(current.blocks, blocks)) return current;
        throw new BlockRevisionConflictError();
      }
      await client.query(`DELETE FROM page_block WHERE post_id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT`, [postId, tenant.network_id, tenant.site_id]);
      const byClient = new Map<string, string>();
      for (const block of orderedBlocks(blocks)) {
        const parentId = block.parent_client_id ? byClient.get(block.parent_client_id) : undefined;
        const result = await client.query<{ id: string }>(`
          INSERT INTO page_block (network_id, site_id, post_id, client_id, parent_block_id, block_type, sort_order, content_json, metadata_json)
          VALUES ($1::BIGINT,$2::BIGINT,$3::BIGINT,$4,$5::BIGINT,$6,$7,$8::JSONB,$9::JSONB)
          RETURNING id::TEXT AS id`,
        [tenant.network_id, tenant.site_id, postId, block.client_id, parentId ?? null, block.block_type, block.sort_order, JSON.stringify(block.content), JSON.stringify(parseBlockMetadata(block.metadata))]);
        const id = result.rows[0]?.id;
        if (!id) throw new Error('Block insert did not return an id.');
        byClient.set(block.client_id, id);
      }
      return readTree(client, postId, tenant.network_id, tenant.site_id);
    };
    return transactionClient ? operation(transactionClient) : this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, operation);
  }
}

export async function readTree(
  client: PoolClient,
  postId: string,
  sourceNetworkId: string,
  sourceSiteId: string,
): Promise<BlockTree> {
  const result = await client.query<BlockRow>(`
    SELECT ${BLOCK_COLUMNS}
    FROM page_block
    LEFT JOIN page_block parent ON parent.id=page_block.parent_block_id AND parent.post_id=page_block.post_id
    WHERE page_block.network_id=$1::BIGINT AND page_block.site_id=$2::BIGINT AND page_block.post_id=$3::BIGINT
    ORDER BY page_block.parent_block_id NULLS FIRST, page_block.sort_order, page_block.id`,
  [sourceNetworkId, sourceSiteId, postId]);
  const blocks = result.rows.map((row): Block => ({
    client_id: row.client_id,
    block_type: row.block_type,
    parent_client_id: row.parent_client_id,
    sort_order: row.sort_order,
    content: row.content_json,
    metadata: storedBlockMetadata(row.metadata_json),
  }));
  return { post_id: postId, blocks, revision: revision(result.rows) };
}

async function effectivePostLocation(
  client: PoolClient,
  tenant: TenantContext,
  postId: string,
): Promise<{ networkId: string; siteId: string } | undefined> {
  const result = await client.query<{ network_id: string; site_id: string }>(`
    SELECT post.network_id::TEXT AS network_id,
           post.site_id::TEXT AS site_id
    FROM post
    WHERE post.id=$3::BIGINT
      AND (
        (post.network_id=$1::BIGINT AND post.site_id=$2::BIGINT)
        OR EXISTS (
          SELECT 1
          FROM effective_published_site_posts($1::BIGINT, $2::BIGINT) AS effective
          WHERE effective.post_id=post.id
        )
      )
    LIMIT 1
  `, [tenant.network_id, tenant.site_id, postId]);
  const row = result.rows[0];
  return row ? { networkId: row.network_id, siteId: row.site_id } : undefined;
}

function revision(rows: readonly BlockRow[]): string {
  return createHash('sha256').update(JSON.stringify(rows.map((row) => [row.client_id, row.parent_client_id, row.block_type, row.sort_order, row.content_json, storedBlockMetadata(row.metadata_json)]))).digest('base64url');
}

export function sameBlocks(current: readonly Block[], next: readonly BlockNodeInput[]): boolean {
  const ordered = (blocks: readonly Block[]) => blocks.map(block => ({ ...block, metadata: parseBlockMetadata(block.metadata) }))
    .sort((a, b) => a.client_id < b.client_id ? -1 : a.client_id > b.client_id ? 1 : 0);
  const json = (blocks: readonly Block[]) => JSON.stringify(ordered(blocks), (_key, value: unknown) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : value);
  return json(current) === json(next);
}

export function storedBlockMetadata(value: unknown): Block['metadata'] {
  try { return parseBlockMetadata(value); }
  catch { throw new Error('Stored block metadata is invalid; repair the affected block or restore a validated revision.'); }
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
