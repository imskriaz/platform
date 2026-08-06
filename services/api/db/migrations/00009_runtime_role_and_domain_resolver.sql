-- +goose Up
-- app_runtime is a generic NOLOGIN capability role. Deployment creates a
-- separate LOGIN role and grants it membership; the application never uses the
-- bootstrap/migration login.
-- +goose StatementBegin
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
        CREATE ROLE app_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
            NOINHERIT NOREPLICATION NOBYPASSRLS;
    END IF;
END
$$;
-- +goose StatementEnd

ALTER ROLE app_runtime NOSUPERUSER NOCREATEDB NOCREATEROLE
    NOINHERIT NOREPLICATION NOBYPASSRLS;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_runtime;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO app_runtime;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO app_runtime;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO app_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT EXECUTE ON FUNCTIONS TO app_runtime;

-- Goose metadata is owned and used only by the bootstrap migration process.
-- +goose StatementBegin
DO $$
BEGIN
    IF to_regclass('public.goose_db_version') IS NOT NULL THEN
        REVOKE ALL ON TABLE goose_db_version FROM app_runtime;
    END IF;
    IF to_regclass('public.goose_db_version_id_seq') IS NOT NULL THEN
        REVOKE ALL ON SEQUENCE goose_db_version_id_seq FROM app_runtime;
    END IF;
END
$$;
-- +goose StatementEnd

-- Hostname resolution runs before tenant context exists. This definer-owned,
-- security-barrier view exposes only active public routing fields; all direct
-- table access remains subject to forced RLS and fails closed without context.
CREATE VIEW active_site_domain_resolution
WITH (security_barrier = true)
AS
SELECT lower(domain.hostname) AS hostname,
       site.network_id::TEXT AS network_id,
       domain.site_id::TEXT AS site_id,
       network.name AS network_name,
       site.name AS site_name
FROM site_domain AS domain
JOIN site AS site ON site.entity_id = domain.site_id
JOIN network AS network ON network.entity_id = site.network_id
WHERE domain.status = 'active'
  AND site.status = 'active'
  AND network.status = 'active';

REVOKE ALL ON active_site_domain_resolution FROM PUBLIC;
GRANT SELECT ON active_site_domain_resolution TO app_runtime;

-- The outbox worker needs only the ids of active Networks before it can enter
-- each forced-RLS transaction. It receives no tenant data through this view.
CREATE VIEW active_network_dispatch_scope
WITH (security_barrier = true)
AS
SELECT entity_id AS network_id
FROM network
WHERE status = 'active';

REVOKE ALL ON active_network_dispatch_scope FROM PUBLIC;
GRANT SELECT ON active_network_dispatch_scope TO app_runtime;

-- +goose Down
REVOKE SELECT ON active_network_dispatch_scope FROM app_runtime;
DROP VIEW active_network_dispatch_scope;
REVOKE SELECT ON active_site_domain_resolution FROM app_runtime;
DROP VIEW active_site_domain_resolution;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
    REVOKE EXECUTE ON FUNCTIONS FROM app_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    REVOKE USAGE, SELECT, UPDATE ON SEQUENCES FROM app_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    REVOKE SELECT, INSERT, UPDATE, DELETE ON TABLES FROM app_runtime;

REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM app_runtime;
REVOKE USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public FROM app_runtime;
REVOKE SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM app_runtime;
REVOKE USAGE ON SCHEMA public FROM app_runtime;
