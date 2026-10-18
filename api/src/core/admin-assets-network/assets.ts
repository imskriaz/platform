import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { PoolClient } from 'pg';
import { withTransaction } from '../../database/pool.ts';
import { parseDatabaseCount } from '../pagination.ts';
import { escapeLike } from '../sql.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type {
  AssetActor,
  AssetKind,
  AssetListInput,
  AssetPage,
  AssetListRepository,
  AssetMetadata,
  AssetMetadataInput,
  AssetMutationObjectStore,
  AssetMutationRepository,
  AssetObjectStore,
  AssetStateInput,
  AssetUploadInput,
  StoredAsset,
  TransactionRunner,
} from './types.ts';

const MAXIMUM_PAGE_SIZE = 100;
const MAXIMUM_SEARCH_LENGTH = 120;
const ASSET_IO_CHUNK_BYTES = 64 * 1024;
export const MAX_FILE_ASSET_BYTES = 10 * 1024 * 1024;
export const MAX_VIDEO_ASSET_BYTES = 32 * 1024 * 1024;
export const MAX_ASSET_BYTES = MAX_VIDEO_ASSET_BYTES;

export class AssetNotFoundError extends Error {}
export class AssetContentUnavailableError extends Error {}
export class AssetRangeNotSatisfiableError extends Error {}
export class InvalidAssetInputError extends Error {}
export class UnsupportedAssetError extends Error {}
export class AssetTooLargeError extends Error {}
export class AssetRevisionConflictError extends Error {}
export class AssetStateConflictError extends Error {}

export type AssetStorageConfiguration = Readonly<{ operationTimeoutMs: number }>;

export function assetStorageConfiguration(environment: NodeJS.ProcessEnv = process.env): AssetStorageConfiguration {
  const raw = environment.ASSET_OPERATION_TIMEOUT_MS;
  const operationTimeoutMs = raw === undefined || raw === '' ? 5_000 : Number(raw);
  if (!Number.isSafeInteger(operationTimeoutMs) || operationTimeoutMs < 250 || operationTimeoutMs > 30_000) throw new Error('ASSET_OPERATION_TIMEOUT_MS must be 250-30000 milliseconds.');
  return Object.freeze({ operationTimeoutMs });
}

