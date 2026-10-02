import type { PostEffectAuthorization } from '../admin-content/current-post-authorization.ts';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { withTransaction } from '../../database/pool.ts';
import type { AdminTransactionRunner } from '../admin-content/types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import {
  FeaturedMediaAssetError,
  FeaturedMediaNotFoundError,
  FeaturedMediaRevisionConflictError,
} from './errors.ts';
import type {
  FeaturedMedia,
  FeaturedMediaAsset,
  FeaturedMediaAssetRecord,
  FeaturedMediaItem,
  FeaturedMediaPostOwner,
  FeaturedMediaRepository,
  NormalizedFeaturedMediaInput,
} from './types.ts';

type FeaturedMediaRow = {
  post_id: string;
  presentation_mode: FeaturedMedia['presentation_mode'];
  created_at: Date;
  updated_at: Date;
};

type FeaturedMediaItemRow = {
  asset_id: string;
  asset_mime_type: string;
  asset_alt_text: string;
  poster_asset_id: string | null;
  poster_mime_type: string | null;
  poster_alt_text: string | null;
  sort_order: number;
  caption: string;
  focal_point_x: string | number | null;
  focal_point_y: string | number | null;
};

type AssetRow = {
  id: string;
  mime_type: string;
  alt_text: string;
};

export class PostgresFeaturedMediaRepository implements FeaturedMediaRepository {
  private readonly runTransaction: AdminTransactionRunner;

  constructor(runTransaction: AdminTransactionRunner = withTransaction) {
    this.runTransaction = runTransaction;
  }

  get(tenant: TenantContext, postId: string): Promise<FeaturedMedia | null> {
    return this.runTransaction(transactionContext(tenant), (client) => readFeaturedMedia(client, tenant, postId));
  }

  async postOwner(tenant: TenantContext, postId: string, transactionClient?: PoolClient): Promise<FeaturedMediaPostOwner | undefined> {
    const operation = async (client: PoolClient) => {
      const result = await client.query<{ author_user_id: string | null; post_type: string }>(`
        SELECT author_user_id::TEXT AS author_user_id, post_type
        FROM post
        WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT
        LIMIT 1`, [postId, tenant.network_id, tenant.site_id]);
      const row = result.rows[0];
      return row ? { authorUserId: row.author_user_id ?? '', postType: row.post_type } : undefined;
    };
    return transactionClient ? operation(transactionClient) : this.runTransaction(transactionContext(tenant), operation);
  }

  replace(
    tenant: TenantContext,
    postId: string,
    input: NormalizedFeaturedMediaInput,
    validateAssets: (assets: ReadonlyMap<string, FeaturedMediaAssetRecord>) => void,
    transactionClient: PoolClient,
    authorizeEffect: PostEffectAuthorization,
  ): Promise<FeaturedMedia> {
    const operation = async (client: PoolClient) => {
      await authorizeEffect(client, await lockPost(client, tenant, postId));
      const current = await readFeaturedMedia(client, tenant, postId);
      if (current) {
        if (current.revision !== input.revision) {
          if (sameFeaturedMedia(current, input)) return current;
          throw new FeaturedMediaRevisionConflictError('Featured media revision is stale.');
        }
      } else if (input.revision !== null) {
        throw new FeaturedMediaRevisionConflictError('Featured media revision is stale.');
      }

      const assets = await readActiveAssets(client, tenant, input);
      validateAssets(assets);
      await client.query(`
        INSERT INTO featured_media (post_id, network_id, site_id, presentation_mode)
        VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, $4)
        ON CONFLICT (post_id) DO UPDATE
          SET presentation_mode=EXCLUDED.presentation_mode, updated_at=NOW()`,
      [postId, tenant.network_id, tenant.site_id, input.presentation_mode]);
      await client.query(
        'DELETE FROM featured_media_item WHERE post_id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT',
        [postId, tenant.network_id, tenant.site_id],
      );
      for (const item of input.items) {
        await client.query(`
          INSERT INTO featured_media_item
            (network_id, site_id, post_id, asset_id, poster_asset_id, sort_order, caption, focal_point_x, focal_point_y)
          VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, $4::BIGINT, $5::BIGINT, $6, NULLIF($7, ''), $8, $9)`,
        [tenant.network_id, tenant.site_id, postId, item.asset_id, item.poster_asset_id, item.sort_order,
          item.caption, item.focal_point?.x ?? null, item.focal_point?.y ?? null]);
      }
      const saved = await readFeaturedMedia(client, tenant, postId);
      if (!saved) throw new Error('Featured media was not saved.');
      return saved;
    };
    return operation(transactionClient);
  }

  delete(tenant: TenantContext, postId: string, revision: string, transactionClient: PoolClient, authorizeEffect: PostEffectAuthorization): Promise<void> {
    const operation = async (client: PoolClient) => {
      await authorizeEffect(client, await lockPost(client, tenant, postId));
      const current = await readFeaturedMedia(client, tenant, postId);
      if (!current) throw new FeaturedMediaNotFoundError('Featured media was not found.');
      if (current.revision !== revision) throw new FeaturedMediaRevisionConflictError('Featured media revision is stale.');
      const result = await client.query(
        'DELETE FROM featured_media WHERE post_id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT',
        [postId, tenant.network_id, tenant.site_id],
      );
      if (result.rowCount !== 1) throw new FeaturedMediaRevisionConflictError('Featured media changed concurrently.');
    };
    return operation(transactionClient);
  }
}

