import type { DatabaseTableData, PlatformDatabaseReport } from '@platform/api-client';
import { withReadOnlyTransaction } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { PoolClient } from 'pg';
import { parseDatabaseCount } from '../pagination.ts';

export class DatabaseReportForbiddenError extends Error {}
export class DatabaseReportInputError extends Error {}

type DatabaseReportActor = { userId: string; platformAdmin?: boolean };
type TransactionRunner = <T>(context: { networkId?: string; siteId?: string; userId?: string; platformAdmin?: boolean }, operation: (client: PoolClient) => Promise<T>) => Promise<T>;

const REDACTED_VALUE = '[redacted]';
const directSecretColumns = new Map<string, ReadonlySet<string>>([
  ['users', new Set(['password_hash'])],
  ['user_session', new Set(['token_hash'])],
  ['otp', new Set(['code_hash'])],
]);
const secretColumnName = /(?:^|_)(?:password|passphrase|token|secret|credential|ciphertext|private_key|api_key|code_hash|payload)(?:_|$)/iu;
const metaValueColumns = new Set([
  'value_text',
  'value_integer',
  'value_decimal',
  'value_boolean',
  'value_timestamp',
  'value_json',
]);

export class PlatformDatabaseReportService {
  private readonly runTransaction: TransactionRunner;

  constructor(runTransaction: TransactionRunner = withReadOnlyTransaction) {
    this.runTransaction = runTransaction;
  }

