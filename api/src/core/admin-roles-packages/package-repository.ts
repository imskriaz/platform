import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import { AdminPolicyConflictError } from './errors.ts';
import type { AdminRequestContext, AdminScope, PackageLifecycleRow, PackageRepository, TransactionRunner } from './types.ts';

type Row = { network_id: string | null; site_id: string | null; package_key: string; package_type: string; status: 'enabled' | 'disabled'; updated_at: string };

export class PostgreSQLAdminPackageRepository implements PackageRepository {
  private readonly runTransaction: TransactionRunner;
  constructor(runTransaction: TransactionRunner = withTransaction) { this.runTransaction = runTransaction; }
  async list(scope: AdminScope, context: AdminRequestContext): Promise<PackageLifecycleRow[]> {
    return this.runTransaction(packageContext(scope, context), async (client) => {
      const result = await client.query<Row>(`SELECT network_id::TEXT AS network_id, site_id::TEXT AS site_id, package_key, package_type, status, updated_at::TEXT AS updated_at FROM packages WHERE (network_id IS NULL AND site_id IS NULL) OR (network_id=$1::BIGINT AND site_id IS NULL) OR (network_id=$1::BIGINT AND site_id=$2::BIGINT) ORDER BY package_key, network_id NULLS FIRST, site_id NULLS FIRST LIMIT 10001`, [scope.networkId ?? null, scope.siteId ?? null]);
      if (result.rows.length > 10_000) throw new Error('Package lifecycle exceeds the supported limit.');
      return result.rows.map((row) => ({ networkId: row.network_id, siteId: row.site_id, packageKey: row.package_key, packageType: row.package_type, status: row.status, updatedAt: row.updated_at }));
    });
  }
  async replaceState(scope: AdminScope, packageKey: string, packageType: 'module' | 'theme' | 'language', desiredState: 'inherit' | 'enabled' | 'disabled', _revision: string, context: AdminRequestContext): Promise<void> {
    await this.runTransaction(packageContext(scope, context), async (client) => {
      if (packageType === 'theme' && desiredState === 'enabled') {
        const scopeLock = `theme:${scope.networkId ?? 'platform'}:${scope.siteId ?? 'scope'}`;
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1::TEXT, 0))', [scopeLock]);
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
      const row = await client.query<{ id: string; status: 'enabled' | 'disabled'; updated_at: string }>('SELECT id::TEXT AS id, status, updated_at::TEXT AS updated_at FROM packages WHERE network_id IS NOT DISTINCT FROM $1::BIGINT AND site_id IS NOT DISTINCT FROM $2::BIGINT AND package_key=$3 FOR UPDATE', [scope.networkId ?? null, scope.siteId ?? null, packageKey]);
      const current = row.rows[0];
      if (desiredState === 'inherit') {
        if (!current) return;
        const deleted = await client.query('DELETE FROM packages WHERE id=$1::BIGINT', [current.id]);
        if (deleted.rowCount !== 1) throw new AdminPolicyConflictError();
        return;
      }
      if (current) {
        await client.query('UPDATE packages SET status=$4 WHERE id=$1::BIGINT AND updated_at=$2::TIMESTAMPTZ', [current.id, current.updated_at, packageKey, desiredState]);
      } else {
        await client.query('INSERT INTO packages(network_id,site_id,package_key,package_type,status) VALUES($1::BIGINT,$2::BIGINT,$3,$4,$5)', [scope.networkId ?? null, scope.siteId ?? null, packageKey, packageType, desiredState]);
      }
    });
  }
}
function packageContext(scope: AdminScope, context: AdminRequestContext): TransactionContext { return { ...context.transactionContext, networkId: scope.networkId, siteId: scope.siteId, userId: context.actor.userId, platformAdmin: context.actor.platformAdmin ?? false, networkAdmin: context.actor.networkAdmin ?? false, siteAdmin: context.actor.siteAdmin ?? false }; }
