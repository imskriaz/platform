-- +migrate Up
-- Profile-owned, privacy-bounded read projection for authenticated member views.
-- Direct user_data RLS remains owner-only for field records.
CREATE FUNCTION profile_member_field_values(
    target_network_id BIGINT,
    target_user_id BIGINT
)
RETURNS TABLE(
    member_id BIGINT,
    network_id BIGINT,
    display_name TEXT,
    member_slug VARCHAR(120),
    field_id BIGINT,
    occurrence_path UUID[],
    value_kind meta_value_kind,
    value_text TEXT,
    value_integer BIGINT,
    value_decimal NUMERIC,
    value_boolean BOOLEAN,
    value_timestamp TIMESTAMPTZ,
    value_json JSONB
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
ROWS 501
AS $$
    SELECT account.id,
           target_network_id,
           account.display_name,
           membership.member_slug,
           values.field_id,
           values.occurrence_path,
           values.value_kind,
           values.value_text,
           values.value_integer,
           values.value_decimal,
           values.value_boolean,
           values.value_timestamp,
           values.value_json
    FROM effective_network_membership(target_network_id, target_user_id) AS membership
    JOIN users AS account ON account.id = membership.user_id
    LEFT JOIN user_data AS values
      ON values.user_id = membership.user_id
     AND values.record_type = 'field'
     AND EXISTS (
         SELECT 1
         FROM fields AS definition
         JOIN field_groups AS group_definition ON group_definition.id = definition.root_group_id
         WHERE definition.id = values.field_id
           AND definition.status = 'active'
           AND group_definition.context_key = 'profile'
           AND group_definition.schema_key = 'default'
           AND (
               group_definition.network_id IS NULL
               OR EXISTS (
                   SELECT 1
                   FROM network_ancestor_chain(target_network_id) AS available_network
                   WHERE available_network.network_id = group_definition.network_id
               )
           )
     )
    WHERE app_network_matches(target_network_id)
      AND membership.membership_status = 'active'
      AND account.status = 'active'
      AND (
          app_is_platform_admin()
          OR EXISTS (
              SELECT 1
              FROM effective_network_membership(
                  target_network_id,
                  NULLIF(current_setting('app.user_id', true), '')::BIGINT
              ) AS viewer_membership
              WHERE viewer_membership.membership_status = 'active'
          )
      )
    ORDER BY values.field_id NULLS LAST, values.occurrence_path
    LIMIT 501
$$;

REVOKE ALL ON FUNCTION profile_member_field_values(BIGINT, BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION profile_member_field_values(BIGINT, BIGINT) TO app_runtime;

-- +migrate Down
DO $$
BEGIN
    RAISE EXCEPTION '00057_profile_member_projection is an irreversible Profile privacy authority';
END $$;
