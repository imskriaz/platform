import type { PoolClient } from 'pg';
import type { AdminScope } from '../admin-control/types.ts';
import { AdminPolicyConflictError } from '../admin-control/errors.ts';
import type { LifecycleRow } from './resolve.ts';
import type { LifecycleStateChange } from './admin.ts';

export type LifecycleStorage = Readonly<{
  table: 'plugins' | 'themes' | 'languages';
  keyColumn: 'plugin_key' | 'theme_key' | 'language_key';
  exclusiveEnabled: boolean;
}>;

export async function readLifecycleRows(
  client: PoolClient,
  scope: AdminScope,
  storage: LifecycleStorage,
): Promise<LifecycleRow[]> {
  const result = await client.query<{
    network_id: string | null;
    site_id: string | null;
    network_depth: number | null;
    key: string;
    status: 'enabled' | 'disabled';
    updated_at: string;
  }>(`
    WITH ancestors AS (
      SELECT network_id, depth FROM network_ancestor_chain($1::BIGINT)
    )
    SELECT resource.network_id::TEXT AS network_id,
           resource.site_id::TEXT AS site_id,
           ancestor.depth AS network_depth,
           resource.${storage.keyColumn} AS key,
           resource.status,
           resource.updated_at::TEXT AS updated_at
    FROM ${storage.table} AS resource
    LEFT JOIN ancestors AS ancestor ON ancestor.network_id = resource.network_id
    WHERE (resource.network_id IS NULL AND resource.site_id IS NULL)
       OR (ancestor.network_id IS NOT NULL AND resource.site_id IS NULL)
       OR (resource.network_id = $1::BIGINT AND resource.site_id = $2::BIGINT)
    ORDER BY resource.${storage.keyColumn}, ancestor.depth NULLS FIRST, resource.site_id NULLS FIRST
    LIMIT 10001`, [scope.networkId ?? null, scope.siteId ?? null]);
  if (result.rows.length > 10_000) throw new Error(`${storage.table} lifecycle exceeds the supported limit.`);
  return result.rows.map((row) => ({
    networkId: row.network_id,
    siteId: row.site_id,
    ...(row.network_depth === null ? {} : { networkDepth: row.network_depth }),
    key: row.key,
    status: row.status,
    updatedAt: row.updated_at,
  }));
}

export async function replaceLifecycleState(
  client: PoolClient,
  change: LifecycleStateChange,
  storage: LifecycleStorage,
): Promise<void> {
  const { scope, key, desiredState } = change;
  if (storage.exclusiveEnabled && scope.scopeType === 'site' && desiredState === 'enabled') {
    await client.query(
      `UPDATE ${storage.table} SET status='disabled'
       WHERE network_id IS NOT DISTINCT FROM $1::BIGINT
         AND site_id IS NOT DISTINCT FROM $2::BIGINT
         AND ${storage.keyColumn} <> $3
         AND status='enabled'`,
      [scope.networkId ?? null, scope.siteId ?? null, key],
    );
  }
  const result = await client.query<{ id: string; updated_at: string }>(
    `SELECT id::TEXT AS id, updated_at::TEXT AS updated_at
     FROM ${storage.table}
     WHERE network_id IS NOT DISTINCT FROM $1::BIGINT
       AND site_id IS NOT DISTINCT FROM $2::BIGINT
       AND ${storage.keyColumn} = $3
     FOR UPDATE`,
    [scope.networkId ?? null, scope.siteId ?? null, key],
  );
  const current = result.rows[0];
  if (desiredState === 'inherit') {
    if (!current) return;
    const deleted = await client.query(`DELETE FROM ${storage.table} WHERE id=$1::BIGINT`, [current.id]);
    if (deleted.rowCount !== 1) throw new AdminPolicyConflictError();
    return;
  }
  if (current) {
    const updated = await client.query(
      `UPDATE ${storage.table} SET status=$3 WHERE id=$1::BIGINT AND updated_at=$2::TIMESTAMPTZ`,
      [current.id, current.updated_at, desiredState],
    );
    if (updated.rowCount !== 1) throw new AdminPolicyConflictError();
    return;
  }
  await client.query(
    `INSERT INTO ${storage.table}(network_id, site_id, ${storage.keyColumn}, status) VALUES($1::BIGINT,$2::BIGINT,$3,$4)`,
    [scope.networkId ?? null, scope.siteId ?? null, key, desiredState],
  );
}

export async function lockLifecycleHierarchy(
  client: PoolClient,
  scope: AdminScope,
  changes: readonly LifecycleStateChange[],
  storage: LifecycleStorage,
): Promise<void> {
  const changesScope = (candidate: AdminScope): boolean => changes.some(({ scope: changed }) => sameScope(changed, candidate));
  if (scope.scopeType === 'platform') {
    await advisoryLock(client, `${storage.table}:platform`, false);
    return;
  }
  await advisoryLock(client, `${storage.table}:platform`, !changesScope({ scopeType: 'platform' }));
  const ancestors = await client.query<{ network_id: string }>(
    'SELECT network_id::TEXT FROM network_ancestor_chain($1::BIGINT) ORDER BY depth',
    [scope.networkId],
  );
  for (const ancestor of ancestors.rows) {
    await advisoryLock(client, `${storage.table}:network:${ancestor.network_id}`, !changesScope({ scopeType: 'network', networkId: ancestor.network_id }));
  }
  if (scope.scopeType === 'site') {
    await advisoryLock(client, `${storage.table}:site:${scope.networkId}:${scope.siteId}`, false);
  }
}

export function sameLifecycleRows(left: readonly LifecycleRow[], right: readonly LifecycleRow[]): boolean {
  const canonical = (row: LifecycleRow) => [row.networkId, row.siteId, row.networkDepth ?? null, row.key, row.status, row.updatedAt ?? null];
  return JSON.stringify(left.map(canonical)) === JSON.stringify(right.map(canonical));
}

async function advisoryLock(client: PoolClient, key: string, shared: boolean): Promise<void> {
  const functionName = shared ? 'pg_advisory_xact_lock_shared' : 'pg_advisory_xact_lock';
  await client.query(`SELECT ${functionName}(hashtextextended($1::TEXT, 0))`, [key]);
}
function sameScope(left: AdminScope, right: AdminScope): boolean {
  return left.scopeType === right.scopeType && left.networkId === right.networkId && left.siteId === right.siteId;
}
