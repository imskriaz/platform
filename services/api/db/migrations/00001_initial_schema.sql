-- +goose Up
-- SQL migration for Nexus Platform schema based on db.dbml

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Universal updated_at trigger function
CREATE OR REPLACE FUNCTION update_timestamp()
RETURNS TRIGGER AS $$
BEGIN
   NEW.updated_at = NOW();
   RETURN NEW;
END;
$$ language 'plpgsql';

-- 1. entity
CREATE TABLE entity (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    network_id UUID,
    kind VARCHAR(40) NOT NULL,
    owner_entity_id UUID REFERENCES entity(id),
    status VARCHAR(30) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

ALTER TABLE entity ENABLE ROW LEVEL SECURITY;
CREATE POLICY entity_isolation_policy ON entity
    FOR ALL
    USING (network_id IS NULL OR network_id::text = current_setting('app.network_id', true));

-- 2. network
CREATE TABLE network (
    entity_id UUID PRIMARY KEY REFERENCES entity(id),
    name VARCHAR(160) NOT NULL,
    slug VARCHAR(100) NOT NULL UNIQUE,
    status VARCHAR(30) NOT NULL DEFAULT 'active',
    default_locale VARCHAR(20) NOT NULL DEFAULT 'en',
    default_timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. site
CREATE TABLE site (
    entity_id UUID PRIMARY KEY REFERENCES entity(id),
    network_id UUID NOT NULL REFERENCES entity(id),
    name VARCHAR(160) NOT NULL,
    slug VARCHAR(100) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'active',
    default_locale VARCHAR(20) NOT NULL DEFAULT 'en',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT site_network_slug_unique UNIQUE (network_id, slug)
);

ALTER TABLE site ENABLE ROW LEVEL SECURITY;
CREATE POLICY site_isolation_policy ON site
    FOR ALL
    USING (network_id::text = current_setting('app.network_id', true));

-- 4. site_domain
CREATE TABLE site_domain (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    site_id UUID NOT NULL REFERENCES site(entity_id),
    hostname VARCHAR(253) NOT NULL UNIQUE,
    status VARCHAR(30) NOT NULL DEFAULT 'pending',
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. schema_def
CREATE TABLE schema_def (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    network_id UUID NOT NULL REFERENCES entity(id),
    schema_key VARCHAR(100) NOT NULL,
    version INT NOT NULL DEFAULT 1,
    name VARCHAR(160) NOT NULL,
    description TEXT,
    is_locked BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT schema_def_key_ver_unique UNIQUE (network_id, schema_key, version)
);

ALTER TABLE schema_def ENABLE ROW LEVEL SECURITY;
CREATE POLICY schema_def_isolation ON schema_def FOR ALL USING (network_id::text = current_setting('app.network_id', true));

-- 6. field_def
CREATE TABLE field_def (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    schema_def_id UUID NOT NULL REFERENCES schema_def(id) ON DELETE CASCADE,
    field_key VARCHAR(100) NOT NULL,
    name VARCHAR(160) NOT NULL,
    data_type VARCHAR(40) NOT NULL,
    is_required BOOLEAN NOT NULL DEFAULT FALSE,
    is_unique BOOLEAN NOT NULL DEFAULT FALSE,
    is_searchable BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT field_def_schema_key_unique UNIQUE (schema_def_id, field_key)
);

-- 7. type_def
CREATE TABLE type_def (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    network_id UUID NOT NULL REFERENCES entity(id),
    target_kind VARCHAR(40) NOT NULL,
    type_key VARCHAR(100) NOT NULL,
    name VARCHAR(160) NOT NULL,
    schema_def_id UUID REFERENCES schema_def(id),
    workflow_def_id UUID,
    is_searchable BOOLEAN NOT NULL DEFAULT TRUE,
    is_commerce_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(30) NOT NULL DEFAULT 'active',
    CONSTRAINT type_def_kind_key_unique UNIQUE (network_id, target_kind, type_key)
);

ALTER TABLE type_def ENABLE ROW LEVEL SECURITY;
CREATE POLICY type_def_isolation ON type_def FOR ALL USING (network_id::text = current_setting('app.network_id', true));

-- 8. entity_field_value
CREATE TABLE entity_field_value (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    network_id UUID NOT NULL REFERENCES entity(id),
    subject_entity_id UUID NOT NULL REFERENCES entity(id) ON DELETE CASCADE,
    field_def_id UUID NOT NULL REFERENCES field_def(id),
    value_string TEXT,
    value_number NUMERIC(18, 4),
    value_boolean BOOLEAN,
    value_timestamp TIMESTAMPTZ,
    value_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT entity_field_value_unique UNIQUE (subject_entity_id, field_def_id)
);

ALTER TABLE entity_field_value ENABLE ROW LEVEL SECURITY;
CREATE POLICY efv_isolation ON entity_field_value FOR ALL USING (network_id::text = current_setting('app.network_id', true));

-- 9. post
CREATE TABLE post (
    entity_id UUID PRIMARY KEY REFERENCES entity(id),
    network_id UUID NOT NULL REFERENCES entity(id),
    site_id UUID REFERENCES site(entity_id),
    type_def_id UUID NOT NULL REFERENCES type_def(id),
    title VARCHAR(300) NOT NULL,
    slug VARCHAR(200) NOT NULL,
    body_markdown TEXT,
    status VARCHAR(30) NOT NULL DEFAULT 'draft',
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE post ENABLE ROW LEVEL SECURITY;
CREATE POLICY post_isolation ON post FOR ALL USING (network_id::text = current_setting('app.network_id', true));

-- 10. outbox_event
CREATE TABLE outbox_event (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    network_id UUID NOT NULL,
    event_type VARCHAR(120) NOT NULL,
    aggregate_type VARCHAR(60) NOT NULL,
    aggregate_id UUID NOT NULL,
    payload JSONB NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'pending',
    retry_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ
);

ALTER TABLE outbox_event ENABLE ROW LEVEL SECURITY;
CREATE POLICY outbox_isolation ON outbox_event FOR ALL USING (network_id::text = current_setting('app.network_id', true));

-- +goose Down
DROP TABLE IF EXISTS outbox_event CASCADE;
DROP TABLE IF EXISTS post CASCADE;
DROP TABLE IF EXISTS entity_field_value CASCADE;
DROP TABLE IF EXISTS type_def CASCADE;
DROP TABLE IF EXISTS field_def CASCADE;
DROP TABLE IF EXISTS schema_def CASCADE;
DROP TABLE IF EXISTS site_domain CASCADE;
DROP TABLE IF EXISTS site CASCADE;
DROP TABLE IF EXISTS network CASCADE;
DROP TABLE IF EXISTS entity CASCADE;
