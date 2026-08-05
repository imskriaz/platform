-- name: GetPlatformDatabaseCore :one
SELECT split_part(current_setting('server_version'), ' ', 1)::TEXT AS postgres_version,
       current_database()::TEXT AS database_name,
       COALESCE(database_stats.numbackends, 0)::BIGINT AS connections_used,
       current_setting('max_connections')::BIGINT AS max_connections,
       (
           SELECT COUNT(*)::BIGINT
           FROM pg_catalog.pg_class AS table_class
           JOIN pg_catalog.pg_namespace AS table_namespace
             ON table_namespace.oid = table_class.relnamespace
           WHERE table_namespace.nspname = 'public'
             AND table_class.relkind IN ('r', 'p')
             AND table_class.relname <> 'goose_db_version'
       ) AS table_count,
       (
           SELECT COUNT(*)::BIGINT
           FROM pg_catalog.pg_index AS table_index
           JOIN pg_catalog.pg_class AS table_class
             ON table_class.oid = table_index.indrelid
           JOIN pg_catalog.pg_namespace AS table_namespace
             ON table_namespace.oid = table_class.relnamespace
           WHERE table_namespace.nspname = 'public'
             AND table_class.relkind IN ('r', 'p')
             AND table_class.relname <> 'goose_db_version'
       ) AS index_count
FROM pg_catalog.pg_stat_database AS database_stats
WHERE database_stats.datname = current_database();

-- name: GetPlatformDatabaseSize :one
SELECT pg_catalog.pg_database_size(current_database())::BIGINT AS database_size_bytes;

-- name: GetPlatformRLSCoverage :one
SELECT COUNT(*)::BIGINT AS tenant_table_count,
       COUNT(*) FILTER (WHERE table_class.relrowsecurity AND table_class.relforcerowsecurity)::BIGINT AS forced_table_count
FROM pg_catalog.pg_class AS table_class
JOIN pg_catalog.pg_namespace AS table_namespace
  ON table_namespace.oid = table_class.relnamespace
WHERE table_namespace.nspname = 'public'
  AND table_class.relkind IN ('r', 'p')
  AND table_class.relname <> 'goose_db_version';

-- name: ListPlatformTenantTables :many
SELECT table_class.relname::TEXT AS table_name,
       table_class.relrowsecurity AS rls_enabled,
       table_class.relforcerowsecurity AS rls_forced,
       COUNT(policy.oid)::BIGINT AS policy_count,
       GREATEST(table_class.reltuples, 0)::BIGINT AS estimated_rows,
       (table_class.relpages::BIGINT * current_setting('block_size')::BIGINT)::BIGINT AS estimated_bytes
FROM pg_catalog.pg_class AS table_class
JOIN pg_catalog.pg_namespace AS table_namespace
  ON table_namespace.oid = table_class.relnamespace
LEFT JOIN pg_catalog.pg_policy AS policy
  ON policy.polrelid = table_class.oid
WHERE table_namespace.nspname = 'public'
  AND table_class.relkind IN ('r', 'p')
  AND table_class.relname <> 'goose_db_version'
GROUP BY table_class.oid, table_class.relname, table_class.relrowsecurity,
         table_class.relforcerowsecurity, table_class.reltuples, table_class.relpages
ORDER BY table_class.relname
LIMIT sqlc.arg(page_limit) OFFSET sqlc.arg(page_offset);
