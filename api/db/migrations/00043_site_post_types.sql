-- +migrate Up
-- Site post-type rows are complete effective definitions. Compiled Core/Plugin
-- definitions remain the defaults when no Site row exists.

CREATE TABLE site_post_type (
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    post_type VARCHAR(60) NOT NULL CHECK (post_type ~ '^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$'),
    code_owner VARCHAR(160),
    capability_key VARCHAR(160) NOT NULL CHECK (capability_key ~ '^[a-z][a-z0-9]*(?:[-.][a-z0-9]+)*$'),
    plural_label VARCHAR(120) NOT NULL,
    singular_label VARCHAR(120) NOT NULL,
    add_label VARCHAR(120) NOT NULL,
    edit_label VARCHAR(120) NOT NULL,
    view_label VARCHAR(120) NOT NULL,
    search_label VARCHAR(120) NOT NULL,
    not_found_label VARCHAR(120) NOT NULL,
    description VARCHAR(4000) NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_public BOOLEAN NOT NULL DEFAULT TRUE,
    hierarchical BOOLEAN NOT NULL DEFAULT FALSE,
    rewrite_base VARCHAR(60) NOT NULL DEFAULT '' CHECK (rewrite_base ~ '^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$'),
    editor_features VARCHAR(80)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(80)[],
    taxonomies VARCHAR(80)[] NOT NULL DEFAULT ARRAY[]::VARCHAR(80)[],
    menu_order INTEGER NOT NULL DEFAULT 100 CHECK (menu_order BETWEEN 0 AND 1000000),
    show_ui BOOLEAN NOT NULL DEFAULT TRUE,
    show_in_menu BOOLEAN NOT NULL DEFAULT TRUE,
    show_in_nav_menus BOOLEAN NOT NULL DEFAULT TRUE,
    show_in_admin_bar BOOLEAN NOT NULL DEFAULT TRUE,
    show_in_rest BOOLEAN NOT NULL DEFAULT TRUE,
    rest_base VARCHAR(120) NOT NULL CHECK (rest_base ~ '^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$'),
    menu_icon VARCHAR(512),
    has_archive BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (network_id, site_id, post_type),
    CONSTRAINT site_post_type_site_fk FOREIGN KEY (network_id, site_id)
        REFERENCES sites(network_id, id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT site_post_type_arrays_bounded CHECK (
        cardinality(editor_features) <= 32
        AND cardinality(taxonomies) <= 32
        AND array_position(editor_features, NULL) IS NULL
        AND array_position(taxonomies, NULL) IS NULL
    )
);

CREATE INDEX site_post_type_active_menu_idx
    ON site_post_type (network_id, site_id, is_active, menu_order, post_type);
CREATE TRIGGER site_post_type_updated_at BEFORE UPDATE ON site_post_type
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

ALTER TABLE site_post_type ENABLE ROW LEVEL SECURITY;
CREATE POLICY site_post_type_scope ON site_post_type FOR ALL
    USING (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)))
    WITH CHECK (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)));
ALTER TABLE site_post_type FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON site_post_type TO app_runtime;

CREATE TABLE post_field_value (
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    post_id BIGINT NOT NULL,
    field_id BIGINT NOT NULL,
    occurrence_path UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
    value_kind meta_value_kind NOT NULL,
    value_text TEXT,
    value_integer BIGINT,
    value_decimal NUMERIC,
    value_boolean BOOLEAN,
    value_timestamp TIMESTAMPTZ,
    value_json JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (post_id, field_id, occurrence_path),
    CONSTRAINT post_field_value_post_fk FOREIGN KEY (post_id, network_id, site_id)
        REFERENCES post(id, network_id, site_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT post_field_value_field_fk FOREIGN KEY (field_id)
        REFERENCES fields(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT post_field_value_valid CHECK (meta_value_is_valid(
        value_kind, value_text, value_integer, value_decimal,
        value_boolean, value_timestamp, value_json
    )),
    CONSTRAINT post_field_value_occurrence_valid CHECK (
        cardinality(occurrence_path) <= 4
        AND COALESCE(array_ndims(occurrence_path), 1) = 1
        AND COALESCE(array_lower(occurrence_path, 1), 1) = 1
        AND array_position(occurrence_path, NULL) IS NULL
    )
);
CREATE INDEX post_field_value_field_text_idx
    ON post_field_value (network_id, site_id, field_id, value_text, post_id);
CREATE TRIGGER post_field_value_updated_at BEFORE UPDATE ON post_field_value
    FOR EACH ROW EXECUTE FUNCTION update_timestamp();

CREATE OR REPLACE FUNCTION post_field_value_definition_is_valid()
RETURNS TRIGGER LANGUAGE plpgsql STABLE AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM post
        JOIN fields ON fields.id = NEW.field_id AND fields.status = 'active'
        JOIN field_groups AS root ON root.id = fields.root_group_id
        WHERE post.id = NEW.post_id
          AND post.network_id = NEW.network_id
          AND post.site_id = NEW.site_id
          AND root.network_id = post.network_id
          AND root.site_id = post.site_id
          AND root.context_key = 'post'
          AND root.schema_key = post.post_type
          AND root.parent_group_id IS NULL
          AND root.status = 'active'
          AND fields.value_kind = NEW.value_kind
    ) THEN
        RAISE EXCEPTION 'post field value must match the active post-type field schema';
    END IF;
    IF NOT field_occurrence_path_is_valid(NEW.field_id, NEW.occurrence_path) THEN
        RAISE EXCEPTION 'post field occurrence path does not match its repeat definition';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER post_field_value_definition_check
    BEFORE INSERT OR UPDATE OF network_id, site_id, post_id, field_id,
        value_kind, occurrence_path ON post_field_value
    FOR EACH ROW EXECUTE FUNCTION post_field_value_definition_is_valid();

ALTER TABLE post_field_value ENABLE ROW LEVEL SECURITY;
CREATE POLICY post_field_value_scope ON post_field_value FOR ALL
    USING (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)))
    WITH CHECK (app_is_platform_admin() OR (app_network_matches(network_id) AND app_site_matches(site_id)));
ALTER TABLE post_field_value FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON post_field_value TO app_runtime;

-- +migrate Down
DROP TABLE post_field_value;
DROP FUNCTION post_field_value_definition_is_valid();
DROP TABLE site_post_type;
