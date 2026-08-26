-- +migrate Up
-- AlumniCommons clean baseline. These thirty-two application tables are the
-- complete schema authority; Goose owns its separate migration-history table.

CREATE TYPE meta_value_kind AS ENUM (
    'text', 'integer', 'decimal', 'boolean', 'timestamp', 'json'
);

CREATE OR REPLACE FUNCTION update_timestamp()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION app_is_platform_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    SELECT COALESCE(NULLIF(current_setting('app.is_platform_admin', true), '')::BOOLEAN, FALSE)
$$;

CREATE OR REPLACE FUNCTION app_is_network_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    SELECT COALESCE(NULLIF(current_setting('app.is_network_admin', true), '')::BOOLEAN, FALSE)
$$;

CREATE OR REPLACE FUNCTION app_is_site_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    SELECT COALESCE(NULLIF(current_setting('app.is_site_admin', true), '')::BOOLEAN, FALSE)
$$;

CREATE OR REPLACE FUNCTION app_is_authentication()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    SELECT COALESCE(NULLIF(current_setting('app.is_authentication', true), '')::BOOLEAN, FALSE)
$$;

CREATE OR REPLACE FUNCTION app_network_matches(candidate_network_id BIGINT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    SELECT candidate_network_id::TEXT = NULLIF(current_setting('app.network_id', true), '')
$$;

CREATE OR REPLACE FUNCTION app_site_matches(candidate_site_id BIGINT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    SELECT candidate_site_id::TEXT = NULLIF(current_setting('app.site_id', true), '')
$$;

CREATE OR REPLACE FUNCTION app_user_matches(candidate_user_id BIGINT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    SELECT candidate_user_id::TEXT = NULLIF(current_setting('app.user_id', true), '')
$$;

CREATE OR REPLACE FUNCTION app_session_token_matches(candidate_token_hash TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    SELECT candidate_token_hash = NULLIF(current_setting('app.session_token_hash', true), '')
$$;

CREATE OR REPLACE FUNCTION meta_value_is_valid(
    candidate_kind meta_value_kind,
    candidate_text TEXT,
    candidate_integer BIGINT,
    candidate_decimal NUMERIC,
    candidate_boolean BOOLEAN,
    candidate_timestamp TIMESTAMPTZ,
    candidate_json JSONB
)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT num_nonnulls(
        candidate_text,
        candidate_integer,
        candidate_decimal,
        candidate_boolean,
        candidate_timestamp,
        candidate_json
    ) = 1
    AND CASE candidate_kind
        WHEN 'text' THEN candidate_text IS NOT NULL
        WHEN 'integer' THEN candidate_integer IS NOT NULL
        WHEN 'decimal' THEN candidate_decimal IS NOT NULL
        WHEN 'boolean' THEN candidate_boolean IS NOT NULL
        WHEN 'timestamp' THEN candidate_timestamp IS NOT NULL
        WHEN 'json' THEN candidate_json IS NOT NULL
    END
$$;

CREATE OR REPLACE FUNCTION site_host_is_valid(candidate_host TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
STRICT
AS $$
BEGIN
    IF candidate_host <> LOWER(candidate_host)
       OR LENGTH(candidate_host) NOT BETWEEN 1 AND 253 THEN
        RETURN FALSE;
    END IF;
    RETURN NOT EXISTS (
        SELECT 1
        FROM UNNEST(STRING_TO_ARRAY(candidate_host, '.')) AS label
        WHERE LENGTH(label) NOT BETWEEN 1 AND 63
           OR label !~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$'
    );
END
$$;

CREATE OR REPLACE FUNCTION site_path_is_valid(candidate_path TEXT)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
    SELECT LENGTH(candidate_path) BETWEEN 1 AND 2048
       AND candidate_path LIKE '/%'
       AND candidate_path NOT LIKE '%//%'
       AND candidate_path NOT LIKE '%?%'
       AND candidate_path NOT LIKE '%#%'
       AND POSITION(E'\\' IN candidate_path) = 0
       AND POSITION('%' IN candidate_path) = 0
       AND candidate_path !~ '[[:cntrl:]]'
       AND (candidate_path = '/' OR candidate_path NOT LIKE '%/')
       AND NOT EXISTS (
           SELECT 1
           FROM UNNEST(STRING_TO_ARRAY(candidate_path, '/')) AS segment
           WHERE segment IN ('.', '..')
       )
$$;

CREATE OR REPLACE FUNCTION site_url_host(candidate_url TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
    SELECT TRIM(BOTH '[]' FROM SUBSTRING(
        candidate_url FROM '^https?://(\[[^]]+\]|[^/:]+)'
    ))
$$;

CREATE OR REPLACE FUNCTION site_url_authority(candidate_url TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
    SELECT SUBSTRING(candidate_url FROM '^https?://([^/]+)')
$$;

CREATE OR REPLACE FUNCTION site_url_origin(candidate_url TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
    SELECT SUBSTRING(candidate_url FROM '^(https?://[^/]+)')
$$;

CREATE OR REPLACE FUNCTION site_url_path_prefix(candidate_url TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
    SELECT COALESCE(SUBSTRING(candidate_url FROM '^https?://[^/]+(/.*)$'), '/')
$$;

CREATE OR REPLACE FUNCTION site_ip_allows_http(candidate_ip INET)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
    SELECT candidate_ip <<= '127.0.0.0/8'::CIDR
        OR candidate_ip <<= '10.0.0.0/8'::CIDR
        OR candidate_ip <<= '172.16.0.0/12'::CIDR
        OR candidate_ip <<= '192.168.0.0/16'::CIDR
        OR candidate_ip <<= '169.254.0.0/16'::CIDR
        OR candidate_ip <<= '::1/128'::CIDR
        OR candidate_ip <<= 'fc00::/7'::CIDR
        OR candidate_ip <<= 'fe80::/10'::CIDR
$$;

CREATE OR REPLACE FUNCTION site_url_is_valid(candidate_url TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
STRICT
AS $$
DECLARE
    parts TEXT[];
    candidate_scheme TEXT;
    candidate_host TEXT;
    candidate_port INTEGER;
    candidate_path TEXT;
    parsed_ip INET;
    host_is_ip BOOLEAN := FALSE;
BEGIN
    IF LENGTH(candidate_url) NOT BETWEEN 1 AND 2300
       OR OCTET_LENGTH(candidate_url) <> LENGTH(candidate_url)
       OR candidate_url <> BTRIM(candidate_url)
       OR candidate_url ~ '[[:cntrl:]]'
       OR STRPOS(candidate_url, '%') > 0
       OR STRPOS(candidate_url, '?') > 0
       OR STRPOS(candidate_url, '#') > 0
       OR STRPOS(candidate_url, '@') > 0
       OR POSITION(E'\\' IN candidate_url) > 0 THEN
        RETURN FALSE;
    END IF;

    parts := REGEXP_MATCH(
        candidate_url,
        '^(https?)://(\[[0-9a-f:.]+\]|[a-z0-9.-]+)(:([0-9]{1,5}))?(/.*)?$'
    );
    IF parts IS NULL THEN
        RETURN FALSE;
    END IF;
    candidate_scheme := parts[1];
    candidate_host := parts[2];
    candidate_path := parts[5];

    IF parts[4] IS NOT NULL THEN
        candidate_port := parts[4]::INTEGER;
        IF parts[4] <> candidate_port::TEXT
           OR candidate_port NOT BETWEEN 1 AND 65535
           OR (candidate_scheme = 'http' AND candidate_port = 80)
           OR (candidate_scheme = 'https' AND candidate_port = 443) THEN
            RETURN FALSE;
        END IF;
    END IF;

    BEGIN
        IF candidate_host LIKE '[%]' THEN
            parsed_ip := SUBSTRING(candidate_host FROM 2 FOR LENGTH(candidate_host) - 2)::INET;
            IF FAMILY(parsed_ip) <> 6
               OR parsed_ip <<= '::ffff:0.0.0.0/96'::CIDR
               OR HOST(parsed_ip) <> SUBSTRING(candidate_host FROM 2 FOR LENGTH(candidate_host) - 2) THEN
                RETURN FALSE;
            END IF;
            host_is_ip := TRUE;
        ELSE
            parsed_ip := candidate_host::INET;
            IF FAMILY(parsed_ip) <> 4 OR HOST(parsed_ip) <> candidate_host THEN
                RETURN FALSE;
            END IF;
            host_is_ip := TRUE;
        END IF;
    EXCEPTION WHEN invalid_text_representation THEN
        IF candidate_host LIKE '[%]' OR candidate_host ~ '^[0-9.]+$' THEN
            RETURN FALSE;
        END IF;
        parsed_ip := NULL;
        host_is_ip := FALSE;
    END;

    IF NOT host_is_ip AND NOT public.site_host_is_valid(candidate_host) THEN
        RETURN FALSE;
    END IF;
    IF candidate_scheme = 'http'
       AND NOT (
           candidate_host = 'localhost'
           OR candidate_host LIKE '%.localhost'
           OR (host_is_ip AND public.site_ip_allows_http(parsed_ip))
       ) THEN
        RETURN FALSE;
    END IF;
    IF candidate_path IS NOT NULL
       AND (candidate_path = '/' OR NOT public.site_path_is_valid(candidate_path)) THEN
        RETURN FALSE;
    END IF;
    RETURN TRUE;
END
$$;

-- Deployment creates a LOGIN role and grants it membership in this least-
-- privilege runtime role. The migration login remains the schema owner.
DO $$
DECLARE
    runtime_role RECORD;
BEGIN
    SELECT * INTO runtime_role FROM pg_roles WHERE rolname = 'app_runtime';
    IF NOT FOUND THEN
        CREATE ROLE app_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
            NOINHERIT NOREPLICATION NOBYPASSRLS;
    ELSIF runtime_role.rolcanlogin
       OR runtime_role.rolsuper
       OR runtime_role.rolcreatedb
       OR runtime_role.rolcreaterole
       OR runtime_role.rolinherit
       OR runtime_role.rolreplication
       OR runtime_role.rolbypassrls THEN
        ALTER ROLE app_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
            NOINHERIT NOREPLICATION NOBYPASSRLS;
    END IF;
END
$$;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO app_runtime;

-- 1. Tenant registry.
CREATE TABLE networks (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    name VARCHAR(160) NOT NULL,
    phone VARCHAR(16) NOT NULL DEFAULT '',
    status VARCHAR(30) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'inactive', 'archived')),
    default_locale VARCHAR(20) NOT NULL DEFAULT 'en',
    default_timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT networks_phone_valid CHECK (
        phone = '' OR phone ~ '^\+[1-9][0-9]{1,14}$'
    )
);
CREATE INDEX networks_name_search_idx ON networks (LOWER(name) text_pattern_ops, id);
CREATE TRIGGER networks_updated_at BEFORE UPDATE ON networks
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TABLE network_meta (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT NOT NULL REFERENCES networks(id) ON DELETE CASCADE,
    meta_key VARCHAR(120) NOT NULL,
    value_kind meta_value_kind NOT NULL,
    value_text TEXT,
    value_integer BIGINT,
    value_decimal NUMERIC,
    value_boolean BOOLEAN,
    value_timestamp TIMESTAMPTZ,
    value_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT network_meta_value_valid CHECK (meta_value_is_valid(
        value_kind, value_text, value_integer, value_decimal,
        value_boolean, value_timestamp, value_json
    )),
    CONSTRAINT network_meta_key_unique UNIQUE (network_id, meta_key)
);
CREATE TRIGGER network_meta_updated_at BEFORE UPDATE ON network_meta
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TABLE sites (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT NOT NULL REFERENCES networks(id) ON DELETE CASCADE ON UPDATE CASCADE,
    name VARCHAR(160) NOT NULL,
    url VARCHAR(2300) NOT NULL,
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(30) NOT NULL DEFAULT 'private'
        CHECK (status IN ('public', 'private', 'inactive', 'archived')),
    default_locale VARCHAR(20) NOT NULL DEFAULT 'en',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT sites_url_valid CHECK (site_url_is_valid(url)),
    CONSTRAINT sites_primary_available CHECK (NOT is_primary OR status IN ('public', 'private')),
    CONSTRAINT sites_network_id_unique UNIQUE (network_id, id)
);
CREATE UNIQUE INDEX sites_url_unique ON sites (url);
CREATE INDEX sites_resolution_idx ON sites (
    site_url_origin(url),
    (LENGTH(site_url_path_prefix(url))) DESC,
    site_url_path_prefix(url),
    id
);
CREATE INDEX sites_host_search_idx
    ON sites (LOWER(site_url_host(url)) text_pattern_ops, id);
CREATE INDEX sites_name_search_idx ON sites (LOWER(name) text_pattern_ops, id);
CREATE UNIQUE INDEX sites_one_primary_per_network ON sites (network_id) WHERE is_primary;

-- A Network's primary root Site is created with the Network and is permanent.
-- The deferred invariant permits the Network and root Site inserts to occur in
-- one transaction while preventing a committed Network without exactly one
-- active root Site. Direct Database administration is subject to the same rule.
CREATE FUNCTION protect_primary_root_site()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' AND OLD.is_primary THEN
        RAISE EXCEPTION 'the primary root Site is permanent';
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.is_primary AND (
        NOT NEW.is_primary OR NEW.network_id IS DISTINCT FROM OLD.network_id
    ) THEN
        RAISE EXCEPTION 'the primary root Site is permanent';
    END IF;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE TRIGGER sites_protect_primary_root
BEFORE UPDATE OR DELETE ON sites
FOR EACH ROW EXECUTE FUNCTION protect_primary_root_site();

CREATE FUNCTION enforce_network_primary_root()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    checked_network_id BIGINT;
    root_count BIGINT;
BEGIN
    IF TG_TABLE_NAME = 'networks' THEN
        checked_network_id := NEW.id;
    ELSIF TG_OP = 'DELETE' THEN
        checked_network_id := OLD.network_id;
    ELSE
        checked_network_id := NEW.network_id;
    END IF;

    IF EXISTS (SELECT 1 FROM networks WHERE id = checked_network_id) THEN
        SELECT COUNT(*) INTO root_count
        FROM sites
        WHERE network_id = checked_network_id
          AND is_primary
          AND status IN ('public', 'private');
        IF root_count <> 1 THEN
            RAISE EXCEPTION 'every Network must retain exactly one available primary root Site';
        END IF;
    END IF;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER networks_require_primary_root
AFTER INSERT OR UPDATE ON networks
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION enforce_network_primary_root();

CREATE CONSTRAINT TRIGGER sites_require_primary_root
AFTER INSERT OR UPDATE OR DELETE ON sites
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION enforce_network_primary_root();
CREATE INDEX sites_network_name_idx ON sites (network_id, name, id);
CREATE TRIGGER sites_updated_at BEFORE UPDATE ON sites
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TABLE site_meta (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    meta_key VARCHAR(120) NOT NULL,
    value_kind meta_value_kind NOT NULL,
    value_text TEXT,
    value_integer BIGINT,
    value_decimal NUMERIC,
    value_boolean BOOLEAN,
    value_timestamp TIMESTAMPTZ,
    value_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT site_meta_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT site_meta_value_valid CHECK (meta_value_is_valid(
        value_kind, value_text, value_integer, value_decimal,
        value_boolean, value_timestamp, value_json
    )),
    CONSTRAINT site_meta_url_alias_valid CHECK (
        LEFT(meta_key, 15) <> 'hostname_alias.'
        AND (
            LEFT(meta_key, 10) <> 'url_alias.'
            OR (
                LENGTH(meta_key) > 10
                AND value_kind = 'text'
                AND site_url_is_valid(value_text)
            )
        )
    ),
    CONSTRAINT site_meta_key_unique UNIQUE (site_id, meta_key)
);
CREATE UNIQUE INDEX site_meta_url_alias_unique
    ON site_meta (value_text)
    WHERE LEFT(meta_key, 10) = 'url_alias.' AND value_kind = 'text';
CREATE INDEX site_meta_url_alias_resolution_idx ON site_meta (
    site_url_origin(value_text),
    (LENGTH(site_url_path_prefix(value_text))) DESC,
    site_url_path_prefix(value_text),
    site_id
)
WHERE LEFT(meta_key, 10) = 'url_alias.' AND value_kind = 'text';
CREATE TRIGGER site_meta_updated_at BEFORE UPDATE ON site_meta
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE FUNCTION reject_site_url_collision() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    -- Cross-table uniqueness cannot be expressed as one PostgreSQL index.
    -- Serialize changes for the same normalized address before checking the
    -- other address authority so concurrent writes cannot create ambiguity.
    IF TG_TABLE_NAME = 'sites' THEN
        PERFORM PG_ADVISORY_XACT_LOCK(HASHTEXTEXTENDED(NEW.url, 0));
        IF EXISTS (
            SELECT 1
            FROM site_meta
            WHERE LEFT(meta_key, 10) = 'url_alias.'
              AND value_kind = 'text'
              AND value_text = NEW.url
        ) THEN
            RAISE EXCEPTION 'Site URL conflicts with a URL alias'
                USING ERRCODE = 'unique_violation';
        END IF;
    ELSIF LEFT(NEW.meta_key, 10) = 'url_alias.' AND NEW.value_kind = 'text' THEN
        PERFORM PG_ADVISORY_XACT_LOCK(HASHTEXTEXTENDED(NEW.value_text, 0));
        IF EXISTS (
            SELECT 1 FROM sites WHERE url = NEW.value_text
        ) THEN
            RAISE EXCEPTION 'URL alias conflicts with a Site URL'
                USING ERRCODE = 'unique_violation';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER sites_url_collision
    BEFORE INSERT OR UPDATE OF url ON sites
    FOR EACH ROW EXECUTE FUNCTION reject_site_url_collision();
CREATE TRIGGER site_meta_url_collision
    BEFORE INSERT OR UPDATE OF meta_key, value_kind, value_text ON site_meta
    FOR EACH ROW EXECUTE FUNCTION reject_site_url_collision();

-- 2. Global users and Network-owned user data.
CREATE TABLE users (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(16),
    password_hash VARCHAR(180),
    failed_password_attempts SMALLINT NOT NULL DEFAULT 0,
    password_locked_until TIMESTAMPTZ,
    display_name VARCHAR(160) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'inactive', 'blocked')),
    locale VARCHAR(20) NOT NULL DEFAULT 'en',
    timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
    is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE,
    email_verified_at TIMESTAMPTZ,
    phone_verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT users_phone_valid CHECK (
        phone IS NULL OR phone ~ '^\+[1-9][0-9]{1,14}$'
    ),
    CONSTRAINT users_password_hash_valid CHECK (
        password_hash IS NULL
        OR password_hash ~ '^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$'
    ),
    CONSTRAINT users_failed_password_attempts_valid CHECK (
        failed_password_attempts BETWEEN 0 AND 32767
    )
);
CREATE UNIQUE INDEX users_email_unique ON users (LOWER(email));
CREATE UNIQUE INDEX users_phone_unique ON users (phone) WHERE phone IS NOT NULL;
CREATE INDEX users_display_name_search_idx
    ON users (LOWER(display_name) text_pattern_ops);
CREATE INDEX users_email_search_idx
    ON users (LOWER(email) text_pattern_ops);
CREATE INDEX users_display_name_order_idx ON users (display_name, id);
CREATE TRIGGER users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE FUNCTION protect_users_platform_admin() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.is_platform_admin IS DISTINCT FROM OLD.is_platform_admin
       AND NOT app_is_platform_admin() THEN
        RAISE EXCEPTION 'only a Platform administrator may change is_platform_admin'
            USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER users_platform_admin_guard
    BEFORE UPDATE OF is_platform_admin ON users
    FOR EACH ROW EXECUTE FUNCTION protect_users_platform_admin();

CREATE TABLE user_session (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(64) NOT NULL,
    client_type VARCHAR(20) NOT NULL CHECK (client_type IN ('web', 'mobile')),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT user_session_token_hash_check CHECK (token_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT user_session_time_valid CHECK (
        expires_at > created_at
        AND (revoked_at IS NULL OR revoked_at >= created_at)
    )
);
CREATE UNIQUE INDEX user_session_token_unique ON user_session (token_hash);
CREATE INDEX user_session_user_active_idx
    ON user_session (user_id, expires_at DESC, id DESC)
    WHERE revoked_at IS NULL;

CREATE TABLE otp (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT REFERENCES networks(id) ON DELETE CASCADE ON UPDATE CASCADE,
    site_id BIGINT NOT NULL,
    purpose VARCHAR(60) NOT NULL,
    channel_type VARCHAR(60) NOT NULL,
    recipient VARCHAR(255) NOT NULL,
    user_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
    target_origin VARCHAR(267),
    code_hash VARCHAR(64) NOT NULL,
    code_challenge VARCHAR(43),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT otp_attempts_bounded CHECK (attempts <= max_attempts),
    CONSTRAINT otp_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT otp_scope_check CHECK (
        (network_id IS NULL AND site_id IS NULL)
        OR network_id IS NOT NULL
    ),
    CONSTRAINT otp_code_hash_check CHECK (code_hash ~ '^[0-9a-f]{64}$'),
    CONSTRAINT otp_time_valid CHECK (
        expires_at > created_at
        AND (consumed_at IS NULL OR consumed_at >= created_at)
    ),
    CONSTRAINT otp_handoff_shape_check CHECK (
        (
            purpose = 'session_handoff'
            AND channel_type = 'browser_redirect'
            AND network_id IS NOT NULL
            AND site_id IS NOT NULL
            AND user_id IS NOT NULL
            AND target_origin IS NOT NULL
            AND target_origin = site_url_origin(target_origin)
            AND site_url_is_valid(target_origin)
            AND code_challenge ~ '^[A-Za-z0-9_-]{43}$'
            AND max_attempts = 1
            AND expires_at > created_at
            AND expires_at <= created_at + INTERVAL '60 seconds'
        )
        OR (
            purpose <> 'session_handoff'
            AND target_origin IS NULL
            AND code_challenge IS NULL
        )
    )
);
CREATE INDEX otp_active_lookup_idx
    ON otp (network_id, site_id, purpose, channel_type, LOWER(recipient), id DESC)
    WHERE consumed_at IS NULL;
CREATE INDEX otp_request_throttle_idx
    ON otp (network_id, site_id, purpose, channel_type, LOWER(recipient), created_at DESC);
CREATE TABLE user_data (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT REFERENCES networks(id) ON DELETE CASCADE ON UPDATE CASCADE,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    record_type VARCHAR(20) NOT NULL DEFAULT 'membership'
        CHECK (record_type IN ('membership', 'field')),
    membership_user_id BIGINT GENERATED ALWAYS AS (
        CASE WHEN record_type = 'membership' THEN user_id END
    ) STORED,
    field_id BIGINT,
    occurrence_path UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    member_slug VARCHAR(120),
    role VARCHAR(30)
        CHECK (role IN ('member', 'administrator')),
    status VARCHAR(30)
        CHECK (status IN ('active', 'inactive', 'blocked')),
    joined_at TIMESTAMPTZ,
    value_kind meta_value_kind,
    value_text TEXT,
    value_integer BIGINT,
    value_decimal NUMERIC,
    value_boolean BOOLEAN,
    value_timestamp TIMESTAMPTZ,
    value_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT user_data_record_valid CHECK (
        (
            record_type = 'membership'
            AND network_id IS NOT NULL
            AND field_id IS NULL
            AND cardinality(occurrence_path) = 0
            AND member_slug IS NOT NULL
            AND role IS NOT NULL
            AND status IS NOT NULL
            AND joined_at IS NOT NULL
            AND value_kind IS NULL
            AND num_nonnulls(
                value_text, value_integer, value_decimal,
                value_boolean, value_timestamp, value_json
            ) = 0
        )
        OR (
            record_type = 'field'
            AND network_id IS NULL
            AND field_id IS NOT NULL
            AND member_slug IS NULL
            AND role IS NULL
            AND status IS NULL
            AND joined_at IS NULL
            AND value_kind IS NOT NULL
            AND meta_value_is_valid(
                value_kind, value_text, value_integer, value_decimal,
                value_boolean, value_timestamp, value_json
            )
        )
    ),
    CONSTRAINT user_data_occurrence_path_valid CHECK (
        cardinality(occurrence_path) <= 4
        AND COALESCE(array_ndims(occurrence_path), 1) = 1
        AND COALESCE(array_lower(occurrence_path, 1), 1) = 1
        AND array_position(occurrence_path, NULL) IS NULL
    ),
    CONSTRAINT user_data_network_membership_user_unique UNIQUE (network_id, membership_user_id),
    CONSTRAINT user_data_id_network_unique UNIQUE NULLS NOT DISTINCT (id, network_id)
);
CREATE UNIQUE INDEX user_data_network_member_slug_unique
    ON user_data (network_id, member_slug) WHERE record_type = 'membership';
CREATE UNIQUE INDEX user_data_user_field_unique
    ON user_data (user_id, field_id, occurrence_path) WHERE record_type = 'field';
CREATE INDEX user_data_network_status_idx
    ON user_data (network_id, status, id) WHERE record_type = 'membership';
CREATE INDEX user_data_network_member_slug_search_idx
    ON user_data (network_id, LOWER(member_slug) text_pattern_ops)
    WHERE record_type = 'membership';
CREATE INDEX user_data_text_value_idx
    ON user_data (field_id, value_text, user_id) WHERE record_type = 'field';
CREATE INDEX user_data_integer_value_idx
    ON user_data (field_id, value_integer, user_id) WHERE record_type = 'field';
CREATE INDEX user_data_decimal_value_idx
    ON user_data (field_id, value_decimal, user_id) WHERE record_type = 'field';
CREATE INDEX user_data_boolean_value_idx
    ON user_data (field_id, value_boolean, user_id) WHERE record_type = 'field';
CREATE INDEX user_data_timestamp_value_idx
    ON user_data (field_id, value_timestamp, user_id) WHERE record_type = 'field';
CREATE TRIGGER user_data_updated_at BEFORE UPDATE ON user_data
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

-- Visible role definitions, scope defaults, and sparse capability decisions.
-- Capability/action definitions and protected authority roles remain compiled.
CREATE TABLE roles (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    scope_type VARCHAR(20) NOT NULL
        CHECK (scope_type IN ('platform', 'network', 'site')),
    network_id BIGINT REFERENCES networks(id) ON DELETE CASCADE ON UPDATE CASCADE,
    site_id BIGINT,
    role_key VARCHAR(80) NOT NULL
        CHECK (
            role_key IN ('admin', 'user', 'guest')
            OR role_key ~ '^custom\.[a-z][a-z0-9]*(?:-[a-z0-9]+)*$'
        ),
    definition_state VARCHAR(20) NOT NULL DEFAULT 'inherit'
        CHECK (definition_state IN ('inherit', 'defined', 'deleted')),
    name VARCHAR(120),
    description VARCHAR(500),
    base_role_key VARCHAR(20)
        CHECK (base_role_key IN ('user', 'guest')),
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT roles_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT roles_scope_shape CHECK (
        (scope_type = 'platform' AND network_id IS NULL AND site_id IS NULL)
        OR (scope_type = 'network' AND network_id IS NOT NULL AND site_id IS NULL)
        OR (scope_type = 'site' AND network_id IS NOT NULL AND site_id IS NOT NULL)
    ),
    CONSTRAINT roles_definition_shape CHECK (
        (definition_state = 'inherit' AND name IS NULL AND description IS NULL AND base_role_key IS NULL AND NOT is_default)
        OR (definition_state = 'deleted' AND name IS NULL AND description IS NULL AND base_role_key IS NULL AND NOT is_default)
        OR (
            definition_state = 'defined'
            AND name IS NOT NULL AND name = BTRIM(name) AND name <> ''
            AND description IS NOT NULL AND description = BTRIM(description)
            AND (
                (role_key = 'guest' AND base_role_key IS NULL)
                OR (role_key = 'user' AND base_role_key = 'guest')
				OR (role_key = 'admin' AND base_role_key = 'user' AND NOT is_default)
                OR (role_key LIKE 'custom.%' AND base_role_key IN ('user', 'guest'))
            )
        )
    ),
    CONSTRAINT roles_scope_key_unique UNIQUE NULLS NOT DISTINCT
        (scope_type, network_id, site_id, role_key)
);
CREATE INDEX roles_resolution_idx
    ON roles (role_key, scope_type, network_id, site_id, id);
CREATE UNIQUE INDEX roles_one_default_per_scope_idx
    ON roles (scope_type, network_id, site_id) NULLS NOT DISTINCT
    WHERE definition_state = 'defined' AND is_default;
CREATE TRIGGER roles_updated_at BEFORE UPDATE ON roles
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

INSERT INTO roles (scope_type, role_key, definition_state, name, description, base_role_key, is_default)
VALUES
	('platform', 'admin', 'defined', 'Administrator', 'Full administration authority for the current Site.', 'user', FALSE),
    ('platform', 'user', 'defined', 'User', 'Standard signed-in access.', 'guest', TRUE),
    ('platform', 'guest', 'defined', 'Guest', 'Default policy for temporary Site access.', NULL, FALSE);

CREATE TABLE role_capabilities (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    role_id BIGINT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    capability_key VARCHAR(160) NOT NULL
        CHECK (capability_key ~ '^[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?:\.[a-z][a-z0-9]*(?:-[a-z0-9]+)*)+$'),
    capability_action VARCHAR(80) NOT NULL
        CHECK (capability_action ~ '^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$'),
    effect BOOLEAN NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT role_capabilities_unique UNIQUE
        (role_id, capability_key, capability_action)
);
CREATE TRIGGER role_capabilities_updated_at BEFORE UPDATE ON role_capabilities
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TABLE role_assignments (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id BIGINT NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
    scope_type VARCHAR(20) NOT NULL CHECK (scope_type IN ('network', 'site')),
    network_id BIGINT REFERENCES networks(id) ON DELETE CASCADE ON UPDATE CASCADE,
    site_id BIGINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT role_assignments_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT role_assignments_scope_shape CHECK (
        (scope_type = 'network' AND network_id IS NOT NULL AND site_id IS NULL)
        OR (scope_type = 'site' AND network_id IS NOT NULL AND site_id IS NOT NULL)
    ),
    CONSTRAINT role_assignments_scope_user_unique UNIQUE NULLS NOT DISTINCT
        (scope_type, network_id, site_id, user_id)
);
CREATE INDEX role_assignments_role_idx ON role_assignments (role_id, scope_type, network_id, site_id);
CREATE INDEX role_assignments_user_idx ON role_assignments (user_id, scope_type, network_id, site_id);
CREATE FUNCTION validate_role_assignment() RETURNS trigger AS $$
DECLARE
	definition roles%ROWTYPE;
BEGIN
	SELECT * INTO definition FROM roles WHERE id = NEW.role_id AND definition_state = 'defined';
	IF NOT FOUND OR definition.role_key = 'guest' THEN
		RAISE EXCEPTION 'role is not assignable';
	END IF;
	IF definition.role_key = 'admin' AND NEW.scope_type <> 'site' THEN
		RAISE EXCEPTION 'Administrator is Site scoped';
	END IF;
	IF definition.scope_type = 'network' AND (NEW.network_id IS DISTINCT FROM definition.network_id) THEN
		RAISE EXCEPTION 'role assignment is outside its Network';
	END IF;
	IF definition.scope_type = 'site' AND (NEW.scope_type <> 'site' OR NEW.network_id IS DISTINCT FROM definition.network_id OR NEW.site_id IS DISTINCT FROM definition.site_id) THEN
		RAISE EXCEPTION 'role assignment is outside its Site';
	END IF;
	RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER role_assignments_validate BEFORE INSERT OR UPDATE ON role_assignments
	FOR EACH ROW EXECUTE FUNCTION validate_role_assignment();
CREATE TRIGGER role_assignments_updated_at BEFORE UPDATE ON role_assignments
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TABLE channels (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT NOT NULL REFERENCES networks(id) ON DELETE CASCADE ON UPDATE CASCADE,
    site_id BIGINT,
    channel_key VARCHAR(120) NOT NULL,
    channel_type VARCHAR(60) NOT NULL,
    driver_key VARCHAR(160) NOT NULL,
    name VARCHAR(160) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'disabled'
        CHECK (status IN ('enabled', 'disabled')),
    sender_identity VARCHAR(255),
    priority SMALLINT NOT NULL DEFAULT 100 CHECK (priority >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT channels_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT channels_id_network_unique UNIQUE (id, network_id),
    CONSTRAINT channels_scope_key_unique UNIQUE NULLS NOT DISTINCT
        (network_id, site_id, channel_key)
);
CREATE INDEX channels_scope_order_idx
    ON channels (network_id, site_id, priority, id);
CREATE TRIGGER channels_updated_at BEFORE UPDATE ON channels
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TABLE channel_meta (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT NOT NULL,
    channel_id BIGINT NOT NULL,
    meta_key VARCHAR(120) NOT NULL,
    value_kind meta_value_kind NOT NULL,
    value_text TEXT,
    value_integer BIGINT,
    value_decimal NUMERIC,
    value_boolean BOOLEAN,
    value_timestamp TIMESTAMPTZ,
    value_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT channel_meta_channel_fk FOREIGN KEY (channel_id, network_id)
        REFERENCES channels(id, network_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT channel_meta_value_valid CHECK (meta_value_is_valid(
        value_kind, value_text, value_integer, value_decimal,
        value_boolean, value_timestamp, value_json
    )),
    CONSTRAINT channel_meta_key_unique UNIQUE (network_id, channel_id, meta_key)
);
CREATE TRIGGER channel_meta_updated_at BEFORE UPDATE ON channel_meta
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TABLE notifications (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT NOT NULL REFERENCES networks(id) ON DELETE CASCADE ON UPDATE CASCADE,
    site_id BIGINT,
    channel_id BIGINT NOT NULL,
    recipient_user_id BIGINT NOT NULL,
    notification_type VARCHAR(80) NOT NULL,
    title VARCHAR(240) NOT NULL,
    body TEXT NOT NULL,
    action_url VARCHAR(2048),
    status VARCHAR(20) NOT NULL DEFAULT 'unread'
        CHECK (status IN ('unread', 'read', 'archived')),
    read_at TIMESTAMPTZ,
    archived_at TIMESTAMPTZ,
    delivery_status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (delivery_status IN ('pending', 'sent', 'delivered', 'failed')),
    sent_at TIMESTAMPTZ,
    delivered_at TIMESTAMPTZ,
    failed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT notifications_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT notifications_channel_fk FOREIGN KEY (channel_id, network_id)
        REFERENCES channels(id, network_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT notifications_recipient_fk FOREIGN KEY (network_id, recipient_user_id)
        REFERENCES user_data(network_id, membership_user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT notifications_status_time_check CHECK (
        (status = 'unread' AND read_at IS NULL AND archived_at IS NULL)
        OR (status = 'read' AND read_at IS NOT NULL AND archived_at IS NULL)
        OR (status = 'archived' AND archived_at IS NOT NULL)
    ),
    CONSTRAINT notifications_content_check CHECK (
        notification_type ~ '^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)+$'
        AND BTRIM(title) <> ''
        AND OCTET_LENGTH(body) <= 16384
        AND (
            action_url IS NULL
            OR (
                action_url LIKE '/%'
                AND action_url NOT LIKE '//%'
                AND POSITION(' ' IN action_url) = 0
                AND POSITION('#' IN action_url) = 0
                AND LENGTH(action_url) <= 500
            )
        )
    ),
    CONSTRAINT notifications_delivery_time_check CHECK (
        (delivery_status = 'pending' AND sent_at IS NULL AND delivered_at IS NULL AND failed_at IS NULL)
        OR (delivery_status = 'sent' AND sent_at IS NOT NULL AND delivered_at IS NULL AND failed_at IS NULL)
        OR (delivery_status = 'delivered' AND sent_at IS NOT NULL AND delivered_at IS NOT NULL AND failed_at IS NULL)
        OR (delivery_status = 'failed' AND sent_at IS NULL AND delivered_at IS NULL AND failed_at IS NOT NULL)
    ),
    CONSTRAINT notifications_id_network_unique UNIQUE (id, network_id)
);
CREATE INDEX notifications_recipient_inbox_idx
    ON notifications (network_id, recipient_user_id, status, id DESC);
CREATE INDEX notifications_recipient_created_idx
    ON notifications (network_id, recipient_user_id, id DESC);
CREATE OR REPLACE FUNCTION protect_notification_member_update()
RETURNS TRIGGER AS $$
BEGIN
    IF NOT app_is_platform_admin() AND (
        NEW.network_id IS DISTINCT FROM OLD.network_id
        OR NEW.site_id IS DISTINCT FROM OLD.site_id
        OR NEW.channel_id IS DISTINCT FROM OLD.channel_id
        OR NEW.recipient_user_id IS DISTINCT FROM OLD.recipient_user_id
        OR NEW.notification_type IS DISTINCT FROM OLD.notification_type
        OR NEW.title IS DISTINCT FROM OLD.title
        OR NEW.body IS DISTINCT FROM OLD.body
        OR NEW.action_url IS DISTINCT FROM OLD.action_url
        OR NEW.delivery_status IS DISTINCT FROM OLD.delivery_status
        OR NEW.sent_at IS DISTINCT FROM OLD.sent_at
        OR NEW.delivered_at IS DISTINCT FROM OLD.delivered_at
        OR NEW.failed_at IS DISTINCT FROM OLD.failed_at
        OR NEW.created_at IS DISTINCT FROM OLD.created_at
    ) THEN
        RAISE EXCEPTION 'notification delivery fields are immutable for recipients';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER notifications_protect_member_update BEFORE UPDATE ON notifications
    FOR EACH ROW EXECUTE FUNCTION protect_notification_member_update();
CREATE TRIGGER notifications_updated_at BEFORE UPDATE ON notifications
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TABLE notification_meta (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT NOT NULL,
    notification_id BIGINT NOT NULL,
    meta_key VARCHAR(120) NOT NULL,
    value_kind meta_value_kind NOT NULL,
    value_text TEXT,
    value_integer BIGINT,
    value_decimal NUMERIC,
    value_boolean BOOLEAN,
    value_timestamp TIMESTAMPTZ,
    value_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT notification_meta_notification_fk FOREIGN KEY (notification_id, network_id)
        REFERENCES notifications(id, network_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT notification_meta_value_valid CHECK (meta_value_is_valid(
        value_kind, value_text, value_integer, value_decimal,
        value_boolean, value_timestamp, value_json
    )),
    CONSTRAINT notification_meta_key_unique UNIQUE (network_id, notification_id, meta_key)
);
CREATE TRIGGER notification_meta_updated_at BEFORE UPDATE ON notification_meta
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

-- 3. Shared structured field definitions.
CREATE TABLE field_groups (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT REFERENCES networks(id) ON DELETE CASCADE ON UPDATE CASCADE,
    site_id BIGINT,
    network_scope_id BIGINT GENERATED ALWAYS AS (COALESCE(network_id, 0)) STORED,
    site_scope_id BIGINT GENERATED ALWAYS AS (COALESCE(site_id, 0)) STORED,
    parent_group_id BIGINT,
    context_key VARCHAR(80) NOT NULL,
    schema_key VARCHAR(100) NOT NULL,
    group_key VARCHAR(100) NOT NULL,
    label VARCHAR(160) NOT NULL,
    description TEXT,
    step_key VARCHAR(100),
    step_label VARCHAR(160),
    step_sort_order INTEGER,
    repeat_minimum_items SMALLINT,
    repeat_initial_items SMALLINT,
    repeat_maximum_items SMALLINT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    status VARCHAR(30) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'inactive')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT field_groups_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT field_groups_scope_valid CHECK (network_id IS NOT NULL OR site_id IS NULL),
    CONSTRAINT field_groups_step_valid CHECK (
        (step_key IS NULL AND step_label IS NULL AND step_sort_order IS NULL)
        OR (step_key IS NOT NULL AND step_label IS NOT NULL AND step_sort_order IS NOT NULL)
    ),
    CONSTRAINT field_groups_repeat_valid CHECK (
        (
            repeat_minimum_items IS NULL
            AND repeat_initial_items IS NULL
            AND repeat_maximum_items IS NULL
        )
        OR (
            repeat_minimum_items BETWEEN 0 AND 100
            AND repeat_initial_items BETWEEN repeat_minimum_items AND 100
            AND repeat_maximum_items BETWEEN repeat_initial_items AND 100
        )
    ),
    CONSTRAINT field_groups_page_repeat_absent CHECK (
        step_key IS NULL
        OR (
            repeat_minimum_items IS NULL
            AND repeat_initial_items IS NULL
            AND repeat_maximum_items IS NULL
        )
    ),
    CONSTRAINT field_groups_scope_key_unique
        UNIQUE NULLS NOT DISTINCT (network_id, site_id, context_key, schema_key, group_key),
    CONSTRAINT field_groups_id_network_site_unique
        UNIQUE NULLS NOT DISTINCT (id, network_id, site_id),
    CONSTRAINT field_groups_parent_scope_unique
        UNIQUE (id, network_scope_id, site_scope_id, context_key, schema_key),
    CONSTRAINT field_groups_parent_fk FOREIGN KEY (
        parent_group_id, network_scope_id, site_scope_id, context_key, schema_key
    ) REFERENCES field_groups(
        id, network_scope_id, site_scope_id, context_key, schema_key
    ) ON DELETE CASCADE
);
CREATE INDEX field_groups_schema_idx
    ON field_groups (network_id, site_id, context_key, schema_key, parent_group_id, sort_order, id);
CREATE INDEX field_groups_list_idx
    ON field_groups (network_id, status, sort_order, id);
CREATE OR REPLACE FUNCTION field_group_repeat_role_is_valid()
RETURNS TRIGGER LANGUAGE plpgsql STABLE AS $$
BEGIN
    IF NEW.repeat_minimum_items IS NOT NULL AND (
        NEW.parent_group_id IS NULL
        OR EXISTS (
            SELECT 1
            FROM field_groups AS parent_group
            WHERE parent_group.id = NEW.parent_group_id
              AND parent_group.parent_group_id IS NULL
        )
    ) THEN
        RAISE EXCEPTION 'schema roots and Page field groups cannot repeat';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER field_groups_repeat_role_check
    BEFORE INSERT OR UPDATE OF parent_group_id, repeat_minimum_items,
        repeat_initial_items, repeat_maximum_items ON field_groups
    FOR EACH ROW EXECUTE FUNCTION field_group_repeat_role_is_valid();
CREATE TRIGGER field_groups_updated_at BEFORE UPDATE ON field_groups
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TABLE fields (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    field_group_id BIGINT NOT NULL,
    root_group_id BIGINT NOT NULL,
    field_key VARCHAR(100) NOT NULL,
    label VARCHAR(160) NOT NULL,
    field_type VARCHAR(30) NOT NULL CHECK (field_type IN (
        'text', 'textarea', 'email', 'phone', 'url', 'password', 'number', 'date',
        'datetime', 'select', 'radio', 'checkbox', 'toggle', 'file', 'hidden'
    )),
    value_kind meta_value_kind NOT NULL,
    is_required BOOLEAN NOT NULL DEFAULT FALSE,
    is_searchable BOOLEAN NOT NULL DEFAULT FALSE,
    repeat_minimum_items SMALLINT,
    repeat_initial_items SMALLINT,
    repeat_maximum_items SMALLINT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    status VARCHAR(30) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'inactive')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fields_group_fk FOREIGN KEY (field_group_id)
        REFERENCES field_groups(id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fields_root_group_fk FOREIGN KEY (root_group_id)
        REFERENCES field_groups(id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fields_schema_key_unique UNIQUE (root_group_id, field_key),
    CONSTRAINT fields_repeat_valid CHECK (
        (
            repeat_minimum_items IS NULL
            AND repeat_initial_items IS NULL
            AND repeat_maximum_items IS NULL
        )
        OR (
            repeat_minimum_items BETWEEN 0 AND 100
            AND repeat_initial_items BETWEEN repeat_minimum_items AND 100
            AND repeat_maximum_items BETWEEN repeat_initial_items AND 100
        )
    )
);
CREATE OR REPLACE FUNCTION field_schema_membership_is_valid()
RETURNS TRIGGER LANGUAGE plpgsql STABLE AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM field_groups AS assigned_group
        JOIN field_groups AS schema_root
          ON schema_root.id = NEW.root_group_id
         AND schema_root.parent_group_id IS NULL
         AND schema_root.network_scope_id = assigned_group.network_scope_id
         AND schema_root.site_scope_id = assigned_group.site_scope_id
         AND schema_root.context_key = assigned_group.context_key
         AND schema_root.schema_key = assigned_group.schema_key
        WHERE assigned_group.id = NEW.field_group_id
    ) THEN
        RAISE EXCEPTION 'field group and root must belong to the same schema';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER fields_schema_membership_check
    BEFORE INSERT OR UPDATE OF field_group_id, root_group_id ON fields
    FOR EACH ROW EXECUTE FUNCTION field_schema_membership_is_valid();
CREATE INDEX fields_group_order_idx ON fields (field_group_id, sort_order, id);
CREATE INDEX fields_group_status_order_idx
    ON fields (field_group_id, status, sort_order, id);
CREATE TRIGGER fields_updated_at BEFORE UPDATE ON fields
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE OR REPLACE FUNCTION field_occurrence_path_is_valid(
    checked_field_id BIGINT,
    checked_path UUID[]
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    WITH RECURSIVE field_definition AS (
        SELECT field.id,
               field.field_group_id,
               field.root_group_id,
               field.repeat_minimum_items
        FROM fields AS field
        WHERE field.id = checked_field_id
    ), group_chain AS (
        SELECT field_group.id,
               field_group.parent_group_id,
               field_group.repeat_minimum_items,
               ARRAY[field_group.id]::BIGINT[] AS visited
        FROM field_definition
        JOIN field_groups AS field_group ON field_group.id = field_definition.field_group_id
        UNION ALL
        SELECT parent_group.id,
               parent_group.parent_group_id,
               parent_group.repeat_minimum_items,
               group_chain.visited || parent_group.id
        FROM group_chain
        JOIN field_groups AS parent_group ON parent_group.id = group_chain.parent_group_id
        WHERE cardinality(group_chain.visited) < 6
          AND NOT parent_group.id = ANY(group_chain.visited)
    ), required_depth AS (
        SELECT COUNT(*) FILTER (
                   WHERE group_chain.repeat_minimum_items IS NOT NULL
                     AND group_chain.id <> field_definition.root_group_id
               )
               + CASE WHEN field_definition.repeat_minimum_items IS NULL THEN 0 ELSE 1 END AS depth,
               BOOL_OR(group_chain.id = field_definition.root_group_id) AS root_reached
        FROM field_definition
        JOIN group_chain ON TRUE
        GROUP BY field_definition.root_group_id, field_definition.repeat_minimum_items
    )
    SELECT COALESCE(
        required_depth.root_reached
        AND cardinality(checked_path) = required_depth.depth,
        FALSE
    )
    FROM required_depth
$$;

ALTER TABLE user_data
    ADD CONSTRAINT user_data_field_fk FOREIGN KEY (field_id)
        REFERENCES fields(id) ON DELETE CASCADE ON UPDATE CASCADE;
CREATE OR REPLACE FUNCTION user_data_field_is_valid()
RETURNS TRIGGER LANGUAGE plpgsql STABLE AS $$
BEGIN
    IF NEW.record_type = 'field' AND NOT EXISTS (
        SELECT 1
        FROM fields AS field
        JOIN field_groups AS schema_root ON schema_root.id = field.root_group_id
        WHERE field.id = NEW.field_id
          AND field.value_kind = NEW.value_kind
          AND schema_root.network_id IS NULL
          AND schema_root.site_id IS NULL
          AND schema_root.context_key = 'profile'
          AND schema_root.schema_key = 'default'
    ) THEN
        RAISE EXCEPTION 'user field value must match a Platform Profile field';
    END IF;
    IF NEW.record_type = 'field'
       AND NOT field_occurrence_path_is_valid(NEW.field_id, NEW.occurrence_path) THEN
        RAISE EXCEPTION 'user field occurrence path does not match its repeat definition';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER user_data_field_check
    BEFORE INSERT OR UPDATE OF record_type, field_id, value_kind, occurrence_path ON user_data
    FOR EACH ROW EXECUTE FUNCTION user_data_field_is_valid();

CREATE TABLE field_meta (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT REFERENCES networks(id) ON DELETE CASCADE ON UPDATE CASCADE,
    field_id BIGINT NOT NULL,
    meta_key VARCHAR(120) NOT NULL,
    value_kind meta_value_kind NOT NULL,
    value_text TEXT,
    value_integer BIGINT,
    value_decimal NUMERIC,
    value_boolean BOOLEAN,
    value_timestamp TIMESTAMPTZ,
    value_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT field_meta_field_fk FOREIGN KEY (field_id)
        REFERENCES fields(id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT field_meta_value_valid CHECK (meta_value_is_valid(
        value_kind, value_text, value_integer, value_decimal,
        value_boolean, value_timestamp, value_json
    )),
    CONSTRAINT field_meta_key_unique UNIQUE NULLS NOT DISTINCT (field_id, network_id, meta_key)
);
CREATE TRIGGER field_meta_updated_at BEFORE UPDATE ON field_meta
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TABLE user_meta (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    meta_key VARCHAR(120) NOT NULL,
    value_kind meta_value_kind NOT NULL,
    value_text TEXT,
    value_integer BIGINT,
    value_decimal NUMERIC,
    value_boolean BOOLEAN,
    value_timestamp TIMESTAMPTZ,
    value_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT user_meta_network_fk FOREIGN KEY (network_id)
        REFERENCES networks(id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT user_meta_value_valid CHECK (meta_value_is_valid(
        value_kind, value_text, value_integer, value_decimal,
        value_boolean, value_timestamp, value_json
    )),
    CONSTRAINT user_meta_key_unique UNIQUE (network_id, user_id, meta_key)
);
CREATE TRIGGER user_meta_updated_at BEFORE UPDATE ON user_meta
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

-- 4. Media and content.
CREATE TABLE assets (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT NOT NULL REFERENCES networks(id) ON DELETE CASCADE ON UPDATE CASCADE,
    site_id BIGINT,
    uploaded_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    object_key VARCHAR(1024) NOT NULL UNIQUE,
    file_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(160) NOT NULL,
    size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0),
    checksum_sha256 VARCHAR(64) NOT NULL CHECK (checksum_sha256 ~ '^[0-9a-f]{64}$'),
    alt_text TEXT CHECK (alt_text IS NULL OR CHAR_LENGTH(alt_text) <= 500),
    status VARCHAR(30) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'deleted')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT assets_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT assets_id_network_site_unique UNIQUE NULLS NOT DISTINCT
        (id, network_id, site_id)
);
CREATE INDEX assets_admin_list_idx
    ON assets (network_id, site_id, status, created_at DESC, id DESC);
CREATE INDEX assets_file_name_search_idx
    ON assets (network_id, site_id, status, LOWER(file_name) text_pattern_ops, id DESC);
CREATE TRIGGER assets_updated_at BEFORE UPDATE ON assets
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

-- A Site icon is an image from that same Site's canonical asset library.
-- The composite key prevents a cross-Site or cross-Network asset reference.
ALTER TABLE sites
    ADD COLUMN icon_asset_id BIGINT,
    ADD CONSTRAINT sites_icon_asset_fk
        FOREIGN KEY (icon_asset_id, network_id, id)
        REFERENCES assets(id, network_id, site_id)
        ON UPDATE CASCADE ON DELETE SET NULL (icon_asset_id);

CREATE SEQUENCE post_translation_group_id_seq;

CREATE TABLE post (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    author_user_id BIGINT,
	post_type VARCHAR(60) NOT NULL DEFAULT 'post',
	locale VARCHAR(20) NOT NULL,
	translation_group_id BIGINT NOT NULL DEFAULT nextval('post_translation_group_id_seq'),
    title VARCHAR(300) NOT NULL,
    slug VARCHAR(180) NOT NULL,
    excerpt TEXT,
    body_markdown TEXT NOT NULL DEFAULT '',
    status VARCHAR(30) NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'published', 'archived')),
	visibility VARCHAR(20) NOT NULL DEFAULT 'public'
		CHECK (visibility IN ('public', 'private')),
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    parent_post_id BIGINT,
    CONSTRAINT post_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT post_author_fk FOREIGN KEY (author_user_id)
        REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
	CONSTRAINT post_site_locale_slug_unique UNIQUE (site_id, locale, slug),
	CONSTRAINT post_site_translation_locale_unique UNIQUE (site_id, translation_group_id, locale),
    CONSTRAINT post_excerpt_bounded CHECK (
        excerpt IS NULL OR CHAR_LENGTH(excerpt) <= 1000
    ),
    CONSTRAINT post_body_markdown_bounded CHECK (
        CHAR_LENGTH(body_markdown) <= 32768
    ),
    CONSTRAINT post_id_network_site_unique UNIQUE (id, network_id, site_id),
    CONSTRAINT post_id_network_unique UNIQUE (id, network_id),
    CONSTRAINT post_parent_fk FOREIGN KEY (parent_post_id, network_id, site_id)
        REFERENCES post(id, network_id, site_id) ON DELETE SET NULL
);
CREATE INDEX post_list_idx
    ON post (network_id, site_id, status, (COALESCE(published_at, created_at)) DESC, id DESC);
CREATE INDEX post_admin_type_list_idx
    ON post (network_id, site_id, post_type, updated_at DESC, id DESC);
CREATE INDEX post_admin_type_status_list_idx
    ON post (network_id, site_id, post_type, status, updated_at DESC, id DESC);
CREATE TRIGGER post_updated_at BEFORE UPDATE ON post
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TABLE post_distribution (
	network_id BIGINT NOT NULL,
	site_id BIGINT NOT NULL,
	post_id BIGINT NOT NULL,
	target_site_id BIGINT NOT NULL,
	created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
	CONSTRAINT post_distribution_post_fk FOREIGN KEY (post_id, network_id, site_id)
		REFERENCES post(id, network_id, site_id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT post_distribution_target_site_fk FOREIGN KEY (network_id, target_site_id)
		REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
	CONSTRAINT post_distribution_distinct_sites CHECK (site_id <> target_site_id),
	CONSTRAINT post_distribution_unique UNIQUE (post_id, target_site_id)
);
CREATE INDEX post_distribution_target_list_idx
	ON post_distribution (network_id, target_site_id, post_id);

CREATE TABLE post_meta (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    post_id BIGINT NOT NULL,
    meta_key VARCHAR(120) NOT NULL,
    value_kind meta_value_kind NOT NULL,
    value_text TEXT,
    value_integer BIGINT,
    value_decimal NUMERIC,
    value_boolean BOOLEAN,
    value_timestamp TIMESTAMPTZ,
    value_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT post_meta_post_fk FOREIGN KEY (post_id, network_id, site_id)
        REFERENCES post(id, network_id, site_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT post_meta_value_valid CHECK (meta_value_is_valid(
        value_kind, value_text, value_integer, value_decimal,
        value_boolean, value_timestamp, value_json
    )),
    CONSTRAINT post_meta_key_unique UNIQUE (post_id, meta_key)
);
CREATE TRIGGER post_meta_updated_at BEFORE UPDATE ON post_meta
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TABLE page_block (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    post_id BIGINT NOT NULL,
    parent_block_id BIGINT,
    block_type VARCHAR(100) NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    content_json JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT page_block_post_fk FOREIGN KEY (post_id, network_id, site_id)
        REFERENCES post(id, network_id, site_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT page_block_id_post_unique UNIQUE (id, post_id),
    CONSTRAINT page_block_parent_fk FOREIGN KEY (parent_block_id, post_id)
        REFERENCES page_block(id, post_id) ON DELETE CASCADE
);
CREATE INDEX page_block_tree_idx ON page_block (network_id, site_id, post_id, parent_block_id, sort_order, id);
CREATE TRIGGER page_block_updated_at BEFORE UPDATE ON page_block
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

-- 5. Taxonomy.
CREATE TABLE term (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT NOT NULL REFERENCES networks(id) ON DELETE CASCADE ON UPDATE CASCADE,
    parent_term_id BIGINT,
    taxonomy VARCHAR(80) NOT NULL,
    name VARCHAR(160) NOT NULL,
    slug VARCHAR(120) NOT NULL,
    description TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    status VARCHAR(30) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'inactive')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT term_network_taxonomy_slug_unique UNIQUE (network_id, taxonomy, slug),
    CONSTRAINT term_id_network_unique UNIQUE (id, network_id),
    CONSTRAINT term_network_id_unique UNIQUE (network_id, id),
    CONSTRAINT term_parent_fk FOREIGN KEY (network_id, parent_term_id)
        REFERENCES term(network_id, id) ON DELETE SET NULL (parent_term_id)
);
CREATE INDEX term_tree_idx ON term (network_id, taxonomy, parent_term_id, sort_order, id);
CREATE TRIGGER term_updated_at BEFORE UPDATE ON term
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TABLE term_meta (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT NOT NULL,
    term_id BIGINT NOT NULL,
    meta_key VARCHAR(120) NOT NULL,
    value_kind meta_value_kind NOT NULL,
    value_text TEXT,
    value_integer BIGINT,
    value_decimal NUMERIC,
    value_boolean BOOLEAN,
    value_timestamp TIMESTAMPTZ,
    value_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT term_meta_term_fk FOREIGN KEY (term_id, network_id)
        REFERENCES term(id, network_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT term_meta_value_valid CHECK (meta_value_is_valid(
        value_kind, value_text, value_integer, value_decimal,
        value_boolean, value_timestamp, value_json
    )),
    CONSTRAINT term_meta_key_unique UNIQUE (term_id, meta_key)
);
CREATE TRIGGER term_meta_updated_at BEFORE UPDATE ON term_meta
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TABLE term_relationship (
    network_id BIGINT NOT NULL,
    term_id BIGINT NOT NULL,
    post_id BIGINT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT term_relationship_term_fk FOREIGN KEY (term_id, network_id)
        REFERENCES term(id, network_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT term_relationship_post_fk FOREIGN KEY (post_id, network_id)
        REFERENCES post(id, network_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT term_relationship_pkey PRIMARY KEY (term_id, post_id)
);
CREATE INDEX term_relationship_post_idx
    ON term_relationship (network_id, post_id, term_id);

-- 6. Scoped settings.
CREATE TABLE setting (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT REFERENCES networks(id) ON DELETE CASCADE ON UPDATE CASCADE,
    site_id BIGINT,
    setting_key VARCHAR(160) NOT NULL,
    value_kind meta_value_kind NOT NULL,
    value_text TEXT,
    value_integer BIGINT,
    value_decimal NUMERIC,
    value_boolean BOOLEAN,
    value_timestamp TIMESTAMPTZ,
    value_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT setting_scope_valid CHECK (site_id IS NULL OR network_id IS NOT NULL),
    CONSTRAINT setting_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT setting_value_valid CHECK (meta_value_is_valid(
        value_kind, value_text, value_integer, value_decimal,
        value_boolean, value_timestamp, value_json
    )),
    CONSTRAINT setting_key_unique UNIQUE NULLS NOT DISTINCT
        (network_id, site_id, setting_key)
);
CREATE TRIGGER setting_updated_at BEFORE UPDATE ON setting
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

-- Plugins, Themes, and Languages are independent scoped lifecycle authorities.
CREATE TABLE plugins (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT REFERENCES networks(id) ON DELETE CASCADE ON UPDATE CASCADE,
    site_id BIGINT,
    plugin_key VARCHAR(160) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'disabled'
        CHECK (status IN ('disabled', 'enabled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT plugins_scope_valid CHECK (site_id IS NULL OR network_id IS NOT NULL),
    CONSTRAINT plugins_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT plugins_scope_key_unique UNIQUE NULLS NOT DISTINCT
        (network_id, site_id, plugin_key)
);
CREATE INDEX plugins_scope_status_idx
    ON plugins (network_id, site_id, status, id);
CREATE TRIGGER plugins_updated_at BEFORE UPDATE ON plugins
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TABLE themes (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT REFERENCES networks(id) ON DELETE CASCADE ON UPDATE CASCADE,
    site_id BIGINT,
    theme_key VARCHAR(160) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'disabled'
        CHECK (status IN ('disabled', 'enabled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT themes_scope_valid CHECK (site_id IS NULL OR network_id IS NOT NULL),
    CONSTRAINT themes_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT themes_scope_key_unique UNIQUE NULLS NOT DISTINCT
        (network_id, site_id, theme_key)
);
CREATE INDEX themes_scope_status_idx
    ON themes (network_id, site_id, status, id);
CREATE UNIQUE INDEX themes_one_enabled_per_scope_idx
    ON themes (network_id, site_id) NULLS NOT DISTINCT
    WHERE status = 'enabled';
CREATE TRIGGER themes_updated_at BEFORE UPDATE ON themes
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TABLE languages (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT REFERENCES networks(id) ON DELETE CASCADE ON UPDATE CASCADE,
    site_id BIGINT,
    language_key VARCHAR(160) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'disabled'
        CHECK (status IN ('disabled', 'enabled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT languages_scope_valid CHECK (site_id IS NULL OR network_id IS NOT NULL),
    CONSTRAINT languages_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT languages_scope_key_unique UNIQUE NULLS NOT DISTINCT
        (network_id, site_id, language_key)
);
CREATE INDEX languages_scope_status_idx
    ON languages (network_id, site_id, status, id);
CREATE TRIGGER languages_updated_at BEFORE UPDATE ON languages
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

-- 7. Forms use the same field-group schema engine as profiles. The form table
-- owns form lifecycle; form_meta owns optional typed behavior; form_data owns
-- immutable, typed field answers grouped by submission_key.
CREATE TABLE form (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    field_group_id BIGINT NOT NULL,
    created_by_user_id BIGINT,
    name VARCHAR(200) NOT NULL,
    slug VARCHAR(160) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'published', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT form_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT form_creator_fk FOREIGN KEY (network_id, created_by_user_id)
        REFERENCES user_data(network_id, membership_user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT form_group_fk FOREIGN KEY (field_group_id, network_id, site_id)
        REFERENCES field_groups(id, network_id, site_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT form_site_slug_unique UNIQUE (site_id, slug),
    CONSTRAINT form_id_network_site_unique UNIQUE (id, network_id, site_id)
);
CREATE OR REPLACE FUNCTION form_field_group_is_valid()
RETURNS TRIGGER LANGUAGE plpgsql STABLE AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM field_groups
        WHERE field_groups.id = NEW.field_group_id
          AND field_groups.network_id = NEW.network_id
          AND field_groups.site_id = NEW.site_id
          AND field_groups.parent_group_id IS NULL
          AND field_groups.context_key = 'form'
    ) THEN
        RAISE EXCEPTION 'form must reference a root Form field group';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER form_field_group_check
    BEFORE INSERT OR UPDATE OF network_id, site_id, field_group_id ON form
    FOR EACH ROW EXECUTE FUNCTION form_field_group_is_valid();
CREATE INDEX form_list_idx ON form (network_id, site_id, status, id DESC);
CREATE TRIGGER form_updated_at BEFORE UPDATE ON form
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TABLE form_meta (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    form_id BIGINT NOT NULL,
    meta_key VARCHAR(120) NOT NULL,
    value_kind meta_value_kind NOT NULL,
    value_text TEXT,
    value_integer BIGINT,
    value_decimal NUMERIC,
    value_boolean BOOLEAN,
    value_timestamp TIMESTAMPTZ,
    value_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT form_meta_form_fk FOREIGN KEY (form_id, network_id, site_id)
        REFERENCES form(id, network_id, site_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT form_meta_value_valid CHECK (meta_value_is_valid(
        value_kind, value_text, value_integer, value_decimal,
        value_boolean, value_timestamp, value_json
    )),
    CONSTRAINT form_meta_key_unique UNIQUE (form_id, meta_key)
);
CREATE TRIGGER form_meta_updated_at BEFORE UPDATE ON form_meta
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE TABLE form_data (
    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    form_id BIGINT NOT NULL,
    submission_key UUID NOT NULL,
    field_id BIGINT NOT NULL,
    occurrence_path UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    submitted_by_user_id BIGINT,
    value_kind meta_value_kind NOT NULL,
    value_text TEXT,
    value_integer BIGINT,
    value_decimal NUMERIC,
    value_boolean BOOLEAN,
    value_timestamp TIMESTAMPTZ,
    value_json JSONB,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT form_data_form_fk FOREIGN KEY (form_id, network_id, site_id)
        REFERENCES form(id, network_id, site_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT form_data_field_fk FOREIGN KEY (field_id)
        REFERENCES fields(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT form_data_submitter_fk FOREIGN KEY (network_id, submitted_by_user_id)
        REFERENCES user_data(network_id, membership_user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT form_data_value_valid CHECK (meta_value_is_valid(
        value_kind, value_text, value_integer, value_decimal,
        value_boolean, value_timestamp, value_json
    )),
    CONSTRAINT form_data_occurrence_path_valid CHECK (
        cardinality(occurrence_path) <= 4
        AND COALESCE(array_ndims(occurrence_path), 1) = 1
        AND COALESCE(array_lower(occurrence_path, 1), 1) = 1
        AND array_position(occurrence_path, NULL) IS NULL
    ),
    CONSTRAINT form_data_submission_field_unique
        UNIQUE (form_id, submission_key, field_id, occurrence_path)
);
CREATE OR REPLACE FUNCTION form_data_field_is_valid()
RETURNS TRIGGER LANGUAGE plpgsql STABLE AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM form
        JOIN fields ON fields.id = NEW.field_id
        WHERE form.id = NEW.form_id
          AND form.network_id = NEW.network_id
          AND form.site_id = NEW.site_id
          AND fields.root_group_id = form.field_group_id
          AND fields.value_kind = NEW.value_kind
    ) THEN
        RAISE EXCEPTION 'form answer field must belong to the form schema';
    END IF;
    IF NOT field_occurrence_path_is_valid(NEW.field_id, NEW.occurrence_path) THEN
        RAISE EXCEPTION 'form answer occurrence path does not match its repeat definition';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER form_data_field_check
    BEFORE INSERT OR UPDATE OF network_id, site_id, form_id, field_id,
        value_kind, occurrence_path ON form_data
    FOR EACH ROW EXECUTE FUNCTION form_data_field_is_valid();
CREATE INDEX form_data_submission_idx
    ON form_data (network_id, site_id, form_id, submission_key, id);
CREATE INDEX form_data_field_text_idx
    ON form_data (network_id, form_id, field_id, value_text, submission_key);
CREATE INDEX form_data_field_integer_idx
    ON form_data (network_id, form_id, field_id, value_integer, submission_key);
CREATE INDEX form_data_field_decimal_idx
    ON form_data (network_id, form_id, field_id, value_decimal, submission_key);
CREATE INDEX form_data_field_boolean_idx
    ON form_data (network_id, form_id, field_id, value_boolean, submission_key);
CREATE INDEX form_data_field_timestamp_idx
    ON form_data (network_id, form_id, field_id, value_timestamp, submission_key);

-- Row-level security: global users are owner-readable; all other mutable data
-- is bounded by its Network. Platform operations explicitly set the trusted
-- app.is_platform_admin transaction flag.
CREATE FUNCTION app_user_network_member(candidate_network_id BIGINT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM user_data
        WHERE user_data.network_id = candidate_network_id
          AND user_data.record_type = 'membership'
          AND user_data.status = 'active'
          AND app_user_matches(user_data.user_id)
    )
$$;

ALTER TABLE networks ENABLE ROW LEVEL SECURITY;
CREATE POLICY networks_read ON networks FOR SELECT
    USING (
        app_is_platform_admin()
        OR app_network_matches(id)
        OR app_user_network_member(id)
    );
CREATE POLICY networks_insert ON networks FOR INSERT
    WITH CHECK (app_is_platform_admin());
CREATE POLICY networks_update ON networks FOR UPDATE
    USING (
        app_is_platform_admin()
        OR (app_is_network_admin() AND app_network_matches(id))
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (app_is_network_admin() AND app_network_matches(id))
    );
CREATE POLICY networks_delete ON networks FOR DELETE
    USING (app_is_platform_admin());

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY users_read ON users FOR SELECT
    USING (
        app_is_platform_admin()
        OR app_is_authentication()
        OR app_user_matches(id)
        OR EXISTS (
            SELECT 1
            FROM user_session AS matched_session
            WHERE matched_session.user_id = users.id
              AND app_session_token_matches(matched_session.token_hash)
              AND matched_session.expires_at > NOW()
              AND matched_session.revoked_at IS NULL
        )
        OR EXISTS (
            SELECT 1 FROM user_data
            WHERE user_data.membership_user_id = users.id
              AND user_data.status = 'active'
              AND app_network_matches(user_data.network_id)
        )
    );
CREATE POLICY users_write ON users FOR ALL
    USING (app_is_platform_admin() OR app_user_matches(id))
    WITH CHECK (app_is_platform_admin() OR app_user_matches(id));

ALTER TABLE sites ENABLE ROW LEVEL SECURITY;
CREATE POLICY sites_read ON sites FOR SELECT
    USING (
        app_is_platform_admin()
        OR app_network_matches(network_id)
        OR app_user_network_member(network_id)
    );
CREATE POLICY sites_write ON sites FOR ALL
    USING (app_is_platform_admin() OR app_network_matches(network_id))
    WITH CHECK (app_is_platform_admin() OR app_network_matches(network_id));

ALTER TABLE user_session ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_session_read ON user_session FOR SELECT
    USING (
        app_is_platform_admin()
        OR app_user_matches(user_id)
        OR app_session_token_matches(token_hash)
    );
CREATE POLICY user_session_insert ON user_session FOR INSERT
    WITH CHECK (app_is_platform_admin() OR app_user_matches(user_id));
CREATE POLICY user_session_update ON user_session FOR UPDATE
    USING (
        app_is_platform_admin()
        OR app_user_matches(user_id)
        OR app_session_token_matches(token_hash)
    )
    WITH CHECK (
        app_is_platform_admin()
        OR app_user_matches(user_id)
        OR app_session_token_matches(token_hash)
    );
CREATE POLICY user_session_delete ON user_session FOR DELETE
    USING (app_is_platform_admin() OR app_user_matches(user_id));

ALTER TABLE otp ENABLE ROW LEVEL SECURITY;
CREATE POLICY otp_access ON otp FOR ALL
    USING (
        app_is_platform_admin()
        OR app_is_authentication()
        OR (network_id IS NOT NULL AND app_network_matches(network_id))
    )
    WITH CHECK (
        app_is_platform_admin()
        OR app_is_authentication()
        OR (network_id IS NOT NULL AND app_network_matches(network_id))
    );

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY notifications_read ON notifications FOR SELECT
    USING (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_user_matches(recipient_user_id))
    );
CREATE POLICY notifications_update ON notifications FOR UPDATE
    USING (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_user_matches(recipient_user_id))
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_user_matches(recipient_user_id))
    );
CREATE POLICY notifications_delete ON notifications FOR DELETE
    USING (app_is_platform_admin());

ALTER TABLE notification_meta ENABLE ROW LEVEL SECURITY;
CREATE POLICY notification_meta_read ON notification_meta FOR SELECT
    USING (app_is_platform_admin());
CREATE POLICY notification_meta_update ON notification_meta FOR UPDATE
    USING (app_is_platform_admin())
    WITH CHECK (app_is_platform_admin());
CREATE POLICY notification_meta_delete ON notification_meta FOR DELETE
    USING (app_is_platform_admin());

ALTER TABLE user_data ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_data_read ON user_data FOR SELECT
    USING (
        app_is_platform_admin()
        OR app_user_matches(user_id)
        OR (
            record_type = 'membership'
            AND app_network_matches(network_id)
        )
    );
CREATE POLICY user_data_write ON user_data FOR ALL
    USING (
        app_is_platform_admin()
        OR (
            record_type = 'membership'
            AND app_network_matches(network_id)
            AND app_user_matches(user_id)
        )
        OR (
            record_type = 'field'
            AND network_id IS NULL
            AND app_user_matches(user_id)
        )
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (
            record_type = 'membership'
            AND app_network_matches(network_id)
            AND app_user_matches(user_id)
        )
        OR (
            record_type = 'field'
            AND network_id IS NULL
            AND app_user_matches(user_id)
        )
    );

ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY roles_read ON roles FOR SELECT
    USING (
        app_is_platform_admin()
        OR scope_type = 'platform'
        OR (network_id IS NOT NULL AND app_network_matches(network_id))
    );
CREATE POLICY roles_write ON roles FOR ALL
    USING (
        app_is_platform_admin()
        OR (app_is_network_admin() AND network_id IS NOT NULL AND app_network_matches(network_id))
        OR (
            app_is_site_admin()
            AND scope_type = 'site'
            AND app_network_matches(network_id)
            AND app_site_matches(site_id)
        )
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (app_is_network_admin() AND network_id IS NOT NULL AND app_network_matches(network_id))
        OR (
            app_is_site_admin()
            AND scope_type = 'site'
            AND app_network_matches(network_id)
            AND app_site_matches(site_id)
        )
    );

ALTER TABLE role_capabilities ENABLE ROW LEVEL SECURITY;
CREATE POLICY role_capabilities_read ON role_capabilities FOR SELECT
    USING (EXISTS (
        SELECT 1 FROM roles WHERE roles.id = role_capabilities.role_id
    ));
CREATE POLICY role_capabilities_write ON role_capabilities FOR ALL
    USING (EXISTS (
        SELECT 1 FROM roles
        WHERE roles.id = role_capabilities.role_id
          AND (
              app_is_platform_admin()
              OR (app_is_network_admin() AND roles.network_id IS NOT NULL AND app_network_matches(roles.network_id))
              OR (
                  app_is_site_admin()
                  AND roles.scope_type = 'site'
                  AND app_network_matches(roles.network_id)
                  AND app_site_matches(roles.site_id)
              )
          )
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM roles
        WHERE roles.id = role_capabilities.role_id
          AND (
              app_is_platform_admin()
              OR (app_is_network_admin() AND roles.network_id IS NOT NULL AND app_network_matches(roles.network_id))
              OR (
                  app_is_site_admin()
                  AND roles.scope_type = 'site'
                  AND app_network_matches(roles.network_id)
                  AND app_site_matches(roles.site_id)
              )
          )
    ));

ALTER TABLE role_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY role_assignments_read ON role_assignments FOR SELECT
    USING (
        app_is_platform_admin()
        OR (network_id IS NOT NULL AND app_network_matches(network_id) AND (app_is_network_admin() OR app_user_matches(user_id)))
        OR (
            app_is_site_admin()
            AND scope_type = 'site'
            AND app_network_matches(network_id)
            AND app_site_matches(site_id)
        )
    );
CREATE POLICY role_assignments_write ON role_assignments FOR ALL
    USING (
        app_is_platform_admin()
        OR (app_is_network_admin() AND network_id IS NOT NULL AND app_network_matches(network_id))
        OR (
            app_is_site_admin()
            AND scope_type = 'site'
            AND app_network_matches(network_id)
            AND app_site_matches(site_id)
        )
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (app_is_network_admin() AND network_id IS NOT NULL AND app_network_matches(network_id))
        OR (
            app_is_site_admin()
            AND scope_type = 'site'
            AND app_network_matches(network_id)
            AND app_site_matches(site_id)
        )
    );

ALTER TABLE setting ENABLE ROW LEVEL SECURITY;
CREATE POLICY setting_access ON setting FOR ALL
    USING (
        app_is_platform_admin()
        OR (network_id IS NOT NULL AND app_network_matches(network_id))
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (network_id IS NOT NULL AND app_network_matches(network_id))
    );

DO $$
DECLARE
    lifecycle_table TEXT;
BEGIN
    FOREACH lifecycle_table IN ARRAY ARRAY['plugins', 'themes', 'languages'] LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', lifecycle_table);
        EXECUTE format(
            'CREATE POLICY %I_read ON %I FOR SELECT USING (app_is_platform_admin() OR network_id IS NULL OR (network_id IS NOT NULL AND app_network_matches(network_id)))',
            lifecycle_table, lifecycle_table
        );
        EXECUTE format(
            'CREATE POLICY %I_write ON %I FOR ALL USING (app_is_platform_admin() OR (app_is_network_admin() AND network_id IS NOT NULL AND app_network_matches(network_id)) OR (current_setting(''app.is_site_admin'', TRUE) = ''true'' AND site_id IS NOT NULL AND app_network_matches(network_id) AND app_site_matches(site_id))) WITH CHECK (app_is_platform_admin() OR (app_is_network_admin() AND network_id IS NOT NULL AND app_network_matches(network_id)) OR (current_setting(''app.is_site_admin'', TRUE) = ''true'' AND site_id IS NOT NULL AND app_network_matches(network_id) AND app_site_matches(site_id)))',
            lifecycle_table, lifecycle_table
        );
    END LOOP;
END $$;

DO $$
DECLARE
    tenant_table TEXT;
BEGIN
    FOREACH tenant_table IN ARRAY ARRAY[
        'network_meta', 'site_meta', 'user_meta', 'post', 'post_meta', 'post_distribution',
        'page_block', 'term', 'term_meta', 'term_relationship', 'form',
        'form_meta', 'form_data'
    ] LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tenant_table);
        EXECUTE format(
            'CREATE POLICY %I_network_access ON %I FOR ALL USING (app_is_platform_admin() OR app_network_matches(network_id)) WITH CHECK (app_is_platform_admin() OR app_network_matches(network_id))',
            tenant_table, tenant_table
        );
    END LOOP;
END $$;

ALTER TABLE channels ENABLE ROW LEVEL SECURITY;
CREATE POLICY channels_admin_access ON channels FOR ALL
    USING (
        app_is_platform_admin()
        OR (app_is_network_admin() AND app_network_matches(network_id))
        OR (app_is_site_admin() AND site_id IS NOT NULL AND app_network_matches(network_id) AND app_site_matches(site_id))
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (app_is_network_admin() AND app_network_matches(network_id))
        OR (app_is_site_admin() AND site_id IS NOT NULL AND app_network_matches(network_id) AND app_site_matches(site_id))
    );

ALTER TABLE channel_meta ENABLE ROW LEVEL SECURITY;
CREATE POLICY channel_meta_admin_access ON channel_meta FOR ALL
    USING (
        app_is_platform_admin()
        OR EXISTS (
            SELECT 1 FROM channels
            WHERE channels.id = channel_meta.channel_id
              AND channels.network_id = channel_meta.network_id
        )
    )
    WITH CHECK (
        app_is_platform_admin()
        OR EXISTS (
            SELECT 1 FROM channels
            WHERE channels.id = channel_meta.channel_id
              AND channels.network_id = channel_meta.network_id
        )
    );

ALTER TABLE field_groups ENABLE ROW LEVEL SECURITY;
CREATE POLICY field_groups_read ON field_groups FOR SELECT
    USING (network_id IS NULL OR app_is_platform_admin() OR app_network_matches(network_id));
CREATE POLICY field_groups_write ON field_groups FOR ALL
    USING (
        app_is_platform_admin()
        OR (
            network_id IS NOT NULL
            AND site_id IS NULL
            AND app_is_network_admin()
            AND app_network_matches(network_id)
        )
        OR (
            site_id IS NOT NULL
            AND app_network_matches(network_id)
            AND app_site_matches(site_id)
            AND (app_is_network_admin() OR app_is_site_admin())
        )
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (
            network_id IS NOT NULL
            AND site_id IS NULL
            AND app_is_network_admin()
            AND app_network_matches(network_id)
        )
        OR (
            site_id IS NOT NULL
            AND app_network_matches(network_id)
            AND app_site_matches(site_id)
            AND (app_is_network_admin() OR app_is_site_admin())
        )
    );

ALTER TABLE fields ENABLE ROW LEVEL SECURITY;
CREATE POLICY fields_read ON fields FOR SELECT
    USING (EXISTS (
        SELECT 1 FROM field_groups
        WHERE field_groups.id = fields.root_group_id
    ));
CREATE POLICY fields_write ON fields FOR ALL
    USING (EXISTS (
        SELECT 1 FROM field_groups
        WHERE field_groups.id = fields.root_group_id
          AND (
              app_is_platform_admin()
              OR (
                  field_groups.network_id IS NOT NULL
                  AND field_groups.site_id IS NULL
                  AND app_is_network_admin()
                  AND app_network_matches(field_groups.network_id)
              )
              OR (
                  field_groups.site_id IS NOT NULL
                  AND app_network_matches(field_groups.network_id)
                  AND app_site_matches(field_groups.site_id)
                  AND (app_is_network_admin() OR app_is_site_admin())
              )
          )
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM field_groups
        WHERE field_groups.id = fields.root_group_id
          AND (
              app_is_platform_admin()
              OR (
                  field_groups.network_id IS NOT NULL
                  AND field_groups.site_id IS NULL
                  AND app_is_network_admin()
                  AND app_network_matches(field_groups.network_id)
              )
              OR (
                  field_groups.site_id IS NOT NULL
                  AND app_network_matches(field_groups.network_id)
                  AND app_site_matches(field_groups.site_id)
                  AND (app_is_network_admin() OR app_is_site_admin())
              )
          )
    ));

ALTER TABLE field_meta ENABLE ROW LEVEL SECURITY;
CREATE POLICY field_meta_read ON field_meta FOR SELECT
    USING (network_id IS NULL OR app_is_platform_admin() OR app_network_matches(network_id));
CREATE POLICY field_meta_write ON field_meta FOR ALL
    USING (
        app_is_platform_admin()
        OR (
            network_id IS NOT NULL
            AND app_is_network_admin()
            AND app_network_matches(network_id)
        )
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (
            network_id IS NOT NULL
            AND app_is_network_admin()
            AND app_network_matches(network_id)
        )
    );

ALTER TABLE assets ENABLE ROW LEVEL SECURITY;
CREATE POLICY assets_read ON assets FOR SELECT
    USING (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_site_matches(site_id))
    );
CREATE POLICY assets_write ON assets FOR ALL
    USING (
        app_is_platform_admin()
        OR (
            app_is_network_admin()
            AND app_network_matches(network_id)
            AND app_site_matches(site_id)
        )
		OR (
			current_setting('app.is_site_admin', TRUE) = 'true'
			AND app_network_matches(network_id)
			AND app_site_matches(site_id)
		)
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (
            app_is_network_admin()
            AND app_network_matches(network_id)
            AND app_site_matches(site_id)
        )
		OR (
			current_setting('app.is_site_admin', TRUE) = 'true'
			AND app_network_matches(network_id)
			AND app_site_matches(site_id)
		)
    );

-- Force RLS on every application table, including for its owner.
DO $$
DECLARE
    app_table TEXT;
BEGIN
    FOREACH app_table IN ARRAY ARRAY[
        'networks', 'network_meta', 'sites', 'site_meta', 'users', 'user_session', 'otp',
		'user_data', 'user_meta', 'roles', 'role_capabilities', 'role_assignments', 'field_groups', 'fields', 'field_meta',
		'assets', 'post', 'post_meta', 'post_distribution', 'page_block', 'setting', 'plugins', 'themes', 'languages', 'term',
        'term_meta', 'term_relationship', 'form', 'form_meta', 'form_data',
        'channels', 'channel_meta', 'notifications', 'notification_meta'
    ] LOOP
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', app_table);
    END LOOP;
END $$;

-- Theme resolution happens before tenant context exists. For each theme key,
-- the nearest explicit row wins; the nearest enabled theme then owns the Site
-- presentation. A missing row is handled by the compiled safe default.
CREATE FUNCTION effective_site_theme_key(target_network_id BIGINT, target_site_id BIGINT)
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT effective.theme_key
    FROM (
        SELECT DISTINCT ON (candidate.theme_key)
               candidate.theme_key,
               candidate.status,
               CASE
                   WHEN candidate.site_id = target_site_id THEN 3
                   WHEN candidate.network_id = target_network_id THEN 2
                   ELSE 1
               END AS scope_priority
        FROM themes AS candidate
        WHERE (
              (candidate.network_id IS NULL AND candidate.site_id IS NULL)
              OR (candidate.network_id = target_network_id AND candidate.site_id IS NULL)
              OR (candidate.network_id = target_network_id AND candidate.site_id = target_site_id)
          )
        ORDER BY candidate.theme_key, scope_priority DESC
    ) AS effective
    WHERE effective.status = 'enabled'
    ORDER BY effective.scope_priority DESC, effective.theme_key
    LIMIT 1
$$;
REVOKE ALL ON FUNCTION effective_site_theme_key(BIGINT, BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION effective_site_theme_key(BIGINT, BIGINT) TO app_runtime;

-- URL resolution is available before tenant context exists. Primary URLs live
-- on sites; optional full canonical URL aliases live once in site_meta.
CREATE VIEW active_site_resolution
WITH (security_barrier = TRUE)
AS
SELECT site.url,
       site_url_origin(site.url) AS origin,
       site_url_path_prefix(site.url) AS path_prefix,
       site.network_id::TEXT AS network_id,
       site.id::TEXT AS site_id,
       network.name AS network_name,
       site.name AS site_name,
       site.is_primary,
       site.status,
       effective_site_theme_key(site.network_id, site.id) AS theme_key,
       COALESCE((CASE WHEN site.icon_asset_id IS NULL THEN NULL
            ELSE '/api/v1/assets/' || site.icon_asset_id::TEXT || '/content'
       END)::TEXT, '') AS icon_url
FROM sites AS site
JOIN networks AS network ON network.id = site.network_id
WHERE site.status IN ('public', 'private') AND network.status = 'active'
UNION ALL
SELECT site.url,
       site_url_origin(alias.value_text) AS origin,
       site_url_path_prefix(alias.value_text) AS path_prefix,
       site.network_id::TEXT AS network_id,
       site.id::TEXT AS site_id,
       network.name AS network_name,
       site.name AS site_name,
       site.is_primary,
       site.status,
       effective_site_theme_key(site.network_id, site.id) AS theme_key,
       COALESCE((CASE WHEN site.icon_asset_id IS NULL THEN NULL
            ELSE '/api/v1/assets/' || site.icon_asset_id::TEXT || '/content'
       END)::TEXT, '') AS icon_url
FROM site_meta AS alias
JOIN sites AS site ON site.id = alias.site_id AND site.network_id = alias.network_id
JOIN networks AS network ON network.id = site.network_id
WHERE LEFT(alias.meta_key, 10) = 'url_alias.'
  AND alias.value_kind = 'text'
  AND site.status IN ('public', 'private')
  AND network.status = 'active';

REVOKE ALL ON active_site_resolution FROM PUBLIC;
GRANT SELECT ON active_site_resolution TO app_runtime;

CREATE VIEW platform_applied_migration
WITH (security_barrier = TRUE)
AS
SELECT version AS version_id, applied_at
FROM schema_migrations;

REVOKE ALL ON platform_applied_migration FROM PUBLIC;
GRANT SELECT ON platform_applied_migration TO app_runtime;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_runtime;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO app_runtime;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO app_runtime;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO app_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT EXECUTE ON FUNCTIONS TO app_runtime;

REVOKE ALL ON schema_migrations FROM PUBLIC;
REVOKE ALL ON schema_migrations FROM app_runtime;

-- +migrate Down
DROP SCHEMA public CASCADE;
CREATE SCHEMA public;
