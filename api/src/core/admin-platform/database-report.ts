import type { PlatformDatabaseReport } from '@alumnicommons/api-client';
import { withTransaction } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { PoolClient } from 'pg';

export class DatabaseReportForbiddenError extends Error {}

type DatabaseReportActor = { userId: string; platformAdmin?: boolean };
type TransactionRunner = <T>(context: { networkId?: string; siteId?: string; userId?: string; platformAdmin?: boolean }, operation: (client: PoolClient) => Promise<T>) => Promise<T>;

export class PlatformDatabaseReportService {
  private readonly runTransaction: TransactionRunner;

  constructor(runTransaction: TransactionRunner = withTransaction) {
    this.runTransaction = runTransaction;
  }

  async read(tenant: TenantContext, actor: DatabaseReportActor): Promise<PlatformDatabaseReport> {
    if (!actor.userId || !actor.platformAdmin) throw new DatabaseReportForbiddenError();
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, platformAdmin: true }, async (client) => {
      const [core, rls, tables, migrationSummary, migrations] = await Promise.all([
        client.query<{ postgres_version: string; database_name: string; connections_used: string; max_connections: string; table_count: string; index_count: string }>(`SELECT split_part(current_setting('server_version'),' ',1) AS postgres_version,current_database() AS database_name,COALESCE((SELECT numbackends FROM pg_stat_database WHERE datname=current_database()),0)::TEXT AS connections_used,current_setting('max_connections') AS max_connections,(SELECT COUNT(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p'))::TEXT AS table_count,(SELECT COUNT(*) FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p'))::TEXT AS index_count`),
        client.query<{ tenant_table_count: string; forced_table_count: string }>(`SELECT COUNT(*)::TEXT AS tenant_table_count,COUNT(*) FILTER (WHERE c.relrowsecurity AND c.relforcerowsecurity)::TEXT AS forced_table_count FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p')`),
        client.query<{ table_name: string; rls_enabled: boolean; rls_forced: boolean; policy_count: string; estimated_bytes: string }>(`SELECT c.relname AS table_name,c.relrowsecurity AS rls_enabled,c.relforcerowsecurity AS rls_forced,COUNT(p.oid)::TEXT AS policy_count,(c.relpages::BIGINT * current_setting('block_size')::BIGINT)::TEXT AS estimated_bytes FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_policy p ON p.polrelid=c.oid WHERE n.nspname='public' AND c.relkind IN ('r','p') GROUP BY c.oid,c.relname,c.relrowsecurity,c.relforcerowsecurity,c.relpages ORDER BY c.relname LIMIT 500`),
        client.query<{ current_version: string; applied_count: string }>(`SELECT COALESCE(MAX(version_id),0)::TEXT AS current_version,COUNT(*)::TEXT AS applied_count FROM platform_applied_migration`),
        client.query<{ version: string; applied_at: string }>(`SELECT version_id::TEXT AS version,applied_at::TEXT AS applied_at FROM platform_applied_migration ORDER BY version_id DESC LIMIT 100 OFFSET 0`),
      ]);
      const row = core.rows[0];
      const coverage = rls.rows[0];
      const totalTables = Number(coverage?.tenant_table_count ?? 0);
      const migrationTotal = Number(migrationSummary.rows[0]?.applied_count ?? 0);
      const items = [];
      for (const table of tables.rows) {
        if (!/^[a-z_][a-z0-9_]*$/u.test(table.table_name)) throw new Error('The database returned an unsafe table name.');
        const count = await client.query<{ row_count: string }>(`SELECT COUNT(*)::TEXT AS row_count FROM \"public\".\"${table.table_name}\"`);
        items.push({ table_name: table.table_name, rls_enabled: table.rls_enabled, rls_forced: table.rls_forced, policy_count: Number(table.policy_count), row_count: Number(count.rows[0]?.row_count ?? 0), estimated_bytes: Number(table.estimated_bytes) });
      }
      return {
        postgres_version: row?.postgres_version ?? '', database_name: row?.database_name ?? '', collected_at: new Date().toISOString(),
        connections: { used: Number(row?.connections_used ?? 0), max: Number(row?.max_connections ?? 0) },
        objects: { table_count: Number(row?.table_count ?? 0), index_count: Number(row?.index_count ?? 0) },
        migrations: { current_version: Number(migrationSummary.rows[0]?.current_version ?? 0), applied_count: migrationTotal, items: migrations.rows.map((item) => ({ version: Number(item.version), applied_at: item.applied_at })), page: { limit: 100, offset: 0, total: migrationTotal, has_more: migrationTotal > migrations.rows.length } },
        rls: { tenant_table_count: totalTables, forced_table_count: Number(coverage?.forced_table_count ?? 0), complete: totalTables === Number(coverage?.forced_table_count ?? 0), items, page: { limit: 500, offset: 0, total: totalTables, has_more: totalTables > items.length } },
      };
    });
  }
}
