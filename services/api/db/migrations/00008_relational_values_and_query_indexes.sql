-- +goose Up
-- Keep queryable profile policy and value data relational, enforce content slug
-- uniqueness at the database boundary, and index current operational paths.

ALTER TABLE profile_field_policy
    ADD CONSTRAINT profile_field_policy_id_network_unique UNIQUE (id, network_id);

CREATE TABLE profile_field_visibility_option (
    policy_id BIGINT NOT NULL,
    network_id BIGINT NOT NULL REFERENCES network(entity_id),
    visibility VARCHAR(20) NOT NULL,
    sort_order SMALLINT NOT NULL,
    CONSTRAINT profile_field_visibility_option_pkey PRIMARY KEY (policy_id, visibility),
    CONSTRAINT profile_field_visibility_option_order_unique UNIQUE (policy_id, sort_order),
    CONSTRAINT profile_field_visibility_option_policy_fk
        FOREIGN KEY (policy_id, network_id)
        REFERENCES profile_field_policy(id, network_id)
        ON DELETE CASCADE,
    CONSTRAINT profile_field_visibility_option_value_check
        CHECK (visibility IN ('public', 'network', 'private')),
    CONSTRAINT profile_field_visibility_option_order_check CHECK (sort_order >= 0)
);

INSERT INTO profile_field_visibility_option (policy_id, network_id, visibility, sort_order)
SELECT policy.id,
       policy.network_id,
       option.value,
       option.ordinality - 1
FROM profile_field_policy AS policy
CROSS JOIN LATERAL jsonb_array_elements_text(policy.allowed_visibility)
    WITH ORDINALITY AS option(value, ordinality);

ALTER TABLE profile_field_policy DROP COLUMN allowed_visibility;

ALTER TABLE profile_field_visibility_option ENABLE ROW LEVEL SECURITY;
CREATE POLICY profile_field_visibility_option_tenant_policy
    ON profile_field_visibility_option
    FOR ALL
    USING (app_is_platform_admin() OR app_network_matches(network_id))
    WITH CHECK (app_is_platform_admin() OR app_network_matches(network_id));
ALTER TABLE profile_field_visibility_option FORCE ROW LEVEL SECURITY;

CREATE FUNCTION validate_profile_field_policy_visibility(candidate_policy_id BIGINT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM profile_field_visibility_option AS option
        WHERE option.policy_id = candidate_policy_id
    )
    AND NOT EXISTS (
        SELECT 1
        FROM profile_field_policy AS policy
        WHERE policy.id = candidate_policy_id
          AND policy.default_visibility IS NOT NULL
          AND NOT EXISTS (
              SELECT 1
              FROM profile_field_visibility_option AS option
              WHERE option.policy_id = policy.id
                AND option.visibility = policy.default_visibility
          )
    )
$$;

-- +goose StatementBegin
CREATE FUNCTION enforce_profile_field_policy_visibility()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NOT validate_profile_field_policy_visibility(NEW.id) THEN
        RAISE EXCEPTION 'profile field policy % requires at least one visibility option and its default must be allowed', NEW.id;
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION enforce_profile_field_visibility_option()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    candidate_policy_id BIGINT := COALESCE(NEW.policy_id, OLD.policy_id);
BEGIN
    IF EXISTS (SELECT 1 FROM profile_field_policy WHERE id = candidate_policy_id)
       AND NOT validate_profile_field_policy_visibility(candidate_policy_id) THEN
        RAISE EXCEPTION 'profile field policy % requires at least one visibility option and its default must be allowed', candidate_policy_id;
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

CREATE CONSTRAINT TRIGGER profile_field_policy_visibility_check
AFTER INSERT OR UPDATE OF default_visibility ON profile_field_policy
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION enforce_profile_field_policy_visibility();

CREATE CONSTRAINT TRIGGER profile_field_visibility_option_policy_check
AFTER INSERT OR UPDATE OR DELETE ON profile_field_visibility_option
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION enforce_profile_field_visibility_option();

-- +goose StatementBegin
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM profile_field_policy AS policy
        WHERE NOT validate_profile_field_policy_visibility(policy.id)
    ) THEN
        RAISE EXCEPTION 'every profile field policy requires at least one visibility option and its default must be allowed';
    END IF;
END;
$$;
-- +goose StatementEnd

ALTER TABLE entity_field_value RENAME COLUMN value_json TO value_opaque;
ALTER TABLE entity_field_value
    ADD CONSTRAINT entity_field_value_one_value_check
    CHECK (num_nonnulls(value_string, value_number, value_boolean, value_timestamp, value_opaque) = 1);