export function contentDisposition(asset: Pick<AssetMetadata, 'file_name' | 'kind'>): string {
  const disposition = asset.kind === 'image' || asset.kind === 'video' ? 'inline' : 'attachment';
  const encodedName = encodeURIComponent(asset.file_name).replace(/[!'()*]/gu, (character) => `%${character.codePointAt(0)?.toString(16).toUpperCase()}`);
  return `${disposition}; filename="download"; filename*=UTF-8''${encodedName}`;
}

type AssetRow = {
  id: string; object_key: string; file_name: string; mime_type: string;
  size_bytes: string | number; checksum_sha256: string; alt_text: string; status: 'active' | 'deleted';
  purge_started_at: Date | null; created_at: Date; updated_at: Date;
};
type CountRow = { total: string };

export class AdminAssetRepository implements AssetMutationRepository {
  async list(client: PoolClient, tenant: TenantContext, input: AssetListInput): Promise<AssetPage> {
    const search = escapeLike(input.search ?? '');
    const args = [tenant.network_id, tenant.site_id, input.status ?? 'active', input.kind ?? 'all', search];
    const where = `network_id=$1::BIGINT AND site_id=$2::BIGINT AND status=$3 AND storage_state='ready'
      AND ($4='all'
        OR ($4='image' AND mime_type LIKE 'image/%')
        OR ($4='video' AND mime_type IN ('video/mp4', 'video/webm'))
        OR ($4='file' AND mime_type NOT LIKE 'image/%' AND mime_type NOT IN ('video/mp4', 'video/webm')))
      AND ($5='' OR LOWER(file_name) LIKE LOWER($5) || '%' ESCAPE E'\\\\')`;
    const count = await client.query<CountRow>(`SELECT COUNT(*)::TEXT AS total FROM assets WHERE ${where}`, args);
    const rows = await client.query<AssetRow>(`SELECT id::TEXT AS id, object_key, file_name, mime_type,
      size_bytes, checksum_sha256, COALESCE(alt_text, '') AS alt_text, status, purge_started_at, created_at, updated_at
      FROM assets WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT $6 OFFSET $7`,
    [...args, input.limit, input.offset]);
    return {
      items: rows.rows.map((row) => publicAsset(assetFromRow(row))),
      page: {
        limit: input.limit,
        offset: input.offset,
        total: parseDatabaseCount(count.rows[0]?.total, {
          invalid: 'Asset count is invalid.',
          overflow: 'Asset count exceeds safe bounds.',
        }),
      },
    };
  }

  async active(client: PoolClient, tenant: TenantContext, assetId: string, includePresentationLogo = false): Promise<AssetMetadata | undefined> {
    const result = await client.query<AssetRow>(`SELECT id::TEXT AS id, object_key, file_name, mime_type,
      size_bytes, checksum_sha256, COALESCE(alt_text, '') AS alt_text, status, purge_started_at, created_at, updated_at
      FROM assets WHERE id=$1::BIGINT AND network_id=$2::BIGINT
        AND (site_id=$3::BIGINT OR ($4::BOOLEAN AND mime_type LIKE 'image/%' AND EXISTS (
          SELECT 1 FROM sites AS primary_site
          WHERE primary_site.network_id=assets.network_id AND primary_site.id=assets.site_id AND primary_site.is_primary=TRUE
            AND assets.id::TEXT=effective_site_design_system(primary_site.network_id,primary_site.id)->>'logo_asset_id')))
        AND status='active' AND storage_state='ready'`,
    [assetId, tenant.network_id, tenant.site_id, includePresentationLogo]);
    const row = result.rows[0];
    return row ? { ...assetFromRow(row), object_key: row.object_key } : undefined;
  }

  async get(client: PoolClient, tenant: TenantContext, assetId: string): Promise<AssetMetadata | undefined> {
    return this.readMetadata(client, tenant, assetId, false);
  }

  async create(client: PoolClient, tenant: TenantContext, actor: AssetActor, input: AssetUploadInput, metadata: StoredAsset): Promise<AssetMetadata> {
    const result = await client.query<AssetRow>(`INSERT INTO assets
      (network_id, site_id, uploaded_by_user_id, object_key, file_name, mime_type, size_bytes, checksum_sha256, alt_text, storage_state)
      VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, $4, $5, $6, $7, $8, NULLIF($9, ''), 'staged')
      RETURNING id::TEXT AS id, object_key, file_name, mime_type, size_bytes, checksum_sha256,
        COALESCE(alt_text, '') AS alt_text, status, purge_started_at, created_at, updated_at`,
    [tenant.network_id, tenant.site_id, actor.userId, metadata.object_key, input.file_name, metadata.mime_type,
      metadata.size_bytes, metadata.checksum_sha256, input.alt_text]);
    const row = result.rows[0];
    if (!row) throw new Error('Asset metadata was not created.');
    return { ...assetFromRow(row), object_key: row.object_key };
  }

  async finalizeUpload(client: PoolClient, tenant: TenantContext, assetId: string, objectKey: string): Promise<AssetMetadata> {
    const finalized = await client.query(`UPDATE assets SET storage_state='ready'
      WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT AND object_key=$4
        AND storage_state='staged' AND status='active' AND purge_started_at IS NULL`,
    [assetId, tenant.network_id, tenant.site_id, objectKey]);
    const result = await this.readMetadata(client, tenant, assetId, false);
    if (!result || (finalized.rowCount !== 1 && result.object_key !== objectKey)) throw new AssetStateConflictError('Upload state changed.');
    return result;
  }

  async updateMetadata(client: PoolClient, tenant: TenantContext, assetId: string, input: AssetMetadataInput): Promise<AssetMetadata> {
    const current = await this.readMetadata(client, tenant, assetId, true);
    if (!current) throw new AssetNotFoundError('Asset was not found.');
    if (current.purge_started_at !== null) throw new AssetStateConflictError('Asset deletion is already in progress.');
    if (current.revision !== input.revision) throw new AssetRevisionConflictError('Asset revision is stale.');
    const result = await client.query(`UPDATE assets SET file_name=$4, alt_text=NULLIF($5, ''), updated_at=NOW()
      WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT AND status IN ('active','deleted')`,
    [assetId, tenant.network_id, tenant.site_id, input.file_name, input.alt_text]);
    if (result.rowCount !== 1) throw new AssetNotFoundError('Asset was not found.');
    const updated = await this.readMetadata(client, tenant, assetId, false);
    if (!updated) throw new AssetNotFoundError('Asset was not found.');
    return updated;
  }

  async changeState(client: PoolClient, tenant: TenantContext, input: AssetStateInput, validate: (items: AssetMetadata[]) => Promise<void>): Promise<{ updated: number }> {
    const ids = input.items.map((item) => item.id);
    const result = await client.query<AssetRow>(`SELECT id::TEXT AS id, object_key, file_name, mime_type,
      size_bytes, checksum_sha256, COALESCE(alt_text, '') AS alt_text, status, purge_started_at, created_at, updated_at
      FROM assets WHERE id=ANY($1::BIGINT[]) AND network_id=$2::BIGINT AND site_id=$3::BIGINT AND storage_state='ready' ORDER BY id FOR UPDATE`,
    [ids, tenant.network_id, tenant.site_id]);
    if (result.rows.length !== input.items.length) throw new AssetNotFoundError('Asset was not found.');
    const items = result.rows.map((row) => ({ ...assetFromRow(row), object_key: row.object_key }));
    const byId = new Map(input.items.map((item) => [item.id, item.revision]));
    for (const item of items) {
      if (item.purge_started_at !== null) throw new AssetStateConflictError('Asset deletion is already in progress.');
      if (byId.get(item.id) !== item.revision) throw new AssetRevisionConflictError('Asset revision is stale.');
      if (item.status === input.status) throw new AssetStateConflictError('Asset state is unchanged.');
    }
    await validate(items);
    const updated = await client.query(`UPDATE assets SET status=$4 WHERE id=ANY($1::BIGINT[]) AND network_id=$2::BIGINT AND site_id=$3::BIGINT`,
      [ids, tenant.network_id, tenant.site_id, input.status]);
    if (updated.rowCount !== input.items.length) throw new AssetRevisionConflictError('Asset state changed concurrently.');
    return { updated: input.items.length };
  }

  async beginPurge(
    client: PoolClient,
    tenant: TenantContext,
    assetId: string,
    revision: string,
  ): Promise<{ object_key: string }> {
    const current = await this.readMetadata(client, tenant, assetId, true);
    if (!current) throw new AssetNotFoundError('Asset was not found.');
    if (current.status !== 'deleted') throw new AssetStateConflictError('Asset must be in Trash before deletion.');
    // A retry uses the durable claim because claiming changes the row revision before object removal.
    if (current.purge_started_at === null) {
      if (current.revision !== revision) throw new AssetRevisionConflictError('Asset revision is stale.');
      const claimed = await client.query(`UPDATE assets SET purge_started_at=NOW()
        WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT
          AND status='deleted' AND purge_started_at IS NULL`,
      [assetId, tenant.network_id, tenant.site_id]);
      if (claimed.rowCount !== 1) throw new AssetRevisionConflictError('Asset state changed concurrently.');
    }
    return { object_key: current.object_key };
  }

  async completePurge(client: PoolClient, tenant: TenantContext, assetId: string, objectKey: string): Promise<void> {
    const deleted = await client.query(`DELETE FROM assets
      WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT
        AND object_key=$4 AND status='deleted' AND purge_started_at IS NOT NULL`,
      [assetId, tenant.network_id, tenant.site_id, objectKey]);
    if (deleted.rowCount === 1) return;

    const remaining = await client.query(`SELECT 1 FROM assets
      WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT`,
    [assetId, tenant.network_id, tenant.site_id]);
    if (remaining.rows.length > 0) throw new AssetRevisionConflictError('Asset state changed concurrently.');
  }

  private async readMetadata(client: PoolClient, tenant: TenantContext, assetId: string, lock: boolean): Promise<AssetMetadata | undefined> {
    const result = await client.query<AssetRow>(`SELECT id::TEXT AS id, object_key, file_name, mime_type,
      size_bytes, checksum_sha256, COALESCE(alt_text, '') AS alt_text, status, purge_started_at, created_at, updated_at
      FROM assets WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT AND storage_state='ready' ${lock ? 'FOR UPDATE' : ''}`,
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
    try {
      const file = await fs.open(await confinedObjectPath(this.root, objectKey), 'r');
      try {
        const info = await file.stat();
        if (!info.isFile() || info.size > MAX_ASSET_BYTES) throw new Error('Asset exceeds the configured content limit.');
        const content = Buffer.alloc(info.size);
        let offset = 0;
        while (offset < content.length) {
          const { bytesRead } = await file.read(content, offset, content.length - offset, offset);
          if (bytesRead === 0) throw new Error('Asset content changed during read.');
          offset += bytesRead;
        }
        const extra = await file.read(Buffer.alloc(1), 0, 1, offset);
        if (extra.bytesRead !== 0) throw new Error('Asset content changed during read.');
        return content;
      } finally { await file.close(); }
    } catch (error) {
      throw new AssetContentUnavailableError('Asset content is unavailable.', { cause: error });
    }
  }

  async openStream(objectKey: string, range?: { start: number; end: number }): Promise<NodeJS.ReadableStream> {
    let file: Awaited<ReturnType<typeof fs.open>> | undefined;
    try {
      file = await fs.open(await confinedObjectPath(this.root, objectKey), 'r');
      const info = await file.stat();
      if (!info.isFile() || info.size > MAX_ASSET_BYTES) throw new Error('Asset content is unavailable.');
      if (range && (range.start < 0 || range.end < range.start || range.end >= info.size)) throw new Error('Asset range is unavailable.');
      return file.createReadStream({ start: range?.start ?? 0, end: range?.end ?? Math.max(0, info.size - 1), autoClose: true, highWaterMark: ASSET_IO_CHUNK_BYTES });
    } catch (error) {
      await file?.close();
      throw new AssetContentUnavailableError('Asset content is unavailable.', { cause: error });
    }
  }

  async stat(objectKey: string): Promise<{ size: number }> {
    try {
      const info = await fs.stat(await confinedObjectPath(this.root, objectKey));
      if (!info.isFile() || info.size > MAX_ASSET_BYTES) throw new Error('Asset content is unavailable.');
      return { size: info.size };
    } catch (error) {
      throw new AssetContentUnavailableError('Asset content is unavailable.', { cause: error });
    }
  }

  async put(networkId: string, siteId: string, content: Buffer, objectKey = newAssetObjectKey(networkId, siteId), signal?: AbortSignal): Promise<{ object_key: string; size_bytes: number; checksum_sha256: string }> {
    if (!/^[1-9][0-9]*$/u.test(networkId) || !/^[1-9][0-9]*$/u.test(siteId)) throw new InvalidAssetInputError('Asset scope is invalid.');
    if (!Buffer.isBuffer(content) || content.byteLength === 0) throw new InvalidAssetInputError('The file is empty.');
    if (content.byteLength > MAX_ASSET_BYTES) throw new AssetTooLargeError('The file is too large.');
    signal?.throwIfAborted();
    if (!objectKey.startsWith(`${networkId}/${siteId}/`) || !CANONICAL_ASSET_OBJECT_KEY.test(objectKey)) throw new InvalidAssetInputError('Asset object scope is invalid.');
    await fs.mkdir(this.root, { recursive: true, mode: 0o750 });
    const resolved = await confinedObjectPath(this.root, objectKey);
    await fs.mkdir(path.dirname(resolved), { recursive: true, mode: 0o750 });
    await confinedObjectPath(this.root, objectKey);
    const temporary = `${resolved}.upload-${randomUUID()}`;
    const hash = createHash('sha256');
    try {
      const file = await fs.open(temporary, 'wx', 0o640);
      try {
        let offset = 0;
        while (offset < content.byteLength) {
          signal?.throwIfAborted();
          const chunk = Buffer.from(content.subarray(offset, offset + ASSET_IO_CHUNK_BYTES));
          let written = 0;
          while (written < chunk.length) {
            signal?.throwIfAborted();
            const result = await file.write(chunk, written, chunk.length - written, offset + written);
            if (result.bytesWritten < 1) throw new AssetContentUnavailableError('Asset storage could not complete the upload.');
            written += result.bytesWritten;
          }
          hash.update(chunk);
          offset += chunk.length;
        }
        await file.sync();
      } finally {
        await file.close();
      }
      signal?.throwIfAborted();
      // Link publishes the fully synced inode atomically and refuses to
      // replace an existing immutable object, including concurrent writers.
      await fs.link(temporary, resolved);
      await fs.rm(temporary, { force: true });
    } catch (error) {
      try { await fs.rm(temporary, { force: true }); } catch { /* Durable staged metadata and the recovery scan retain cleanup ownership. */ }
      throw error;
    }
    return { object_key: objectKey, size_bytes: content.byteLength, checksum_sha256: hash.digest('hex') };
  }

  async exists(objectKey: string): Promise<boolean> {
    try { await fs.access(await confinedObjectPath(this.root, objectKey)); return true; }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error; }
  }

  async remove(objectKey: string): Promise<void> {
    try { await fs.rm(await confinedObjectPath(this.root, objectKey), { force: true }); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }

  async verify(objectKey: string, size: number, checksum: string, signal?: AbortSignal): Promise<boolean> {
    signal?.throwIfAborted();
    let stream: NodeJS.ReadableStream;
    try { stream = await this.openStream(objectKey); } catch (error) {
      const cause = error instanceof Error ? error.cause : undefined;
      if (cause && typeof cause === 'object' && 'code' in cause && cause.code === 'ENOENT') return false;
      throw error;
    }
    const abort = () => { (stream as NodeJS.ReadableStream & { destroy(error?: Error): unknown }).destroy(signal?.reason instanceof Error ? signal.reason : new Error('Asset verification canceled.')); };
    signal?.addEventListener('abort', abort, { once: true });
    const hash = createHash('sha256');
    let bytes = 0;
    try {
      signal?.throwIfAborted();
      for await (const chunk of stream as AsyncIterable<Buffer>) { signal?.throwIfAborted(); bytes += chunk.byteLength; hash.update(chunk); }
      return bytes === size && hash.digest('hex') === checksum;
    } finally {
      signal?.removeEventListener('abort', abort);
      (stream as NodeJS.ReadableStream & { destroy(): unknown }).destroy();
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

  list(tenant: TenantContext, actor: AssetActor, input: AssetListInput): Promise<AssetPage> {
    requireActor(actor);
    const normalized = normalizeListInput(input);
    return this.runTransaction(transactionContext(tenant, actor), (client) => this.repository.list(client, tenant, normalized));
  }

  async content(tenant: TenantContext, assetId: string): Promise<{ asset: AssetMetadata; body: Buffer }> {
    if (!/^[1-9][0-9]*$/u.test(assetId)) throw new AssetNotFoundError('Asset was not found.');
    const asset = await this.runTransaction(transactionContext(tenant), (client) => this.repository.active(client, tenant, assetId, true));
    if (!asset) throw new AssetNotFoundError('Asset was not found.');
    const body = await this.objectStore.open(asset.object_key);
    if (body.byteLength !== asset.size_bytes || createHash('sha256').update(body).digest('hex') !== asset.checksum_sha256) {
      throw new AssetContentUnavailableError('Asset content is unavailable.');
    }
    return { asset, body };
  }

  async streamContent(
    tenant: TenantContext,
    assetId: string,
    range?: { start: number; end: number },
  ): Promise<{ asset: AssetMetadata; stream: NodeJS.ReadableStream; size: number; range?: { start: number; end: number } }> {
    if (!/^[1-9][0-9]*$/u.test(assetId)) throw new AssetNotFoundError('Asset was not found.');
    const asset = await this.runTransaction(transactionContext(tenant), (client) => this.repository.active(client, tenant, assetId, true));
    if (!asset) throw new AssetNotFoundError('Asset was not found.');
    if (range && (!Number.isSafeInteger(range.start) || !Number.isSafeInteger(range.end) || range.start < 0 || range.end < range.start || range.end >= asset.size_bytes)) {
      throw new AssetRangeNotSatisfiableError('Asset range is unavailable.');
    }
    if (this.objectStore.openStream) {
      if (this.objectStore.stat) {
        const info = await this.objectStore.stat(asset.object_key);
        if (info.size !== asset.size_bytes) throw new AssetContentUnavailableError('Asset content is unavailable.');
      }
      return { asset, stream: await this.objectStore.openStream(asset.object_key, range), size: asset.size_bytes, ...(range ? { range } : {}) };
    }
    const body = await this.content(tenant, assetId);
    const start = range?.start ?? 0;
    const end = range?.end ?? body.body.byteLength - 1;
    const chunk = new Uint8Array(body.body.subarray(start, end + 1));
    const stream = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(chunk); controller.close(); } });
    return { asset: body.asset, stream: stream as unknown as NodeJS.ReadableStream, size: body.body.byteLength, ...(range ? { range } : {}) };
  }
}

export class AdminAssetMutationService {
  private readonly repository: AssetMutationRepository;
  private readonly objectStore: AssetMutationObjectStore;
  private readonly runTransaction: TransactionRunner;
  private readonly configuration: AssetStorageConfiguration;
  constructor(repository: AssetMutationRepository = new AdminAssetRepository(),
    objectStore: AssetMutationObjectStore = new FileAssetObjectStore(), runTransaction: TransactionRunner = withTransaction,
    configuration = assetStorageConfiguration()) {
    if (!Number.isSafeInteger(configuration.operationTimeoutMs) || configuration.operationTimeoutMs < 1 || configuration.operationTimeoutMs > 30_000) throw new Error('Invalid asset operation deadline.');
    this.repository = repository; this.objectStore = objectStore; this.runTransaction = runTransaction;
    this.configuration = Object.freeze({ ...configuration });
  }

  list(tenant: TenantContext, actor: AssetActor, input: AssetListInput): Promise<AssetPage> {
    return new AdminAssetReadService(this.repository, this.objectStore, this.runTransaction).list(tenant, actor, input);
  }

  content(tenant: TenantContext, assetId: string): Promise<{ asset: AssetMetadata; body: Buffer }> {
    return new AdminAssetReadService(this.repository, this.objectStore, this.runTransaction).content(tenant, assetId);
  }

  streamContent(tenant: TenantContext, assetId: string, range?: { start: number; end: number }) {
    return new AdminAssetReadService(this.repository, this.objectStore, this.runTransaction).streamContent(tenant, assetId, range);
  }

  async upload(tenant: TenantContext, actor: AssetActor, input: AssetUploadInput): Promise<AssetMetadata> {
    requireActor(actor);
    const inspected = inspectUpload(input);
    // Reserve the canonical metadata before touching storage. A reboot or an
    // ambiguous COMMIT leaves recoverable intent rather than an orphan file;
    // compensation must never delete a successfully committed ready object.
    const objectKey = newAssetObjectKey(tenant.network_id, tenant.site_id);
    const metadata = { object_key: objectKey, size_bytes: inspected.content.byteLength,
      checksum_sha256: createHash('sha256').update(inspected.content).digest('hex'), mime_type: inspected.mime_type };
    const reserved = await this.runTransaction(transactionContext(tenant, actor), (client) => this.repository.create(client, tenant, actor, inspected, metadata));
    let stored: Awaited<ReturnType<AssetMutationObjectStore['put']>>;
    try {
      stored = await withTimeout(this.objectStore.put(tenant.network_id, tenant.site_id, inspected.content, objectKey,
        AbortSignal.timeout(this.configuration.operationTimeoutMs)), this.configuration.operationTimeoutMs);
    } catch (error) { throw new AssetContentUnavailableError('Asset storage could not complete the upload.', { cause: error }); }
    if (stored.object_key !== objectKey || stored.size_bytes !== metadata.size_bytes || stored.checksum_sha256 !== metadata.checksum_sha256) {
      throw new AssetContentUnavailableError('Stored upload integrity is unavailable.');
    }
    return this.runTransaction(transactionContext(tenant, actor), (client) => this.repository.finalizeUpload(client, tenant, reserved.id, objectKey));
  }

  async updateMetadata(tenant: TenantContext, actor: AssetActor, assetId: string, input: AssetMetadataInput): Promise<AssetMetadata> {
    requireActor(actor); requireId(assetId); validateRevision(input.revision);
    const current = await this.runTransaction(transactionContext(tenant, actor), (client) => this.repository.get(client, tenant, assetId));
    if (!current) throw new AssetNotFoundError('Asset was not found.');
    const fileName = normalizeFileName(input.file_name, current.mime_type);
    const altText = normalizeAltText(input.alt_text, current.kind);
    return this.runTransaction(transactionContext(tenant, actor), (client) => this.repository.updateMetadata(client, tenant, assetId, {
      file_name: fileName, alt_text: altText, revision: input.revision,
    }));
  }

  async changeState(tenant: TenantContext, actor: AssetActor, input: AssetStateInput): Promise<{ updated: number }> {
    requireActor(actor);
    if (!input || !['active', 'deleted'].includes(input.status) || !Array.isArray(input.items) || input.items.length === 0 || input.items.length > 100) throw new InvalidAssetInputError('Asset state input is invalid.');
    const seen = new Set<string>();
    for (const item of input.items) { requireId(item.id); validateRevision(item.revision); if (seen.has(item.id)) throw new InvalidAssetInputError('Asset state input is invalid.'); seen.add(item.id); }
    return this.runTransaction(transactionContext(tenant, actor), (client) => this.repository.changeState(client, tenant, input, async (items) => {
      if (input.status === 'active') for (const item of items) {
        const valid = this.objectStore.verify ? await this.objectStore.verify(item.object_key, item.size_bytes, item.checksum_sha256)
          : await this.objectStore.open(item.object_key).then((body) => body.byteLength === item.size_bytes
            && createHash('sha256').update(body).digest('hex') === item.checksum_sha256);
        if (!valid) throw new AssetStateConflictError('Asset content is unavailable.');
      }
    }));
  }

  async delete(tenant: TenantContext, actor: AssetActor, assetId: string, revision: string): Promise<void> {
    requireActor(actor); requireId(assetId); validateRevision(revision);
    const claimed = await this.runTransaction(transactionContext(tenant, actor), (client) => this.repository.beginPurge(client, tenant, assetId, revision));
    try {
      await withTimeout(this.objectStore.remove(claimed.object_key), this.configuration.operationTimeoutMs);
    } catch (error) {
      throw new AssetContentUnavailableError('Asset content could not be removed.', { cause: error });
    }
    await this.runTransaction(transactionContext(tenant, actor), (client) => this.repository.completePurge(client, tenant, assetId, claimed.object_key));
  }
}

function normalizeListInput(input: AssetListInput): AssetListInput {
  if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > MAXIMUM_PAGE_SIZE) throw new Error('Asset page limit is invalid.');
  if (!Number.isSafeInteger(input.offset) || input.offset < 0) throw new Error('Asset page offset is invalid.');
  if (input.kind !== undefined && !['all', 'image', 'video', 'file'].includes(input.kind)) throw new Error('Asset kind is invalid.');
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

function assetFromRow(row: AssetRow): AssetMetadata {
  const kind = assetKindForMimeType(row.mime_type);
  const sizeBytes = assetSizeFromDatabase(row.size_bytes);
  const value = {
    id: row.id, file_name: row.file_name, mime_type: row.mime_type, kind,
    size_bytes: sizeBytes, alt_text: row.alt_text, status: row.status, checksum_sha256: row.checksum_sha256,
    content_url: `/api/v1/assets/${row.id}/content`, revision: revision({ ...row, size_bytes: sizeBytes }),
    purge_started_at: row.purge_started_at === null ? null : asDate(row.purge_started_at),
    created_at: asDate(row.created_at), updated_at: asDate(row.updated_at),
    object_key: row.object_key,
  } as AssetMetadata;
  return value;
}

function assetSizeFromDatabase(raw: string | number): number {
  if (typeof raw !== 'number' && (typeof raw !== 'string' || !/^[1-9][0-9]*$/u.test(raw))) {
    throw new AssetContentUnavailableError('Asset content is unavailable.');
  }
  const size = Number(raw);
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_ASSET_BYTES) {
    throw new AssetContentUnavailableError('Asset content is unavailable.');
  }
  return size;
}

export function publicAsset(item: AssetMetadata): AssetPage['items'][number] {
  const { checksum_sha256: _checksum, object_key: _objectKey, purge_started_at: _purgeStartedAt, ...publicValue } = item;
  return publicValue;
}

function asDate(value: Date): string {
  const result = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(result.valueOf())) throw new Error('Asset timestamp is invalid.');
  return result.toISOString();
}

