import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../../core/tenancy/resolver.ts';

export type ProfileConnectionStatus = 'pending' | 'accepted' | 'declined' | 'removed';
export type ProfileConnectionRow = {
  id: string;
  network_id: string;
  requester_user_id: string;
  addressee_user_id: string;
  requester_display_name: string;
  addressee_display_name: string;
  status: ProfileConnectionStatus;
  updated_at: Date;
};

export class PostgreSQLProfileConnectionRepository {
  async list(
    client: PoolClient,
    tenant: TenantContext,
    userId: string,
    input: { status?: ProfileConnectionStatus; limit: number; offset: number },
  ): Promise<{ rows: readonly ProfileConnectionRow[]; total: number }> {
    const params = [tenant.network_id, userId, input.status ?? ''];
    const where = `connection.network_id = $1::BIGINT
      AND (connection.requester_user_id = $2::BIGINT OR connection.addressee_user_id = $2::BIGINT)
      AND ($3 = '' OR connection.status = $3)`;
    const count = await client.query<{ total: string }>(`SELECT COUNT(*)::TEXT AS total FROM profile_connections connection WHERE ${where}`, params);
    const result = await client.query<ProfileConnectionRow>(`
      SELECT connection.id::TEXT AS id, connection.network_id::TEXT AS network_id,
             connection.requester_user_id::TEXT AS requester_user_id,
             connection.addressee_user_id::TEXT AS addressee_user_id,
             requester.display_name AS requester_display_name,
             addressee.display_name AS addressee_display_name,
             connection.status, connection.updated_at
      FROM profile_connections connection
      JOIN users requester ON requester.id = connection.requester_user_id
      JOIN users addressee ON addressee.id = connection.addressee_user_id
      WHERE ${where}
      ORDER BY connection.updated_at DESC, connection.id DESC
      LIMIT $4 OFFSET $5
    `, [...params, input.limit, input.offset]);
    const total = Number.parseInt(count.rows[0]?.total ?? '0', 10);
    if (!Number.isSafeInteger(total) || total < 0) throw new Error('Profile connection count is invalid.');
    return { rows: Object.freeze([...result.rows]), total };
  }

