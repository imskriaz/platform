import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { AdminAssetPage } from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import { withTransaction } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type {
  AssetActor,
  AssetListInput,
  AssetListRepository,
  AssetMetadata,
  AssetObjectStore,
  TransactionRunner,
} from './types.ts';

const MAXIMUM_PAGE_SIZE = 100;
const MAXIMUM_SEARCH_LENGTH = 120;
const MAXIMUM_CONTENT_BYTES = 10 * 1024 * 1024;

export class AssetNotFoundError extends Error {}
export class AssetContentUnavailableError extends Error {}

export function contentDisposition(asset: Pick<AssetMetadata, 'file_name' | 'kind'>): string {
  const disposition = asset.kind === 'image' ? 'inline' : 'attachment';
  const encodedName = encodeURIComponent(asset.file_name).replace(/[!'()*]/gu, (character) => `%${character.codePointAt(0)?.toString(16).toUpperCase()}`);
  return `${disposition}; filename="download"; filename*=UTF-8''${encodedName}`;
}

type AssetRow = {
  id: string; object_key: string; file_name: string; mime_type: string;
  size_bytes: number; alt_text: string; status: 'active' | 'deleted';
  created_at: Date; updated_at: Date;
};
type CountRow = { total: string };

export class AdminAssetRepository implements AssetListRepository {
  async list(client: PoolClient, tenant: TenantContext, input: AssetListInput): Promise<AdminAssetPage> {
    const search = escapeLike(input.search ?? '');
    const args = [tenant.network_id, tenant.site_id, input.status ?? 'active', input.kind ?? 'all', search];
    const where = `network_id=$1::BIGINT AND site_id=$2::BIGINT AND status=$3
      AND ($4='all' OR ($4='image' AND mime_type LIKE 'image/%') OR ($4='file' AND mime_type NOT LIKE 'image/%'))
      AND ($5='' OR LOWER(file_name) LIKE LOWER($5) || '%' ESCAPE E'\\\\')`;
    const count = await client.query<CountRow>(`SELECT COUNT(*)::TEXT AS total FROM assets WHERE ${where}`, args);
    const rows = await client.query<AssetRow>(`SELECT id::TEXT AS id, object_key, file_name, mime_type,
      size_bytes, COALESCE(alt_text, '') AS alt_text, status, created_at, updated_at
      FROM assets WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT $6 OFFSET $7`,
    [...args, input.limit, input.offset]);
    return {
      items: rows.rows.map((row) => assetFromRow(row)),
      page: { limit: input.limit, offset: input.offset, total: parseCount(count.rows[0]?.total) },
    };
  }

  async active(client: PoolClient, tenant: TenantContext, assetId: string): Promise<AssetMetadata | undefined> {
    const result = await client.query<AssetRow>(`SELECT id::TEXT AS id, object_key, file_name, mime_type,
      size_bytes, COALESCE(alt_text, '') AS alt_text, status, created_at, updated_at
      FROM assets WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT AND status='active'`,
    [assetId, tenant.network_id, tenant.site_id]);
    const row = result.rows[0];
    return row ? { ...assetFromRow(row), object_key: row.object_key } : undefined;
  }
}

export class FileAssetObjectStore implements AssetObjectStore {
  private readonly root: string;
  constructor(root = process.env.ASSET_STORAGE_ROOT) {
    if (!root) throw new Error('ASSET_STORAGE_ROOT is required.');
    this.root = path.resolve(root);
  }

  async open(objectKey: string): Promise<Buffer> {
    const resolved = safeObjectPath(this.root, objectKey);
    try {
      const content = await fs.readFile(resolved);
      if (content.byteLength > MAXIMUM_CONTENT_BYTES) throw new Error('Asset exceeds the configured content limit.');
      return content;
    } catch (error) {
      throw new AssetContentUnavailableError('Asset content is unavailable.', { cause: error });
    }
  }
}

export class AdminAssetReadService {
  private readonly repository: AssetListRepository;
  private readonly objectStore: AssetObjectStore;
  private readonly runTransaction: TransactionRunner;
  constructor(
    repository: AssetListRepository = new AdminAssetRepository(),
    objectStore: AssetObjectStore = new FileAssetObjectStore(),
    runTransaction: TransactionRunner = withTransaction,
  ) { this.repository = repository; this.objectStore = objectStore; this.runTransaction = runTransaction; }

  list(tenant: TenantContext, actor: AssetActor, input: AssetListInput): Promise<AdminAssetPage> {
    requireActor(actor);
    const normalized = normalizeListInput(input);
    return this.runTransaction(transactionContext(tenant, actor), (client) => this.repository.list(client, tenant, normalized));
  }

  async content(tenant: TenantContext, assetId: string): Promise<{ asset: AssetMetadata; body: Buffer }> {
    if (!/^[1-9][0-9]*$/u.test(assetId)) throw new AssetNotFoundError('Asset was not found.');
    const asset = await this.runTransaction(transactionContext(tenant), (client) => this.repository.active(client, tenant, assetId));
    if (!asset) throw new AssetNotFoundError('Asset was not found.');
    const body = await this.objectStore.open(asset.object_key);
    if (body.byteLength !== asset.size_bytes) throw new AssetContentUnavailableError('Asset content is unavailable.');
    return { asset, body };
  }
}

function normalizeListInput(input: AssetListInput): AssetListInput {
  if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > MAXIMUM_PAGE_SIZE) throw new Error('Asset page limit is invalid.');
  if (!Number.isSafeInteger(input.offset) || input.offset < 0) throw new Error('Asset page offset is invalid.');
  if (input.kind !== undefined && !['all', 'image', 'file'].includes(input.kind)) throw new Error('Asset kind is invalid.');
  if (input.status !== undefined && !['active', 'deleted'].includes(input.status)) throw new Error('Asset status is invalid.');
  const search = input.search?.trim() ?? '';
  if ([...search].length > MAXIMUM_SEARCH_LENGTH) throw new Error('Asset search is invalid.');
  return { ...input, kind: input.kind ?? 'all', status: input.status ?? 'active', search };
}

function transactionContext(tenant: TenantContext, actor?: AssetActor) {
  return {
    networkId: tenant.network_id,
    siteId: tenant.site_id,
    userId: actor?.userId,
    platformAdmin: actor?.platformAdmin ?? false,
    networkAdmin: actor?.networkAdmin ?? false,
    siteAdmin: actor?.siteAdmin ?? false,
  };
}

function requireActor(actor: AssetActor): void {
  if (!/^[1-9][0-9]*$/u.test(actor.userId)) throw new Error('Authenticated user is invalid.');
}

function assetFromRow(row: AssetRow): AdminAssetPage['items'][number] {
  const kind = row.mime_type.toLowerCase().startsWith('image/') ? 'image' : 'file';
  const value = {
    id: row.id, file_name: row.file_name, mime_type: row.mime_type, kind,
    size_bytes: row.size_bytes, alt_text: row.alt_text, status: row.status,
    content_url: `/api/v1/assets/${row.id}/content`, revision: revision(row),
    created_at: asDate(row.created_at), updated_at: asDate(row.updated_at),
  } as AdminAssetPage['items'][number];
  return value;
}

function asDate(value: Date): string {
  const result = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(result.valueOf())) throw new Error('Asset timestamp is invalid.');
  return result.toISOString();
}

function revision(row: AssetRow): string {
  return createHash('sha256').update(JSON.stringify({ id: row.id, file_name: row.file_name, mime_type: row.mime_type,
    size_bytes: row.size_bytes, alt_text: row.alt_text, status: row.status, created_at: asDate(row.created_at), updated_at: asDate(row.updated_at) })).digest('base64url');
}

function parseCount(raw: string | undefined): number {
  if (!raw || !/^(?:0|[1-9][0-9]*)$/u.test(raw)) throw new Error('Asset count is invalid.');
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) throw new Error('Asset count exceeds safe bounds.');
  return value;
}

function safeObjectPath(root: string, key: string): string {
  if (!key || key.includes('\0') || path.isAbsolute(key)) throw new AssetContentUnavailableError('Asset content is unavailable.');
  const resolved = path.resolve(root, key);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) throw new AssetContentUnavailableError('Asset content is unavailable.');
  return resolved;
}

function escapeLike(value: string): string { return value.replace(/[\\%_]/gu, (character) => `\\${character}`); }
