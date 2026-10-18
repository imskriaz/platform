import { randomBytes, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import { parseDatabaseCount } from '../pagination.ts';
import { blockAuthoringCreation } from './patterns-commands.ts';
import { validateBlockPatternInput, validateBlockPatternSummary } from './patterns-validation.ts';
import { sameBlocks } from './repository.ts';
import { BLOCK_PATTERN_LIMITS, BlockPatternConflictError, BlockPatternNotFoundError, BlockPatternCapacityError, BlockPatternReferencedError,
  type BlockPattern, type BlockPatternPage, type BlockPatternRepository, type CreateBlockPatternInput, type UpdateBlockPatternInput } from './patterns-types.ts';

type Row = Omit<BlockPattern, 'created_at' | 'updated_at'> & { created_at: Date; updated_at: Date; total?: string };
const select = `SELECT pattern.id::TEXT,pattern.translation_group_id::TEXT,pattern.locale,pattern.name,pattern.description,pattern.mode,
  pattern.revision,pattern.published_revision,current.blocks,published.blocks AS published_blocks,pattern.created_at,pattern.updated_at
  FROM block_pattern AS pattern JOIN block_pattern_revision AS current ON current.network_id=pattern.network_id AND current.site_id=pattern.site_id AND current.pattern_id=pattern.id AND current.revision=pattern.revision
  LEFT JOIN block_pattern_revision AS published ON published.network_id=pattern.network_id AND published.site_id=pattern.site_id AND published.pattern_id=pattern.id AND published.revision=pattern.published_revision`;
function pattern(row: Row): BlockPattern {
  try {
    validateBlockPatternInput({ revision: row.revision, locale: row.locale, name: row.name, description: row.description, mode: row.mode, blocks: row.blocks }, false);
    if (row.published_blocks !== null) validateBlockPatternInput({ revision: row.published_revision, locale: row.locale, name: row.name, description: row.description, mode: row.mode, blocks: row.published_blocks }, false);
  } catch { throw new Error('Stored block pattern is invalid; restore a validated pattern revision.'); }
  return { id: row.id, translation_group_id: row.translation_group_id, locale: row.locale, name: row.name, description: row.description, mode: row.mode,
    revision: row.revision, published_revision: row.published_revision, blocks: row.blocks, published_blocks: row.published_blocks,
    created_at: row.created_at.toISOString(), updated_at: row.updated_at.toISOString() };
}
export class PostgresBlockPatternRepository implements BlockPatternRepository {
  async list(client: PoolClient, tenant: TenantContext, locale: string, limit: number, offset: number): Promise<BlockPatternPage> {
    const rows = await client.query<Omit<Row, 'blocks' | 'published_blocks'>>(`SELECT pattern.id::TEXT,pattern.translation_group_id::TEXT,pattern.locale,pattern.name,pattern.description,pattern.mode,
      pattern.revision,pattern.published_revision,pattern.created_at,pattern.updated_at FROM block_pattern AS pattern
      WHERE pattern.network_id=$1::BIGINT AND pattern.site_id=$2::BIGINT AND pattern.locale=$3
      ORDER BY pattern.updated_at DESC,pattern.id LIMIT $4 OFFSET $5`, [tenant.network_id, tenant.site_id, locale, limit, offset]);
    const count = (await client.query<{ total: string }>('SELECT COUNT(*)::TEXT AS total FROM block_pattern WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND locale=$3', [tenant.network_id, tenant.site_id, locale])).rows[0];
    return { items: rows.rows.map(row => {
      const summary = { ...row, created_at: row.created_at.toISOString(), updated_at: row.updated_at.toISOString() };
      try { validateBlockPatternSummary(summary); } catch { throw new Error('Stored pattern summary is invalid; repair the affected pattern.'); }
      return summary;
    }), page: { limit, offset, total: parseDatabaseCount(count?.total ?? '0') } };
  }
  async get(client: PoolClient, tenant: TenantContext, id: string, lock = false): Promise<BlockPattern | undefined> {
    const row = (await client.query<Row>(`${select} WHERE pattern.network_id=$1::BIGINT AND pattern.site_id=$2::BIGINT AND pattern.id=$3::UUID${lock ? ' FOR UPDATE OF pattern' : ''}`, [tenant.network_id, tenant.site_id, id])).rows[0];
    return row ? pattern(row) : undefined;
  }
  async create(client: PoolClient, tenant: TenantContext, userId: string, input: CreateBlockPatternInput, admit?: () => Promise<void>): Promise<BlockPattern> {
    const id = await blockAuthoringCreation(client, tenant, userId, 'pattern', input.command_key, input, async () => {
      const identity = randomUUID(), revision = revisionToken();
      await admit?.();
      if (input.translation_group_id && !(await client.query('SELECT 1 FROM block_pattern WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND translation_group_id=$3::UUID FOR SHARE', [tenant.network_id, tenant.site_id, input.translation_group_id])).rowCount) throw new BlockPatternNotFoundError('The translation group is unavailable.');
      try {
        await client.query(`INSERT INTO block_pattern(id,network_id,site_id,creator_user_id,updater_user_id,translation_group_id,locale,name,description,mode,revision)
          VALUES($1::UUID,$2::BIGINT,$3::BIGINT,$4::BIGINT,$4::BIGINT,$5::UUID,$6,$7,$8,$9,$10)`, [identity, tenant.network_id, tenant.site_id, userId, input.translation_group_id ?? identity, input.locale, input.name, input.description, input.mode, revision]);
        await this.writeRevision(client, tenant, identity, revision, input.blocks);
      } catch (error) { throw mapError(error); }
      return identity;
    });
    const saved = await this.get(client, tenant, id);
    if (!saved) throw new BlockPatternNotFoundError('The created pattern was removed.');
    return saved;
  }
  async update(client: PoolClient, tenant: TenantContext, userId: string, id: string, input: UpdateBlockPatternInput): Promise<BlockPattern> {
    const current = await this.required(client, tenant, id);
    const equal = current.locale === input.locale && current.name === input.name && current.description === input.description && current.mode === input.mode && sameBlocks(current.blocks, input.blocks);
    if (equal) return current;
    if (current.revision !== input.revision || current.locale !== input.locale || current.published_revision && current.mode !== input.mode) throw new BlockPatternConflictError('The pattern changed. Reload before saving.');
    const revision = revisionToken();
    await client.query(`UPDATE block_pattern SET updater_user_id=$4::BIGINT,name=$5,description=$6,mode=$7,revision=$8,updated_at=clock_timestamp()
      WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND id=$3::UUID`, [tenant.network_id, tenant.site_id, id, userId, input.name, input.description, input.mode, revision]);
    await this.writeRevision(client, tenant, id, revision, input.blocks);
    return (await this.get(client, tenant, id))!;
  }
  async publish(client: PoolClient, tenant: TenantContext, userId: string, id: string, revision: string): Promise<BlockPattern> {
    const current = await this.required(client, tenant, id);
    if (current.revision !== revision) throw new BlockPatternConflictError('The pattern changed. Reload before publishing.');
    if (current.published_revision === revision) return current;
    await client.query(`UPDATE block_pattern SET published_revision=revision,updater_user_id=$4::BIGINT,updated_at=clock_timestamp()
      WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND id=$3::UUID`, [tenant.network_id, tenant.site_id, id, userId]);
    return (await this.get(client, tenant, id))!;
  }
  async remove(client: PoolClient, tenant: TenantContext, id: string, revision: string): Promise<boolean> {
    const current = await this.get(client, tenant, id, true);
    if (!current) return false;
    if (current.revision !== revision) throw new BlockPatternConflictError('The pattern changed. Reload before deleting.');
    const referenced = await client.query(`SELECT 1 FROM page_block WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND pattern_id=$3::UUID
      UNION ALL SELECT 1 FROM post_autosave WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND jsonb_path_exists(snapshot,'$.blocks.blocks[*] ? (@.block_type == "core.pattern" && @.content.pattern_id == $id)',jsonb_build_object('id',$3::TEXT)) LIMIT 1`, [tenant.network_id, tenant.site_id, id]);
    if (referenced.rowCount) throw new BlockPatternReferencedError('Detach this pattern from Pages and autosaves before deleting it.');
    try { return (await client.query('DELETE FROM block_pattern WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND id=$3::UUID RETURNING id', [tenant.network_id, tenant.site_id, id])).rowCount === 1; }
    catch (error) { throw mapError(error); }
  }
  private async required(client: PoolClient, tenant: TenantContext, id: string): Promise<BlockPattern> {
    const value = await this.get(client, tenant, id, true); if (!value) throw new BlockPatternNotFoundError(); return value;
  }
  private async writeRevision(client: PoolClient, tenant: TenantContext, id: string, revision: string, blocks: BlockPattern['blocks']): Promise<void> {
    if (Buffer.byteLength(JSON.stringify(blocks)) > BLOCK_PATTERN_LIMITS.bytes) throw new BlockPatternCapacityError();
    await client.query('INSERT INTO block_pattern_revision(network_id,site_id,pattern_id,revision,blocks) VALUES($1::BIGINT,$2::BIGINT,$3::UUID,$4,$5::JSONB)', [tenant.network_id, tenant.site_id, id, revision, JSON.stringify(blocks)]);
  }
}
function revisionToken(): string { return randomBytes(32).toString('base64url'); }
function mapError(error: unknown): unknown {
  const failure = error as { code?: string; constraint?: string };
  if (failure.code === 'P0001' && failure.constraint === 'block_pattern_capacity') return new BlockPatternCapacityError();
  if (failure.code === '23505') return new BlockPatternConflictError('This pattern language already exists.');
  if (failure.code === '23503') return new BlockPatternReferencedError('The pattern has a live reference.');
  return error;
}