  async read(tenant: TenantContext, actor: DatabaseReportActor): Promise<PlatformDatabaseReport> {
    if (!actor.userId || !actor.platformAdmin) throw new DatabaseReportForbiddenError();
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, platformAdmin: true }, async (client) => {
      await client.query("SET LOCAL statement_timeout = '10s'");
      const core = await client.query<{ postgres_version: string; database_name: string; connections_used: string; max_connections: string; table_count: string; index_count: string }>(`SELECT split_part(current_setting('server_version'),' ',1) AS postgres_version,current_database() AS database_name,COALESCE((SELECT numbackends FROM pg_stat_database WHERE datname=current_database()),0)::TEXT AS connections_used,current_setting('max_connections') AS max_connections,(SELECT COUNT(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relname NOT IN ('schema_migrations','network_closure') AND has_table_privilege(c.oid,'SELECT'))::TEXT AS table_count,(SELECT COUNT(*) FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relname NOT IN ('schema_migrations','network_closure') AND has_table_privilege(c.oid,'SELECT'))::TEXT AS index_count`);
      const rls = await client.query<{ tenant_table_count: string; forced_table_count: string }>(`SELECT COUNT(*)::TEXT AS tenant_table_count,COUNT(*) FILTER (WHERE c.relrowsecurity AND c.relforcerowsecurity)::TEXT AS forced_table_count FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relname NOT IN ('schema_migrations','network_closure') AND has_table_privilege(c.oid,'SELECT')`);
      const tables = await client.query<{ table_name: string; rls_enabled: boolean; rls_forced: boolean; policy_count: string; estimated_bytes: string }>(`SELECT c.relname AS table_name,c.relrowsecurity AS rls_enabled,c.relforcerowsecurity AS rls_forced,COUNT(p.oid)::TEXT AS policy_count,(c.relpages::BIGINT * current_setting('block_size')::BIGINT)::TEXT AS estimated_bytes FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_policy p ON p.polrelid=c.oid WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relname NOT IN ('schema_migrations','network_closure') AND has_table_privilege(c.oid,'SELECT') GROUP BY c.oid,c.relname,c.relrowsecurity,c.relforcerowsecurity,c.relpages ORDER BY c.relname LIMIT 500`);
      const migrationSummary = await client.query<{ current_version: string; applied_count: string }>(`SELECT COALESCE(MAX(version_id),0)::TEXT AS current_version,COUNT(*)::TEXT AS applied_count FROM platform_applied_migration`);
      const migrations = await client.query<{ version: string; applied_at: string }>(`SELECT version_id::TEXT AS version,applied_at::TEXT AS applied_at FROM platform_applied_migration ORDER BY version_id DESC LIMIT 100 OFFSET 0`);
      const row = core.rows[0];
      const coverage = rls.rows[0];
      const totalTables = reportCount(coverage?.tenant_table_count);
      const migrationTotal = reportCount(migrationSummary.rows[0]?.applied_count);
      for (const table of tables.rows) if (!/^[a-z_][a-z0-9_]*$/u.test(table.table_name)) throw new Error('The database returned an unsafe table name.');
      const counts = tables.rows.length === 0
        ? { rows: [] as { table_name: string; row_count: string }[] }
        : await client.query<{ table_name: string; row_count: string }>(tables.rows.map((table) => `SELECT '${table.table_name}' AS table_name,COUNT(*)::TEXT AS row_count FROM \"public\".\"${table.table_name}\"`).join(' UNION ALL '));
      const countByTable = new Map(counts.rows.map((count) => [count.table_name, reportCount(count.row_count)]));
      const items = tables.rows.map((table) => ({ table_name: table.table_name, rls_enabled: table.rls_enabled, rls_forced: table.rls_forced, policy_count: reportCount(table.policy_count), row_count: countByTable.get(table.table_name) ?? 0, estimated_bytes: reportCount(table.estimated_bytes) }));
      return {
        postgres_version: row?.postgres_version ?? '', database_name: row?.database_name ?? '', collected_at: new Date().toISOString(),
        connections: { used: reportCount(row?.connections_used), max: reportCount(row?.max_connections) },
        objects: { table_count: reportCount(row?.table_count), index_count: reportCount(row?.index_count) },
        migrations: { current_version: reportCount(migrationSummary.rows[0]?.current_version), applied_count: migrationTotal, items: migrations.rows.map((item) => ({ version: reportCount(item.version), applied_at: item.applied_at })), page: { limit: 100, offset: 0, total: migrationTotal, has_more: migrationTotal > migrations.rows.length } },
        rls: { tenant_table_count: totalTables, forced_table_count: reportCount(coverage?.forced_table_count), complete: totalTables === reportCount(coverage?.forced_table_count), items, page: { limit: 500, offset: 0, total: totalTables, has_more: totalTables > items.length } },
      };
    });
  }

  async table(tenant: TenantContext, actor: DatabaseReportActor, tableName: string, limit: number, offset: number): Promise<DatabaseTableData> {
    if (!actor.userId || !actor.platformAdmin) throw new DatabaseReportForbiddenError();
    if (!/^[a-z_][a-z0-9_]*$/u.test(tableName) || !Number.isSafeInteger(limit) || limit < 1 || limit > 500 || !Number.isSafeInteger(offset) || offset < 0) throw new DatabaseReportInputError('The database table request is invalid.');
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, platformAdmin: true }, async (client) => {
      await client.query("SET LOCAL statement_timeout = '10s'");
      const exists = await client.query<{ exists: boolean }>(`SELECT EXISTS (
        SELECT 1
        FROM pg_class AS table_entry
        JOIN pg_namespace AS namespace ON namespace.oid = table_entry.relnamespace
        WHERE namespace.nspname = 'public'
          AND table_entry.relname = $1
          AND table_entry.relkind IN ('r', 'p')
          AND table_entry.relname NOT IN ('schema_migrations', 'network_closure')
          AND has_table_privilege(table_entry.oid,'SELECT')
      ) AS exists`, [tableName]);
      if (!exists.rows[0]?.exists) throw new DatabaseTableNotFoundError();
      const columns = await client.query<{ name: string; data_type: string; nullable: boolean; primary_key: boolean; default: string | null }>(`SELECT c.column_name AS name,c.data_type,c.is_nullable='YES' AS nullable,EXISTS(SELECT 1 FROM pg_index i JOIN pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=ANY(i.indkey) WHERE i.indrelid=$1::REGCLASS AND i.indisprimary AND a.attname=c.column_name) AS primary_key,c.column_default AS default FROM information_schema.columns c WHERE c.table_schema='public' AND c.table_name=$2 ORDER BY c.ordinal_position`, [`public.${tableName}`, tableName]);
      const indexes = await client.query<{ name: string; definition: string; unique: boolean; primary: boolean; valid: boolean; size_bytes: string }>(`SELECT indexes.indexname AS name,indexes.indexdef AS definition,index_meta.indisunique AS unique,index_meta.indisprimary AS primary,index_meta.indisvalid AS valid,pg_relation_size(index_meta.indexrelid)::TEXT AS size_bytes FROM pg_indexes indexes JOIN pg_class index_class ON index_class.relname=indexes.indexname JOIN pg_namespace index_namespace ON index_namespace.oid=index_class.relnamespace AND index_namespace.nspname=indexes.schemaname JOIN pg_index index_meta ON index_meta.indexrelid=index_class.oid WHERE indexes.schemaname='public' AND indexes.tablename=$1 ORDER BY indexes.indexname`, [tableName]);
      const constraints = await client.query<{ name: string; type: string; definition: string }>(`SELECT conname AS name,contype AS type,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid=$1::REGCLASS ORDER BY conname`, [`public.${tableName}`]);
      const policies = await client.query<{ name: string; command: string; roles: string[]; using: string | null; with_check: string | null }>(`SELECT polname AS name,polcmd AS command,ARRAY(SELECT rolname::TEXT FROM pg_roles WHERE oid=ANY(polroles))::TEXT[] AS roles,pg_get_expr(polqual,polrelid) AS using,pg_get_expr(polwithcheck,polrelid) AS with_check FROM pg_policy WHERE polrelid=$1::REGCLASS ORDER BY polname`, [`public.${tableName}`]);
      const projection = columns.rows
        .map((column) => databaseColumnProjection(tableName, column.name))
        .join(', ');
      const rows = await client.query<Record<string, unknown>>(`SELECT ${projection} FROM \"public\".\"${tableName}\" LIMIT $1 OFFSET $2`, [limit, offset]);
      const total = await client.query<{ total: string }>(`SELECT COUNT(*)::TEXT AS total FROM \"public\".\"${tableName}\"`);
      const totalRows = reportCount(total.rows[0]?.total);
      return { table_name: tableName, columns: columns.rows.map((row) => ({ ...row, default: row.default ?? undefined })), indexes: indexes.rows.map((row) => ({ ...row, size_bytes: Number(row.size_bytes) })), constraints: constraints.rows, policies: policies.rows.map((row) => ({ ...row, using: row.using ?? undefined, with_check: row.with_check ?? undefined })), rows: rows.rows, page: { limit, offset, total: totalRows, has_more: offset + rows.rows.length < totalRows } };
    });
  }
}