ALTER TABLE person_profile_value
    ADD COLUMN value_string TEXT,
    ADD COLUMN value_number NUMERIC,
    ADD COLUMN value_boolean BOOLEAN,
    ADD COLUMN value_timestamp TIMESTAMPTZ,
    ADD COLUMN value_opaque JSONB;

UPDATE person_profile_value AS value
SET value_string = CASE
        WHEN field.field_type NOT IN ('number', 'integer', 'decimal', 'currency', 'boolean', 'date', 'datetime')
             AND jsonb_typeof(value.value_json) = 'string'
        THEN value.value_json #>> '{}'
    END,
    value_number = CASE
        WHEN field.field_type IN ('number', 'integer', 'decimal', 'currency')
             AND jsonb_typeof(value.value_json) = 'number'
        THEN (value.value_json #>> '{}')::numeric
    END,
    value_boolean = CASE
        WHEN field.field_type = 'boolean' AND jsonb_typeof(value.value_json) = 'boolean'
        THEN (value.value_json #>> '{}')::boolean
    END,
    value_timestamp = CASE
        WHEN field.field_type IN ('date', 'datetime')
             AND jsonb_typeof(value.value_json) = 'string'
             AND pg_input_is_valid(value.value_json #>> '{}', 'timestamptz')
        THEN (value.value_json #>> '{}')::timestamptz
    END,
    value_opaque = CASE
        WHEN (field.field_type IN ('number', 'integer', 'decimal', 'currency')
              AND jsonb_typeof(value.value_json) = 'number')
          OR (field.field_type = 'boolean' AND jsonb_typeof(value.value_json) = 'boolean')
          OR (field.field_type IN ('date', 'datetime')
              AND jsonb_typeof(value.value_json) = 'string'
              AND pg_input_is_valid(value.value_json #>> '{}', 'timestamptz'))
          OR (field.field_type NOT IN ('number', 'integer', 'decimal', 'currency', 'boolean', 'date', 'datetime')
              AND jsonb_typeof(value.value_json) = 'string')
        THEN NULL
        ELSE value.value_json
    END
FROM field_def AS field
WHERE field.id = value.field_def_id;

ALTER TABLE person_profile_value
    DROP COLUMN value_json,
    ADD CONSTRAINT person_profile_value_one_value_check
    CHECK (num_nonnulls(value_string, value_number, value_boolean, value_timestamp, value_opaque) = 1);

ALTER TABLE network_profile_value
    ADD COLUMN value_string TEXT,
    ADD COLUMN value_number NUMERIC,
    ADD COLUMN value_boolean BOOLEAN,
    ADD COLUMN value_timestamp TIMESTAMPTZ,
    ADD COLUMN value_opaque JSONB;

UPDATE network_profile_value AS value
SET value_string = CASE
        WHEN field.field_type NOT IN ('number', 'integer', 'decimal', 'currency', 'boolean', 'date', 'datetime')
             AND jsonb_typeof(value.value_json) = 'string'
        THEN value.value_json #>> '{}'
    END,
    value_number = CASE
        WHEN field.field_type IN ('number', 'integer', 'decimal', 'currency')
             AND jsonb_typeof(value.value_json) = 'number'
        THEN (value.value_json #>> '{}')::numeric
    END,
    value_boolean = CASE
        WHEN field.field_type = 'boolean' AND jsonb_typeof(value.value_json) = 'boolean'
        THEN (value.value_json #>> '{}')::boolean
    END,
    value_timestamp = CASE
        WHEN field.field_type IN ('date', 'datetime')
             AND jsonb_typeof(value.value_json) = 'string'
             AND pg_input_is_valid(value.value_json #>> '{}', 'timestamptz')
        THEN (value.value_json #>> '{}')::timestamptz
    END,
    value_opaque = CASE
        WHEN (field.field_type IN ('number', 'integer', 'decimal', 'currency')
              AND jsonb_typeof(value.value_json) = 'number')
          OR (field.field_type = 'boolean' AND jsonb_typeof(value.value_json) = 'boolean')
          OR (field.field_type IN ('date', 'datetime')
              AND jsonb_typeof(value.value_json) = 'string'
              AND pg_input_is_valid(value.value_json #>> '{}', 'timestamptz'))
          OR (field.field_type NOT IN ('number', 'integer', 'decimal', 'currency', 'boolean', 'date', 'datetime')
              AND jsonb_typeof(value.value_json) = 'string')
        THEN NULL
        ELSE value.value_json
    END
FROM field_def AS field
WHERE field.id = value.field_def_id;

ALTER TABLE network_profile_value
    DROP COLUMN value_json,
    ADD CONSTRAINT network_profile_value_one_value_check
    CHECK (num_nonnulls(value_string, value_number, value_boolean, value_timestamp, value_opaque) = 1);

CREATE UNIQUE INDEX post_active_site_slug_unique
    ON post (network_id, site_id, lower(slug))
    WHERE site_id IS NOT NULL AND status <> 'trash';
CREATE INDEX post_site_updated_idx
    ON post (network_id, site_id, updated_at DESC, entity_id DESC);
CREATE INDEX content_comment_scope_status_idx
    ON content_comment (network_id, site_id, status, id);
CREATE INDEX module_installation_scope_status_idx
    ON module_installation (network_id, site_id, status);
CREATE INDEX audit_log_network_time_idx
    ON audit_log (network_id, created_at DESC);
CREATE INDEX site_network_name_idx
    ON site (network_id, name, entity_id);
CREATE INDEX profile_schema_binding_status_idx
    ON profile_schema_binding (network_id, status, updated_at DESC);
CREATE INDEX page_block_network_id_idx
    ON page_block (network_id, id);
CREATE INDEX outbox_event_stale_lock_idx
    ON outbox_event (network_id, locked_at, id)
    WHERE status = 'processing';

-- +goose Down
DROP INDEX IF EXISTS outbox_event_stale_lock_idx;
DROP INDEX IF EXISTS page_block_network_id_idx;
DROP INDEX IF EXISTS profile_schema_binding_status_idx;
DROP INDEX IF EXISTS site_network_name_idx;
DROP INDEX IF EXISTS audit_log_network_time_idx;
DROP INDEX IF EXISTS module_installation_scope_status_idx;
DROP INDEX IF EXISTS content_comment_scope_status_idx;
DROP INDEX IF EXISTS post_site_updated_idx;
DROP INDEX IF EXISTS post_active_site_slug_unique;

ALTER TABLE network_profile_value ADD COLUMN value_json JSONB;
UPDATE network_profile_value
SET value_json = COALESCE(
    to_jsonb(value_string),
    to_jsonb(value_number),
    to_jsonb(value_boolean),
    to_jsonb(value_timestamp),
    value_opaque
);
ALTER TABLE network_profile_value
    ALTER COLUMN value_json SET NOT NULL,
    DROP CONSTRAINT network_profile_value_one_value_check,
    DROP COLUMN value_string,
    DROP COLUMN value_number,
    DROP COLUMN value_boolean,
    DROP COLUMN value_timestamp,
    DROP COLUMN value_opaque;

ALTER TABLE person_profile_value ADD COLUMN value_json JSONB;
UPDATE person_profile_value
SET value_json = COALESCE(
    to_jsonb(value_string),
    to_jsonb(value_number),
    to_jsonb(value_boolean),
    to_jsonb(value_timestamp),
    value_opaque
);
ALTER TABLE person_profile_value
    ALTER COLUMN value_json SET NOT NULL,
    DROP CONSTRAINT person_profile_value_one_value_check,
    DROP COLUMN value_string,
    DROP COLUMN value_number,
    DROP COLUMN value_boolean,
    DROP COLUMN value_timestamp,
    DROP COLUMN value_opaque;

ALTER TABLE entity_field_value
    DROP CONSTRAINT entity_field_value_one_value_check;
ALTER TABLE entity_field_value RENAME COLUMN value_opaque TO value_json;

ALTER TABLE profile_field_policy
    ADD COLUMN allowed_visibility JSONB NOT NULL DEFAULT '["public","network","private"]'::jsonb;

UPDATE profile_field_policy AS policy
SET allowed_visibility = options.allowed_visibility
FROM (
    SELECT policy_id, jsonb_agg(visibility ORDER BY sort_order) AS allowed_visibility
    FROM profile_field_visibility_option
    GROUP BY policy_id
) AS options
WHERE policy.id = options.policy_id;

DROP TRIGGER profile_field_policy_visibility_check ON profile_field_policy;
DROP TABLE profile_field_visibility_option;
ALTER TABLE profile_field_policy
    DROP CONSTRAINT profile_field_policy_id_network_unique;
DROP FUNCTION enforce_profile_field_visibility_option();
DROP FUNCTION enforce_profile_field_policy_visibility();
DROP FUNCTION validate_profile_field_policy_visibility(BIGINT);