function revision(row: AssetRow): string {
  return createHash('sha256').update(JSON.stringify({ id: row.id, file_name: row.file_name, mime_type: row.mime_type,
    size_bytes: row.size_bytes, checksum_sha256: row.checksum_sha256, alt_text: row.alt_text, status: row.status,
    created_at: asDate(row.created_at), updated_at: asDate(row.updated_at) })).digest('base64url');
}

function safeObjectPath(root: string, key: string): string {
  if (!key || key.includes('\0') || path.isAbsolute(key)) throw new AssetContentUnavailableError('Asset content is unavailable.');
  const resolved = path.resolve(root, key);
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) throw new AssetContentUnavailableError('Asset content is unavailable.');
  return resolved;
}

export const CANONICAL_ASSET_OBJECT_KEY = /^[1-9][0-9]*\/[1-9][0-9]*\/[0-9]{4}\/(?:0[1-9]|1[0-2])\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

export function newAssetObjectKey(networkId: string, siteId: string, now = new Date()): string {
  if (!/^[1-9][0-9]*$/u.test(networkId) || !/^[1-9][0-9]*$/u.test(siteId)) throw new InvalidAssetInputError('Asset scope is invalid.');
  return `${networkId}/${siteId}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}`;
}

/** Storage children must not redirect reads, writes or deletion outside the configured root. */
async function confinedObjectPath(root: string, key: string): Promise<string> {
  const resolved = safeObjectPath(root, key);
  const relative = path.relative(root, resolved);
  let current = root;
  for (const part of relative.split(path.sep)) {
    if (!part || part === '.') continue;
    current = path.join(current, part);
    try {
      if ((await fs.lstat(current)).isSymbolicLink()) throw new AssetContentUnavailableError('Asset content is unavailable.');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  return resolved;
}


export async function withTimeout<T>(operation: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('Asset storage operation timed out.'), { code: 'asset_operation_timeout' })), timeoutMs);
    timer.unref();
  });
  try {
    return await Promise.race([operation, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const ALLOWED_TYPES: Readonly<Record<string, string>> = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp',
  '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.pdf': 'application/pdf', '.txt': 'text/plain', '.md': 'text/plain', '.csv': 'text/csv', '.zip': 'application/zip',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

type InspectedUpload = AssetUploadInput & { mime_type: string };

export function inspectUpload(input: AssetUploadInput): InspectedUpload {
  if (!input || typeof input.file_name !== 'string' || typeof input.declared_type !== 'string' || typeof input.alt_text !== 'string') throw new InvalidAssetInputError('Upload fields are invalid.');
  const fileName = input.file_name.trim();
  if (!fileName || fileName.length > 255 || /[\u0000-\u001f\u007f]/u.test(fileName) || /[/\\]/u.test(fileName) || fileName === '.' || fileName === '..' || fileName.startsWith('.')) throw new InvalidAssetInputError('File name is invalid.');
  const expected = ALLOWED_TYPES[extension(fileName)];
  if (!expected) throw new UnsupportedAssetError('File type is not supported.');
  if (!Buffer.isBuffer(input.content) || input.content.byteLength === 0) throw new InvalidAssetInputError('The file is empty.');
  const kind = assetKindForMimeType(expected);
  const maximumBytes = kind === 'video' ? MAX_VIDEO_ASSET_BYTES : MAX_FILE_ASSET_BYTES;
  if (input.content.byteLength > maximumBytes) throw new AssetTooLargeError('The file is too large.');
  const declared = input.declared_type.trim().toLowerCase().split(';', 1)[0] ?? '';
  if (declared && declared !== expected && declared !== 'application/octet-stream' && !(expected === 'text/plain' && declared.startsWith('text/'))) throw new UnsupportedAssetError('Declared file type does not match the file.');
  if (!matchesSignature(input.content, expected)) throw new UnsupportedAssetError('File content does not match its type.');
  const altText = normalizeAltText(input.alt_text, kind);
  return { file_name: fileName, declared_type: input.declared_type, alt_text: altText, content: input.content, mime_type: expected };
}

function normalizeFileName(value: string, mimeType: string): string {
  if (typeof value !== 'string' || typeof mimeType !== 'string') throw new InvalidAssetInputError('File name is invalid.');
  const fileName = value.trim();
  if (!fileName || fileName.length > 255 || /[\u0000-\u001f\u007f]/u.test(fileName) || /[/\\]/u.test(fileName) || fileName === '.' || fileName === '..' || fileName.startsWith('.')) throw new InvalidAssetInputError('File name is invalid.');
  if (ALLOWED_TYPES[extension(fileName)] !== mimeType) throw new UnsupportedAssetError('File type does not match the stored media type.');
  return fileName;
}

function normalizeAltText(value: string, kind: AssetKind): string {
  if (typeof value !== 'string') throw new InvalidAssetInputError('Alternative text is invalid.');
  const altText = value.trim();
  if (altText.length > 500 || /[\u0000-\u001f\u007f]/u.test(altText) || (kind !== 'image' && altText !== '')) throw new InvalidAssetInputError('Alternative text is invalid.');
  return altText;
}

function extension(fileName: string): string { const dot = fileName.lastIndexOf('.'); return dot < 0 ? '' : fileName.slice(dot).toLowerCase(); }

function matchesSignature(content: Buffer, expected: string): boolean {
  if (expected === 'image/jpeg') return content[0] === 0xff && content[1] === 0xd8 && content[2] === 0xff;
  if (expected === 'image/png') return content.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (expected === 'image/gif') return content.subarray(0, 6).toString('ascii') === 'GIF87a' || content.subarray(0, 6).toString('ascii') === 'GIF89a';
  if (expected === 'image/webp') return content.subarray(0, 4).toString('ascii') === 'RIFF' && content.subarray(8, 12).toString('ascii') === 'WEBP';
  if (expected === 'video/mp4') {
    if (content.byteLength < 16 || content.subarray(4, 8).toString('ascii') !== 'ftyp') return false;
    const firstBoxSize = content.readUInt32BE(0);
    return firstBoxSize >= 16 && firstBoxSize <= content.byteLength;
  }
  if (expected === 'video/webm') {
    return content.byteLength >= 12
      && content.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
      && content.subarray(0, Math.min(content.byteLength, 4_096)).includes(Buffer.from('webm'));
  }
  if (expected === 'application/pdf') return content.subarray(0, 5).toString('ascii') === '%PDF-';
  if (expected === 'application/zip' || expected.includes('openxmlformats')) return content[0] === 0x50 && content[1] === 0x4b;
  if (content.subarray(0, 512).includes(0)) return false;
  try { new TextDecoder('utf-8', { fatal: true }).decode(content); return true; } catch { return false; }
}

function requireId(value: string): void { if (typeof value !== 'string' || !/^[1-9][0-9]*$/u.test(value)) throw new InvalidAssetInputError('Asset identifier is invalid.'); }
function validateRevision(value: string): void { if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{43}$/u.test(value)) throw new InvalidAssetInputError('Asset revision is invalid.'); }

export function assetKindForMimeType(mimeType: string): AssetKind {
  const normalized = mimeType.toLowerCase();
  if (normalized.startsWith('image/')) return 'image';
  if (normalized === 'video/mp4' || normalized === 'video/webm') return 'video';
  return 'file';
}
