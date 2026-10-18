-- +migrate Up
-- Private condition values require an active path to their exact schema root.
-- Numeric text preserves BIGINT and decimal digits across JSON.
CREATE OR REPLACE FUNCTION block_condition_source(requested_post_id BIGINT, requested_keys TEXT[])
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  request_network BIGINT := NULLIF(current_setting('app.network_id', true), '')::BIGINT;
  request_site BIGINT := NULLIF(current_setting('app.site_id', true), '')::BIGINT;
  source_post post%ROWTYPE;
  projected_fields JSONB;
  projected_values JSONB;
BEGIN
  IF request_network IS NULL OR request_site IS NULL OR requested_post_id <= 0
     OR requested_keys IS NULL OR cardinality(requested_keys) > 500
     OR array_ndims(requested_keys) IS DISTINCT FROM 1
     OR EXISTS (SELECT 1 FROM unnest(requested_keys) AS key WHERE key IS NULL OR key !~ '^[a-z][a-z0-9]*([._-][a-z0-9]+)*$') THEN
    RAISE EXCEPTION 'block condition source scope is invalid' USING ERRCODE = '42501';
  END IF;
  SELECT item.* INTO source_post FROM post AS item
  WHERE item.id = requested_post_id
    AND ((item.network_id = request_network AND item.site_id = request_site)
      OR EXISTS (SELECT 1 FROM effective_published_site_posts(request_network, request_site) AS effective
                 WHERE effective.post_id = item.id
                   AND effective.source_network_id = item.network_id AND effective.source_site_id = item.site_id));
  IF NOT FOUND THEN RAISE EXCEPTION 'block condition source is unavailable' USING ERRCODE = '42501'; END IF;
  SELECT COALESCE(jsonb_agg(to_jsonb(item) ORDER BY item.field_key), '[]'::JSONB) INTO projected_fields
  FROM (
    SELECT field.id::TEXT AS field_id, field.field_key, field.value_kind::TEXT,
           greatest(field.updated_at, root.updated_at)::TEXT AS updated_at
    FROM fields AS field JOIN field_groups AS root ON root.id = field.root_group_id
    JOIN field_groups AS current_group ON current_group.id = field.field_group_id
    WHERE root.network_id = source_post.network_id AND root.site_id = source_post.site_id
      AND root.context_key = 'post' AND root.schema_key = source_post.post_type
      AND root.parent_group_id IS NULL AND root.status = 'active' AND current_group.status = 'active'
      AND EXISTS (
        WITH RECURSIVE active_chain AS (
          SELECT current_group.id, current_group.parent_group_id, 0 AS depth
          WHERE current_group.network_id = root.network_id AND current_group.site_id = root.site_id
            AND current_group.context_key = root.context_key AND current_group.schema_key = root.schema_key
            AND current_group.status = 'active'
          UNION ALL
          SELECT parent.id, parent.parent_group_id, child.depth + 1
          FROM active_chain AS child JOIN field_groups AS parent ON parent.id = child.parent_group_id
          WHERE child.depth < 4 AND parent.status = 'active'
            AND parent.network_id = root.network_id AND parent.site_id = root.site_id
            AND parent.context_key = root.context_key AND parent.schema_key = root.schema_key
        )
        SELECT 1 FROM active_chain WHERE id = root.id
      )
      AND field.status = 'active' AND field.field_key = ANY(requested_keys)
    ORDER BY field.field_key LIMIT 501
  ) AS item;
  SELECT COALESCE(jsonb_agg(to_jsonb(item) ORDER BY item.field_id, item.occurrence_path), '[]'::JSONB) INTO projected_values
  FROM (
    SELECT value.field_id::TEXT AS field_id, value.occurrence_path, value.updated_at::TEXT,
      CASE value.value_kind
        WHEN 'text' THEN to_jsonb(value.value_text)
        -- Preserve exact digits for the owning numeric normalizers.
        WHEN 'integer' THEN to_jsonb(value.value_integer::TEXT)
        WHEN 'decimal' THEN to_jsonb(value.value_decimal::TEXT)
        WHEN 'boolean' THEN to_jsonb(value.value_boolean)
        WHEN 'timestamp' THEN to_jsonb(value.value_timestamp)
        ELSE value.value_json END AS value
    FROM post_field_value AS value
    WHERE value.network_id = source_post.network_id AND value.site_id = source_post.site_id AND value.post_id = source_post.id
      AND value.field_id IN (SELECT (item->>'field_id')::BIGINT FROM jsonb_array_elements(projected_fields) AS item)
    ORDER BY value.field_id, value.occurrence_path LIMIT 501
  ) AS item;
  IF jsonb_array_length(projected_fields) > 500 OR jsonb_array_length(projected_values) > 500 THEN
    RAISE EXCEPTION 'block condition source exceeds its bound' USING ERRCODE = '54000';
  END IF;
  RETURN jsonb_build_object('post_id', requested_post_id::TEXT, 'fields',
    (SELECT COALESCE(jsonb_agg((field - 'field_id') || jsonb_build_object('answers',
      (SELECT COALESCE(jsonb_agg(value - 'field_id' ORDER BY value->'occurrence_path'), '[]'::JSONB) FROM jsonb_array_elements(projected_values) AS value
       WHERE value->>'field_id' = field->>'field_id')) ORDER BY field->>'field_key'), '[]'::JSONB)
     FROM jsonb_array_elements(projected_fields) AS field));