const REPORT_COUNT_MESSAGES = {
  invalid: 'The database report count is invalid.',
  overflow: 'The database report count exceeds safe bounds.',
} as const;

function reportCount(value: string | undefined): number {
  return parseDatabaseCount(value ?? '0', REPORT_COUNT_MESSAGES);
}

export class DatabaseTableNotFoundError extends Error {}

function databaseColumnProjection(tableName: string, columnName: string): string {
  const column = quoteIdentifier(columnName);
  if (directSecretColumns.get(tableName)?.has(columnName) || secretColumnName.test(columnName)) {
    return `'${REDACTED_VALUE}'::TEXT AS ${column}`;
  }
  if (tableName === 'channel_meta' && metaValueColumns.has(columnName)) {
    return conditionalMetaProjection(columnName, "meta_key = 'credential_ciphertext' OR meta_key LIKE 'state.%'");
  }
  if (tableName === 'notification_meta' && metaValueColumns.has(columnName)) {
    return conditionalMetaProjection(columnName, "meta_key = 'delivery_payload'");
  }
  return column;
}

function conditionalMetaProjection(columnName: string, sensitiveWhen: string): string {
  const column = quoteIdentifier(columnName);
  if (columnName === 'value_text') {
    return `CASE WHEN ${sensitiveWhen} THEN '${REDACTED_VALUE}' ELSE ${column} END AS ${column}`;
  }
  return `CASE WHEN ${sensitiveWhen} THEN NULL ELSE ${column} END AS ${column}`;
}

function quoteIdentifier(value: string): string {
  return `\"${value.replaceAll('"', '""')}\"`;
}
