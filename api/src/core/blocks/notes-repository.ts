import { randomBytes, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import { parseDatabaseCount } from '../pagination.ts';
import { blockAuthoringCreation } from './patterns-commands.ts';
import { validateBlockNoteInput } from './notes-validation.ts';
import { BlockNoteNotFoundError, BlockNoteConflictError, BlockNoteCapacityError,
  type BlockAuthoringNote, type BlockAuthoringNotePage, type BlockNoteRepository, type CreateBlockNoteInput, type UpdateBlockNoteInput } from './notes-types.ts';

type Row = Omit<BlockAuthoringNote, 'created_at' | 'updated_at'> & { created_at: Date; updated_at: Date };
const select = `SELECT note.id::TEXT,note.post_id::TEXT,note.client_id,note.author_user_id::TEXT,COALESCE(account.display_name,'') AS author_display_name,
  note.body,note.reply_to::TEXT,note.resolved,note.revision,note.created_at,note.updated_at FROM block_note AS note LEFT JOIN users AS account ON account.id=note.author_user_id`;
function note(row: Row): BlockAuthoringNote {
  try { validateBlockNoteInput({ revision: row.revision, body: row.body, resolved: row.resolved }, false); }
  catch { throw new Error('Stored authoring note is invalid; repair or remove the affected note.'); }
  return { ...row, created_at: row.created_at.toISOString(), updated_at: row.updated_at.toISOString() };
}
export class PostgresBlockNoteRepository implements BlockNoteRepository {
  async list(client: PoolClient, tenant: TenantContext, postId: string, clientId: string | undefined, limit: number, offset: number): Promise<BlockAuthoringNotePage> {
    const scope = [tenant.network_id, tenant.site_id, postId, clientId ?? null];
    const rows = await client.query<Row>(`${select} WHERE note.network_id=$1::BIGINT AND note.site_id=$2::BIGINT AND note.post_id=$3::BIGINT AND ($4::TEXT IS NULL OR note.client_id=$4)
      ORDER BY note.created_at,note.id LIMIT $5 OFFSET $6`, [...scope, limit, offset]);
    const total = (await client.query<{ total: string }>('SELECT COUNT(*)::TEXT AS total FROM block_note WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND post_id=$3::BIGINT AND ($4::TEXT IS NULL OR client_id=$4)', scope)).rows[0]?.total ?? '0';
    return { items: rows.rows.map(note), page: { limit, offset, total: parseDatabaseCount(total) } };
  }
  async get(client: PoolClient, tenant: TenantContext, postId: string, id: string, lock = false): Promise<BlockAuthoringNote | undefined> {
    const row = (await client.query<Row>(`${select} WHERE note.network_id=$1::BIGINT AND note.site_id=$2::BIGINT AND note.post_id=$3::BIGINT AND note.id=$4::UUID${lock ? ' FOR UPDATE OF note' : ''}`, [tenant.network_id, tenant.site_id, postId, id])).rows[0];
    return row ? note(row) : undefined;
  }
  async create(client: PoolClient, tenant: TenantContext, postId: string, userId: string, input: CreateBlockNoteInput, admit?: () => Promise<void>): Promise<BlockAuthoringNote> {
    const id = await blockAuthoringCreation(client, tenant, userId, 'note', input.command_key, { post_id: postId, ...input }, async () => {
      const identity = randomUUID();
      await admit?.();
      try { await client.query(`INSERT INTO block_note(id,network_id,site_id,post_id,client_id,author_user_id,body,reply_to,revision)
        VALUES($1::UUID,$2::BIGINT,$3::BIGINT,$4::BIGINT,$5,$6::BIGINT,$7,$8::UUID,$9)`,
      [identity, tenant.network_id, tenant.site_id, postId, input.client_id, userId, input.body, input.reply_to, randomBytes(32).toString('base64url')]); }
      catch (error) { const failure = error as { code?: string; constraint?: string };
        if (failure.code === 'P0001' && failure.constraint === 'block_note_capacity') throw new BlockNoteCapacityError('Remove an unused note before adding another.');
        if (failure.constraint === 'block_note_thread') throw new BlockNoteConflictError('This thread was resolved or removed. Reload notes.');
        throw error;
      }
      return identity;
    });
    const saved = await this.get(client, tenant, postId, id); if (!saved) throw new BlockNoteNotFoundError('The created note was removed.'); return saved;
  }
  async update(client: PoolClient, tenant: TenantContext, postId: string, id: string, input: UpdateBlockNoteInput): Promise<BlockAuthoringNote> {
    const current = await this.get(client, tenant, postId, id, true); if (!current) throw new BlockNoteNotFoundError();
    if (current.body === input.body && current.resolved === input.resolved) return current;
    if (current.revision !== input.revision) throw new BlockNoteConflictError('This note changed. Reload before saving.');
    if (current.reply_to && current.resolved !== input.resolved) throw new BlockNoteConflictError('Resolve the root thread instead of an individual reply.');
    await client.query(`UPDATE block_note SET body=$5,resolved=$6,revision=$7,updated_at=clock_timestamp()
      WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND post_id=$3::BIGINT AND id=$4::UUID`, [tenant.network_id, tenant.site_id, postId, id, input.body, input.resolved, randomBytes(32).toString('base64url')]);
    return (await this.get(client, tenant, postId, id))!;
  }
  async remove(client: PoolClient, tenant: TenantContext, postId: string, id: string, revision: string): Promise<boolean> {
    const current = await this.get(client, tenant, postId, id, true); if (!current) return false;
    if (current.revision !== revision) throw new BlockNoteConflictError('This note changed. Reload before deleting.');
    return (await client.query('DELETE FROM block_note WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND post_id=$3::BIGINT AND id=$4::UUID RETURNING id', [tenant.network_id, tenant.site_id, postId, id])).rowCount === 1;
  }
}