END;
$$;
REVOKE ALL ON FUNCTION block_condition_source(BIGINT, TEXT[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION block_condition_source(BIGINT, TEXT[]) TO app_runtime;

-- +migrate Down
-- Private condition values require an active path to their exact schema root.
CREATE OR REPLACE FUNCTION block_condition_source(requested_post_id BIGINT, requested_keys TEXT[])
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
SET row_security = off
AS $$
DECLARE
  request_network BIGINT := NULLIF(current_setting('app.network_id', true), '')::BIGINT;
  request_site BIGINT := NULLIF(current_setting('app.site_id', true), '')::BIGINT;
  source_post post%ROWTYPE;
  projected_fields JSONB;
  projected_values JSONB;
BEGIN
  IF request_network IS NULL OR request_site IS NULL OR requested_post_id <= 0
     OR requested_keys IS NULL OR cardinality(requested_keys) > 500
     OR array_ndims(requested_keys) IS DISTINCT FROM 1
     OR EXISTS (SELECT 1 FROM unnest(requested_keys) AS key WHERE key IS NULL OR key !~ '^[a-z][a-z0-9]*([._-][a-z0-9]+)*$') THEN
    RAISE EXCEPTION 'block condition source scope is invalid' USING ERRCODE = '42501';
  END IF;
  SELECT item.* INTO source_post FROM post AS item
  WHERE item.id = requested_post_id
    AND ((item.network_id = request_network AND item.site_id = request_site)
      OR EXISTS (SELECT 1 FROM effective_published_site_posts(request_network, request_site) AS effective
                 WHERE effective.post_id = item.id
                   AND effective.source_network_id = item.network_id AND effective.source_site_id = item.site_id));
  IF NOT FOUND THEN RAISE EXCEPTION 'block condition source is unavailable' USING ERRCODE = '42501'; END IF;
  SELECT COALESCE(jsonb_agg(to_jsonb(item) ORDER BY item.field_key), '[]'::JSONB) INTO projected_fields
  FROM (
    SELECT field.id::TEXT AS field_id, field.field_key, field.value_kind::TEXT,
           greatest(field.updated_at, root.updated_at)::TEXT AS updated_at
    FROM fields AS field JOIN field_groups AS root ON root.id = field.root_group_id
    JOIN field_groups AS current_group ON current_group.id = field.field_group_id
    WHERE root.network_id = source_post.network_id AND root.site_id = source_post.site_id
      AND root.context_key = 'post' AND root.schema_key = source_post.post_type
      AND root.parent_group_id IS NULL AND root.status = 'active' AND current_group.status = 'active'
      AND EXISTS (
        WITH RECURSIVE active_chain AS (
          SELECT current_group.id, current_group.parent_group_id, 0 AS depth
          WHERE current_group.network_id = root.network_id AND current_group.site_id = root.site_id
            AND current_group.context_key = root.context_key AND current_group.schema_key = root.schema_key
            AND current_group.status = 'active'
          UNION ALL
          SELECT parent.id, parent.parent_group_id, child.depth + 1
          FROM active_chain AS child JOIN field_groups AS parent ON parent.id = child.parent_group_id
          WHERE child.depth < 4 AND parent.status = 'active'
            AND parent.network_id = root.network_id AND parent.site_id = root.site_id
            AND parent.context_key = root.context_key AND parent.schema_key = root.schema_key
        )
        SELECT 1 FROM active_chain WHERE id = root.id
      )
      AND field.status = 'active' AND field.field_key = ANY(requested_keys)
    ORDER BY field.field_key LIMIT 501
  ) AS item;
  SELECT COALESCE(jsonb_agg(to_jsonb(item) ORDER BY item.field_id, item.occurrence_path), '[]'::JSONB) INTO projected_values
  FROM (
    SELECT value.field_id::TEXT AS field_id, value.occurrence_path, value.updated_at::TEXT,
      CASE value.value_kind
        WHEN 'text' THEN to_jsonb(value.value_text)
        -- Keep numeric answers numeric so equals/range conditions use the
        -- typed field semantics.
        WHEN 'integer' THEN to_jsonb(value.value_integer)
        WHEN 'decimal' THEN to_jsonb(value.value_decimal)
        WHEN 'boolean' THEN to_jsonb(value.value_boolean)
        WHEN 'timestamp' THEN to_jsonb(value.value_timestamp)
        ELSE value.value_json END AS value
    FROM post_field_value AS value
    WHERE value.network_id = source_post.network_id AND value.site_id = source_post.site_id AND value.post_id = source_post.id
      AND value.field_id IN (SELECT (item->>'field_id')::BIGINT FROM jsonb_array_elements(projected_fields) AS item)
    ORDER BY value.field_id, value.occurrence_path LIMIT 501
  ) AS item;
  IF jsonb_array_length(projected_fields) > 500 OR jsonb_array_length(projected_values) > 500 THEN
    RAISE EXCEPTION 'block condition source exceeds its bound' USING ERRCODE = '54000';
  END IF;
  RETURN jsonb_build_object('post_id', requested_post_id::TEXT, 'fields',
    (SELECT COALESCE(jsonb_agg((field - 'field_id') || jsonb_build_object('answers',
      (SELECT COALESCE(jsonb_agg(value - 'field_id' ORDER BY value->'occurrence_path'), '[]'::JSONB) FROM jsonb_array_elements(projected_values) AS value
       WHERE value->>'field_id' = field->>'field_id')) ORDER BY field->>'field_key'), '[]'::JSONB)
     FROM jsonb_array_elements(projected_fields) AS field));
END;
$$;
REVOKE ALL ON FUNCTION block_condition_source(BIGINT, TEXT[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION block_condition_source(BIGINT, TEXT[]) TO app_runtime;
