-- +goose Up
-- Migration for Terms, Locations, Assets and Search Document Projection

-- 1. term (Hierarchical taxonomy/tags)
CREATE TABLE term (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    network_id UUID NOT NULL REFERENCES entity(id),
    parent_term_id UUID REFERENCES term(id),
    taxonomy VARCHAR(60) NOT NULL DEFAULT 'tag', -- tag, category, skill, industry
    name VARCHAR(160) NOT NULL,
    slug VARCHAR(120) NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT term_network_taxonomy_slug_unique UNIQUE (network_id, taxonomy, slug)
);

ALTER TABLE term ENABLE ROW LEVEL SECURITY;
CREATE POLICY term_isolation ON term FOR ALL USING (network_id::text = current_setting('app.network_id', true));

-- 2. location
CREATE TABLE location (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    network_id UUID REFERENCES entity(id),
    address_line_1 VARCHAR(255),
    address_line_2 VARCHAR(255),
    city VARCHAR(100),
    state_province VARCHAR(100),
    postal_code VARCHAR(30),
    country_code VARCHAR(2) NOT NULL DEFAULT 'US',
    latitude NUMERIC(10, 7),
    longitude NUMERIC(10, 7),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. entity_location
CREATE TABLE entity_location (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    network_id UUID NOT NULL REFERENCES entity(id),
    subject_entity_id UUID NOT NULL REFERENCES entity(id) ON DELETE CASCADE,
    location_id UUID NOT NULL REFERENCES location(id) ON DELETE CASCADE,
    location_label VARCHAR(60) NOT NULL DEFAULT 'primary', -- primary, hq, billing, shipping
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE entity_location ENABLE ROW LEVEL SECURITY;
CREATE POLICY entity_location_isolation ON entity_location FOR ALL USING (network_id::text = current_setting('app.network_id', true));

-- 4. asset
CREATE TABLE asset (
    entity_id UUID PRIMARY KEY REFERENCES entity(id),
    network_id UUID NOT NULL REFERENCES entity(id),
    storage_provider VARCHAR(40) NOT NULL DEFAULT 'minio',
    bucket_name VARCHAR(100) NOT NULL,
    object_key VARCHAR(500) NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    mime_type VARCHAR(120) NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    checksum_sha256 VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE asset ENABLE ROW LEVEL SECURITY;
CREATE POLICY asset_isolation ON asset FOR ALL USING (network_id::text = current_setting('app.network_id', true));

-- 5. search_document (Rebuildable FTS search projection)
CREATE TABLE search_document (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    network_id UUID NOT NULL REFERENCES entity(id),
    subject_entity_id UUID NOT NULL REFERENCES entity(id) ON DELETE CASCADE,
    entity_kind VARCHAR(40) NOT NULL,
    title VARCHAR(300) NOT NULL,
    content_text TEXT,
    tsv_content TSVECTOR,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT search_doc_subject_unique UNIQUE (subject_entity_id)
);

ALTER TABLE search_document ENABLE ROW LEVEL SECURITY;
CREATE POLICY search_document_isolation ON search_document FOR ALL USING (network_id::text = current_setting('app.network_id', true));

-- Create GIN index for fast full-text search
CREATE INDEX search_document_tsv_idx ON search_document USING GIN (tsv_content);

-- +goose Down
DROP TABLE IF EXISTS search_document CASCADE;
DROP TABLE IF EXISTS asset CASCADE;
DROP TABLE IF EXISTS entity_location CASCADE;
DROP TABLE IF EXISTS location CASCADE;
DROP TABLE IF EXISTS term CASCADE;