  async request(client: PoolClient, tenant: TenantContext, requesterUserId: string, addresseeUserId: string, requestKeyHash: string): Promise<ProfileConnectionRow> {
    await requireActiveMember(client, tenant.network_id, requesterUserId);
    await requireActiveMember(client, tenant.network_id, addresseeUserId);
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      `profile-connection:${tenant.network_id}:${[requesterUserId, addresseeUserId].sort(compareIds).join(':')}`,
    ]);
    const replay = await client.query<{ id: string }>(`
      SELECT id::TEXT AS id
      FROM profile_connections
      WHERE network_id = $1::BIGINT AND requester_user_id = $2::BIGINT
        AND addressee_user_id = $3::BIGINT AND request_key_hash = $4
      LIMIT 1
    `, [tenant.network_id, requesterUserId, addresseeUserId, requestKeyHash]);
    if (replay.rows[0]) return this.getById(client, tenant, replay.rows[0].id);
    const existing = await client.query<{ id: string; status: ProfileConnectionStatus; request_key_hash: string | null }>(`
      SELECT id::TEXT AS id, status, request_key_hash
      FROM profile_connections
      WHERE network_id = $1::BIGINT AND pair_low_user_id = LEAST($2::BIGINT, $3::BIGINT)
        AND pair_high_user_id = GREATEST($2::BIGINT, $3::BIGINT)
        AND status IN ('pending', 'accepted')
      FOR UPDATE
    `, [tenant.network_id, requesterUserId, addresseeUserId]);
    const current = existing.rows[0];
    if (current) {
      if (current.request_key_hash !== requestKeyHash) throw new ProfileConnectionConflictError();
      return this.getById(client, tenant, current.id);
    }
    const inserted = await client.query<{ id: string }>(`
      INSERT INTO profile_connections (network_id, requester_user_id, addressee_user_id, request_key_hash)
      VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, $4)
      RETURNING id::TEXT AS id
    `, [tenant.network_id, requesterUserId, addresseeUserId, requestKeyHash]);
    return this.getById(client, tenant, inserted.rows[0]?.id ?? '');
  }

  async update(client: PoolClient, tenant: TenantContext, actorUserId: string, memberId: string, status: Exclude<ProfileConnectionStatus, 'pending' | 'removed'>, revision: string): Promise<ProfileConnectionRow> {
    const current = await this.findPair(client, tenant, actorUserId, memberId);
    if (!current || current.status !== 'pending') throw new ProfileConnectionNotFoundError();
    if (current.addressee_user_id !== actorUserId) throw new ProfileConnectionForbiddenError();
    if (connectionRevision(current) !== revision) throw new ProfileConnectionConflictError();
    await client.query(`UPDATE profile_connections SET status = $4, responded_at = NOW() WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND addressee_user_id = $3::BIGINT`, [current.id, tenant.network_id, actorUserId, status]);
    return this.getById(client, tenant, current.id);
  }

  async remove(client: PoolClient, tenant: TenantContext, actorUserId: string, memberId: string, revision: string): Promise<ProfileConnectionRow> {
    const current = await this.findPair(client, tenant, actorUserId, memberId);
    if (!current || current.status !== 'accepted') throw new ProfileConnectionNotFoundError();
    if (current.requester_user_id !== actorUserId && current.addressee_user_id !== actorUserId) throw new ProfileConnectionForbiddenError();
    if (connectionRevision(current) !== revision) throw new ProfileConnectionConflictError();
    await client.query(`UPDATE profile_connections SET status = 'removed', responded_at = NOW() WHERE id = $1::BIGINT AND network_id = $2::BIGINT`, [current.id, tenant.network_id]);
    return this.getById(client, tenant, current.id);
  }

  private async findPair(client: PoolClient, tenant: TenantContext, first: string, second: string): Promise<ProfileConnectionRow | undefined> {
    const result = await client.query<ProfileConnectionRow>(`
      SELECT connection.id::TEXT AS id, connection.network_id::TEXT AS network_id,
             connection.requester_user_id::TEXT AS requester_user_id,
             connection.addressee_user_id::TEXT AS addressee_user_id,
             requester.display_name AS requester_display_name,
             addressee.display_name AS addressee_display_name,
             connection.status, connection.updated_at
      FROM profile_connections connection
      JOIN users requester ON requester.id = connection.requester_user_id
      JOIN users addressee ON addressee.id = connection.addressee_user_id
      WHERE connection.network_id = $1::BIGINT
        AND connection.pair_low_user_id = LEAST($2::BIGINT, $3::BIGINT)
        AND connection.pair_high_user_id = GREATEST($2::BIGINT, $3::BIGINT)
      ORDER BY connection.id DESC LIMIT 1
      FOR UPDATE OF connection
    `, [tenant.network_id, first, second]);
    return result.rows[0];
  }

  private async getById(client: PoolClient, tenant: TenantContext, id: string): Promise<ProfileConnectionRow> {
    const result = await client.query<ProfileConnectionRow>(`
      SELECT connection.id::TEXT AS id, connection.network_id::TEXT AS network_id,
             connection.requester_user_id::TEXT AS requester_user_id,
             connection.addressee_user_id::TEXT AS addressee_user_id,
             requester.display_name AS requester_display_name,
             addressee.display_name AS addressee_display_name,
             connection.status, connection.updated_at
      FROM profile_connections connection
      JOIN users requester ON requester.id = connection.requester_user_id
      JOIN users addressee ON addressee.id = connection.addressee_user_id
      WHERE connection.network_id = $1::BIGINT AND connection.id = $2::BIGINT
      LIMIT 1
    `, [tenant.network_id, id]);
    const row = result.rows[0];
    if (!row) throw new ProfileConnectionNotFoundError();
    return row;
  }
}

export class ProfileConnectionConflictError extends Error {}
export class ProfileConnectionForbiddenError extends Error {}
export class ProfileConnectionNotFoundError extends Error {}

export function connectionRevision(row: Pick<ProfileConnectionRow, 'id' | 'status' | 'updated_at'>): string {
  return createHash('sha256').update(JSON.stringify([row.id, row.status, row.updated_at.toISOString()])).digest('base64url');
}

async function requireActiveMember(client: PoolClient, networkId: string, userId: string): Promise<void> {
  const result = await client.query(`SELECT 1 FROM effective_network_membership($1::BIGINT, $2::BIGINT) membership WHERE membership.membership_status = 'active' LIMIT 1`, [networkId, userId]);
  if (!result.rows[0]) throw new ProfileConnectionNotFoundError();
}

export function requestKeyHash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function compareIds(first: string, second: string): number {
  const left = BigInt(first);
  const right = BigInt(second);
  return left < right ? -1 : left > right ? 1 : 0;
}
