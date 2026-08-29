-- +migrate Up
-- PostgreSQL is the distributed authority for request admission. Client
-- partitions are one-way digests; raw addresses never enter the database.
CREATE TABLE runtime_rate_limit_buckets (
    site_id BIGINT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    bucket_key CHAR(64) NOT NULL CHECK (bucket_key ~ '^[0-9a-f]{64}$'),
    window_started_at TIMESTAMPTZ NOT NULL,
    request_count INTEGER NOT NULL CHECK (request_count BETWEEN 0 AND 100000),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (site_id, bucket_key)
);
CREATE INDEX runtime_rate_limit_buckets_updated_idx
    ON runtime_rate_limit_buckets (updated_at);
CREATE TRIGGER runtime_rate_limit_buckets_updated_at
BEFORE UPDATE ON runtime_rate_limit_buckets
FOR EACH ROW EXECUTE FUNCTION update_timestamp();

ALTER TABLE runtime_rate_limit_buckets ENABLE ROW LEVEL SECURITY;
ALTER TABLE runtime_rate_limit_buckets FORCE ROW LEVEL SECURITY;
CREATE POLICY runtime_rate_limit_buckets_access ON runtime_rate_limit_buckets
FOR ALL
USING (
    app_is_platform_admin()
    OR (app_is_authentication() AND app_site_matches(site_id))
)
WITH CHECK (
    app_is_platform_admin()
    OR (app_is_authentication() AND app_site_matches(site_id))
);

-- +migrate Down
DROP TABLE runtime_rate_limit_buckets;
