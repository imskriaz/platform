import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import { AdminPolicyConflictError } from './errors.ts';
import type { AdminRequestContext, AdminScope, PackageLifecycleRow, PackageRepository, PackageStateChange, TransactionRunner } from './types.ts';

type Row = { network_id: string | null; site_id: string | null; network_depth: number | null; package_key: string; package_type: string; status: 'enabled' | 'disabled'; updated_at: string };

export class PostgreSQLAdminPackageRepository implements PackageRepository {
  private readonly runTransaction: TransactionRunner;
  constructor(runTransaction: TransactionRunner = withTransaction) { this.runTransaction = runTransaction; }
  async list(scope: AdminScope, context: AdminRequestContext): Promise<PackageLifecycleRow[]> {
    return this.runTransaction(packageContext(scope, context), (client) => readLifecycleRows(client, scope));
  }
  async replaceStates(
    requestedScope: AdminScope,
    changes: readonly PackageStateChange[],
    _revision: string,
    expectedRows: readonly PackageLifecycleRow[],
    context: AdminRequestContext,
  ): Promise<void> {
    await this.runTransaction(packageContext(requestedScope, context), async (client) => {
      await lockPackageHierarchy(client, requestedScope, changes);
      const lockedRows = await readLifecycleRows(client, requestedScope);
      if (!sameLifecycleRows(lockedRows, expectedRows)) throw new AdminPolicyConflictError();
      for (const change of changes) await replaceState(client, change);
    });
  }
}

async function replaceState(client: PoolClient, change: PackageStateChange): Promise<void> {
  const { scope, packageKey, packageType, desiredState } = change;
  if (packageType === 'theme' && desiredState === 'enabled') {
    await client.query(
      `UPDATE packages
       SET status='disabled'
       WHERE network_id IS NOT DISTINCT FROM $1::BIGINT
         AND site_id IS NOT DISTINCT FROM $2::BIGINT
         AND package_type='theme'
         AND package_key<>$3
         AND status='enabled'`,
      [scope.networkId ?? null, scope.siteId ?? null, packageKey],
    );
  }
  const row = await client.query<{ id: string; status: 'enabled' | 'disabled'; updated_at: string }>(
    'SELECT id::TEXT AS id, status, updated_at::TEXT AS updated_at FROM packages WHERE network_id IS NOT DISTINCT FROM $1::BIGINT AND site_id IS NOT DISTINCT FROM $2::BIGINT AND package_key=$3 FOR UPDATE',
    [scope.networkId ?? null, scope.siteId ?? null, packageKey],
  );
  const current = row.rows[0];
  if (desiredState === 'inherit') {
    if (!current) return;
    const deleted = await client.query('DELETE FROM packages WHERE id=$1::BIGINT', [current.id]);
    if (deleted.rowCount !== 1) throw new AdminPolicyConflictError();
    return;
  }
  if (current) {
    const updated = await client.query(
      'UPDATE packages SET status=$3 WHERE id=$1::BIGINT AND updated_at=$2::TIMESTAMPTZ',
      [current.id, current.updated_at, desiredState],
    );
    if (updated.rowCount !== 1) throw new AdminPolicyConflictError();
    return;
  }
  await client.query(
    'INSERT INTO packages(network_id,site_id,package_key,package_type,status) VALUES($1::BIGINT,$2::BIGINT,$3,$4,$5)',
    [scope.networkId ?? null, scope.siteId ?? null, packageKey, packageType, desiredState],
  );
}

async function readLifecycleRows(client: PoolClient, scope: AdminScope): Promise<PackageLifecycleRow[]> {
  const result = await client.query<Row>(`
    WITH ancestors AS (
      SELECT network_id, depth
      FROM network_ancestor_chain($1::BIGINT)
    )
    SELECT package.network_id::TEXT AS network_id, package.site_id::TEXT AS site_id,
           ancestor.depth AS network_depth, package.package_key, package.package_type,
           package.status, package.updated_at::TEXT AS updated_at
    FROM packages AS package
    LEFT JOIN ancestors AS ancestor ON ancestor.network_id=package.network_id
    WHERE (package.network_id IS NULL AND package.site_id IS NULL)
       OR (ancestor.network_id IS NOT NULL AND package.site_id IS NULL)
       OR (package.network_id=$1::BIGINT AND package.site_id=$2::BIGINT)
    ORDER BY package.package_key, ancestor.depth NULLS FIRST, package.site_id NULLS FIRST
    LIMIT 10001`, [scope.networkId ?? null, scope.siteId ?? null]);
  if (result.rows.length > 10_000) throw new Error('Package lifecycle exceeds the supported limit.');
  return result.rows.map((row) => ({
    networkId: row.network_id,
    siteId: row.site_id,
    ...(row.network_depth === null ? {} : { networkDepth: row.network_depth }),
    packageKey: row.package_key,
    packageType: row.package_type,
    status: row.status,
    updatedAt: row.updated_at,
  }));
}

async function lockPackageHierarchy(
  client: PoolClient,
  scope: AdminScope,
  changes: readonly PackageStateChange[],
): Promise<void> {
  const changesScope = (candidate: AdminScope): boolean => changes.some((change) => sameScope(change.scope, candidate));
  if (scope.scopeType === 'platform') {
    await advisoryLock(client, 'packages:platform', false);
    return;
  }
  await advisoryLock(client, 'packages:platform', !changesScope({ scopeType: 'platform' }));
  const ancestors = await client.query<{ network_id: string }>(`
    SELECT network_id::TEXT
    FROM network_ancestor_chain($1::BIGINT)
    ORDER BY depth
  `, [scope.networkId]);
  for (const ancestor of ancestors.rows) {
    await advisoryLock(
      client,
      `packages:network:${ancestor.network_id}`,
      !changesScope({ scopeType: 'network', networkId: ancestor.network_id }),
    );
  }
  if (scope.scopeType === 'network') {
    return;
  }
  await advisoryLock(client, `packages:site:${scope.networkId}:${scope.siteId}`, false);
}

function sameScope(left: AdminScope, right: AdminScope): boolean {
  return left.scopeType === right.scopeType
    && left.networkId === right.networkId
    && left.siteId === right.siteId;
}

async function advisoryLock(client: PoolClient, key: string, shared: boolean): Promise<void> {
  const functionName = shared ? 'pg_advisory_xact_lock_shared' : 'pg_advisory_xact_lock';
  await client.query(`SELECT ${functionName}(hashtextextended($1::TEXT, 0))`, [key]);
}

function sameLifecycleRows(left: readonly PackageLifecycleRow[], right: readonly PackageLifecycleRow[]): boolean {
  return JSON.stringify(left.map(canonicalLifecycleRow)) === JSON.stringify(right.map(canonicalLifecycleRow));
}

function canonicalLifecycleRow(row: PackageLifecycleRow): readonly unknown[] {
  return [row.networkId, row.siteId, row.networkDepth ?? null, row.packageKey, row.packageType, row.status, row.updatedAt ?? null];
}

function packageContext(scope: AdminScope, context: AdminRequestContext): TransactionContext { return { ...context.transactionContext, networkId: scope.networkId, siteId: scope.siteId, userId: context.actor.userId, platformAdmin: context.actor.platformAdmin ?? false, networkAdmin: context.actor.networkAdmin ?? false, siteAdmin: context.actor.siteAdmin ?? false }; }
