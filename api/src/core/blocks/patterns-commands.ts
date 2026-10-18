import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import { postCommandExpiry, postCreationCommandPolicy } from '@platform/api-client/post-creation-command';
import { BlockPatternCapacityError, BlockPatternConflictError } from './patterns-types.ts';

export function blockAuthoringHash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value, (_key, item: unknown) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : item)).digest('hex');
}
export async function blockAuthoringCreation(client: PoolClient, tenant: TenantContext, userId: string, kind: 'pattern' | 'note', key: string,
  request: unknown, create: () => Promise<string>): Promise<string> {
  const scope = [tenant.network_id, tenant.site_id, userId];
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('block-authoring-create:' || $1 || ':' || $2 || ':' || $3,0))", scope);
  const clock = await client.query<{ now_ms: string }>('SELECT (extract(epoch FROM clock_timestamp())*1000)::BIGINT::TEXT AS now_ms');
  const expires = postCommandExpiry(key, Number(clock.rows[0]?.now_ms));
  if (!expires) throw new BlockPatternConflictError('The creation command expired. Start a new operation.');
  const hash = blockAuthoringHash(request);
  const replay = (await client.query<{ request_hash: string; result_id: string }>(`SELECT request_hash,result_id::TEXT FROM block_authoring_command
    WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND requester_user_id=$3::BIGINT AND kind=$4 AND command_key=$5::UUID`, [...scope, kind, key])).rows[0];
  if (replay) { if (replay.request_hash !== hash) throw new BlockPatternConflictError('The creation command has different content.'); return replay.result_id; }
  await client.query(`DELETE FROM block_authoring_command WHERE (network_id,site_id,requester_user_id,kind,command_key) IN
    (SELECT network_id,site_id,requester_user_id,kind,command_key FROM block_authoring_command
     WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND requester_user_id=$3::BIGINT AND expires_at<=clock_timestamp()
     ORDER BY expires_at,command_key LIMIT $4)`, [...scope, postCreationCommandPolicy.cleanupBatch]);
  const capacity = (await client.query<{ total: string }>(`SELECT COUNT(*)::TEXT AS total FROM block_authoring_command
    WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND requester_user_id=$3::BIGINT`, scope)).rows[0];
  if (!capacity || Number(capacity.total) >= postCreationCommandPolicy.maximumPendingPerUserSite) throw new BlockPatternCapacityError('Authoring creation recovery is full. Try after old commands expire.');
  const id = await create();
  const receipt = await client.query(`INSERT INTO block_authoring_command(network_id,site_id,requester_user_id,kind,command_key,request_hash,result_id,expires_at)
    SELECT $1::BIGINT,$2::BIGINT,$3::BIGINT,$4,$5::UUID,$6,$7::UUID,$8::TIMESTAMPTZ WHERE $8::TIMESTAMPTZ>clock_timestamp() RETURNING result_id`,
  [...scope, kind, key, hash, id, new Date(expires).toISOString()]);
  if (receipt.rows.length !== 1) throw new BlockPatternConflictError('The creation command expired before commit.');
  return id;
}