async function lockPost(client: PoolClient, tenant: TenantContext, postId: string): Promise<{ author_user_id: string; post_type: string }> {
  const result = await client.query<{ author_user_id: string | null; post_type: string }>(
    'SELECT id, author_user_id::TEXT, post_type FROM post WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT FOR UPDATE',
    [postId, tenant.network_id, tenant.site_id],
  );
  if (!result.rows[0]) throw new FeaturedMediaNotFoundError('Post was not found.');
  return { author_user_id: result.rows[0].author_user_id ?? '', post_type: result.rows[0].post_type };
}

async function readActiveAssets(
  client: PoolClient,
  tenant: TenantContext,
  input: NormalizedFeaturedMediaInput,
): Promise<ReadonlyMap<string, FeaturedMediaAssetRecord>> {
  const ids = [...new Set(input.items.flatMap((item) => [item.asset_id, ...(item.poster_asset_id ? [item.poster_asset_id] : [])]))];
  const result = await client.query<AssetRow>(`
    SELECT id::TEXT AS id, mime_type, COALESCE(alt_text, '') AS alt_text
    FROM assets
    WHERE id=ANY($1::BIGINT[])
      AND network_id=$2::BIGINT
      AND site_id=$3::BIGINT
      AND status='active'
    ORDER BY id
    FOR SHARE`, [ids, tenant.network_id, tenant.site_id]);
  if (result.rows.length !== ids.length) {
    throw new FeaturedMediaAssetError('Featured media assets must be active assets from this Site.');
  }
  return new Map(result.rows.map((row) => [row.id, row]));
}

async function readFeaturedMedia(
  client: PoolClient,
  tenant: TenantContext,
  postId: string,
): Promise<FeaturedMedia | null> {
  const parent = await client.query<FeaturedMediaRow>(`
    SELECT post_id::TEXT AS post_id, presentation_mode, created_at, updated_at
    FROM featured_media
    WHERE post_id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT`,
  [postId, tenant.network_id, tenant.site_id]);
  const row = parent.rows[0];
  if (!row) return null;
  const result = await client.query<FeaturedMediaItemRow>(`
    SELECT item.asset_id::TEXT AS asset_id,
           asset.mime_type AS asset_mime_type,
           COALESCE(asset.alt_text, '') AS asset_alt_text,
           item.poster_asset_id::TEXT AS poster_asset_id,
           poster.mime_type AS poster_mime_type,
           COALESCE(poster.alt_text, '') AS poster_alt_text,
           item.sort_order,
           COALESCE(item.caption, '') AS caption,
           item.focal_point_x,
           item.focal_point_y
    FROM featured_media_item AS item
    JOIN assets AS asset
      ON asset.id=item.asset_id AND asset.network_id=item.network_id AND asset.site_id=item.site_id
    LEFT JOIN assets AS poster
      ON poster.id=item.poster_asset_id AND poster.network_id=item.network_id AND poster.site_id=item.site_id
    WHERE item.post_id=$1::BIGINT AND item.network_id=$2::BIGINT AND item.site_id=$3::BIGINT
    ORDER BY item.sort_order, item.id`, [postId, tenant.network_id, tenant.site_id]);
  const items = result.rows.map(itemFromRow);
  const createdAt = asDate(row.created_at);
  const updatedAt = asDate(row.updated_at);
  return {
    post_id: row.post_id,
    presentation_mode: row.presentation_mode,
    items,
    revision: featuredMediaRevision(row.post_id, row.presentation_mode, createdAt, updatedAt, items),
    created_at: createdAt,
    updated_at: updatedAt,
  };
}

function itemFromRow(row: FeaturedMediaItemRow): FeaturedMediaItem {
  const hasFocalPoint = row.focal_point_x !== null && row.focal_point_y !== null;
  return {
    asset: assetReference(row.asset_id, row.asset_mime_type, row.asset_alt_text),
    poster: row.poster_asset_id && row.poster_mime_type
      ? assetReference(row.poster_asset_id, row.poster_mime_type, row.poster_alt_text ?? '')
      : null,
    sort_order: row.sort_order,
    caption: row.caption,
    focal_point: hasFocalPoint ? { x: Number(row.focal_point_x), y: Number(row.focal_point_y) } : null,
  };
}

function assetReference(id: string, mimeType: string, altText: string): FeaturedMediaAsset {
  return {
    id,
    mime_type: mimeType,
    kind: mimeType.startsWith('image/') ? 'image' : 'video',
    alt_text: altText,
    content_url: `/api/v1/assets/${id}/content`,
  };
}

function featuredMediaRevision(
  postId: string,
  mode: FeaturedMedia['presentation_mode'],
  createdAt: string,
  updatedAt: string,
  items: readonly FeaturedMediaItem[],
): string {
  return createHash('sha256').update(JSON.stringify({ postId, mode, createdAt, updatedAt, items })).digest('base64url');
}

function sameFeaturedMedia(current: FeaturedMedia, input: NormalizedFeaturedMediaInput): boolean {
  if (current.presentation_mode !== input.presentation_mode || current.items.length !== input.items.length) return false;
  return input.items.every((item, index) => {
    const saved = current.items[index];
    return saved?.asset.id === item.asset_id
      && saved.poster?.id === item.poster_asset_id
      && saved.caption === item.caption
      && sameFocalPoint(saved.focal_point, item.focal_point);
  });
}

function sameFocalPoint(
  left: FeaturedMediaItem['focal_point'],
  right: FeaturedMediaItem['focal_point'],
): boolean {
  return left === null ? right === null : right !== null && left.x === right.x && left.y === right.y;
}

function asDate(value: Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.valueOf())) throw new Error('Featured media timestamp is invalid.');
  return date.toISOString();
}

function transactionContext(tenant: TenantContext) {
  return { networkId: tenant.network_id, siteId: tenant.site_id };
}
