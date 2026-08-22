-- +migrate Up

-- Form answers are append-only. Lifecycle deletion requires a future explicit
-- retention contract rather than an incidental table update or cascade.
CREATE OR REPLACE FUNCTION reject_form_data_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'form submissions are append-only'
        USING ERRCODE = 'integrity_constraint_violation';
END;
$$;

CREATE TRIGGER form_data_append_only
    BEFORE UPDATE OR DELETE ON form_data
    FOR EACH ROW EXECUTE FUNCTION reject_form_data_mutation();

ALTER TABLE form_data DROP CONSTRAINT form_data_form_fk;
ALTER TABLE form_data ADD CONSTRAINT form_data_form_fk
    FOREIGN KEY (form_id, network_id, site_id)
    REFERENCES form(id, network_id, site_id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Keep the value-kind membership check complete even if the append-only
-- contract is deliberately replaced by a future migration.
DROP TRIGGER form_data_field_check ON form_data;
CREATE TRIGGER form_data_field_check
    BEFORE INSERT OR UPDATE OF network_id, site_id, form_id, field_id, value_kind ON form_data
    FOR EACH ROW EXECUTE FUNCTION form_data_field_is_valid();

CREATE OR REPLACE FUNCTION protect_referenced_form_field_contract()
RETURNS TRIGGER
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
    IF (
        NEW.value_kind IS DISTINCT FROM OLD.value_kind
        OR NEW.root_group_id IS DISTINCT FROM OLD.root_group_id
    ) AND EXISTS (
        SELECT 1 FROM form_data WHERE field_id = OLD.id
    ) THEN
        RAISE EXCEPTION 'a submitted Form field cannot change its value kind or schema'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER fields_protect_form_submission_contract
    BEFORE UPDATE OF value_kind, root_group_id ON fields
    FOR EACH ROW EXECUTE FUNCTION protect_referenced_form_field_contract();

CREATE OR REPLACE FUNCTION protect_submitted_form_schema()
RETURNS TRIGGER
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
    IF NEW.field_group_id IS DISTINCT FROM OLD.field_group_id
       AND EXISTS (SELECT 1 FROM form_data WHERE form_id = OLD.id) THEN
        RAISE EXCEPTION 'a submitted Form cannot change its field schema'
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER form_protect_submitted_schema
    BEFORE UPDATE OF field_group_id ON form
    FOR EACH ROW EXECUTE FUNCTION protect_submitted_form_schema();

CREATE INDEX form_data_submission_keyset_idx
    ON form_data (
        network_id,
        site_id,
        form_id,
        submitted_at DESC,
        submission_key DESC,
        id
    );

-- Forms are Site-owned. Replace the broad Network policies with exact-Site
-- boundaries and let authenticated submitters read only their own retry rows.
DROP POLICY form_network_access ON form;
CREATE POLICY form_read ON form FOR SELECT
    USING (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_site_matches(site_id))
    );
CREATE POLICY form_write ON form FOR ALL
    USING (
        app_is_platform_admin()
        OR (
            app_network_matches(network_id)
            AND app_site_matches(site_id)
            AND (app_is_network_admin() OR app_is_site_admin())
        )
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (
            app_network_matches(network_id)
            AND app_site_matches(site_id)
            AND (app_is_network_admin() OR app_is_site_admin())
        )
    );

DROP POLICY form_meta_network_access ON form_meta;
CREATE POLICY form_meta_read ON form_meta FOR SELECT
    USING (
        app_is_platform_admin()
        OR (app_network_matches(network_id) AND app_site_matches(site_id))
    );
CREATE POLICY form_meta_write ON form_meta FOR ALL
    USING (
        app_is_platform_admin()
        OR (
            app_network_matches(network_id)
            AND app_site_matches(site_id)
            AND (app_is_network_admin() OR app_is_site_admin())
        )
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (
            app_network_matches(network_id)
            AND app_site_matches(site_id)
            AND (app_is_network_admin() OR app_is_site_admin())
        )
    );

DROP POLICY form_data_network_access ON form_data;
CREATE POLICY form_data_read ON form_data FOR SELECT
    USING (
        app_is_platform_admin()
        OR (
            app_network_matches(network_id)
            AND app_site_matches(site_id)
            AND (
                app_is_network_admin()
                OR app_is_site_admin()
                OR app_user_matches(submitted_by_user_id)
            )
        )
    );
CREATE POLICY form_data_insert ON form_data FOR INSERT
    WITH CHECK (
        app_network_matches(network_id)
        AND app_site_matches(site_id)
        AND app_user_matches(submitted_by_user_id)
    );

-- Site administrators write definition metadata only for fields whose root is
-- owned by the exact resolved Site. Network override behavior remains intact.
DROP POLICY field_meta_write ON field_meta;
CREATE POLICY field_meta_write ON field_meta FOR ALL
    USING (
        app_is_platform_admin()
        OR (
            network_id IS NOT NULL
            AND app_is_network_admin()
            AND app_network_matches(network_id)
        )
        OR (
            app_is_site_admin()
            AND EXISTS (
                SELECT 1
                FROM fields
                JOIN field_groups AS root ON root.id = fields.root_group_id
                WHERE fields.id = field_meta.field_id
                  AND root.site_id IS NOT NULL
                  AND app_network_matches(root.network_id)
                  AND app_site_matches(root.site_id)
            )
        )
    )
    WITH CHECK (
        app_is_platform_admin()
        OR (
            network_id IS NOT NULL
            AND app_is_network_admin()
            AND app_network_matches(network_id)
        )
        OR (
            app_is_site_admin()
            AND EXISTS (
                SELECT 1
                FROM fields
                JOIN field_groups AS root ON root.id = fields.root_group_id
                WHERE fields.id = field_meta.field_id
                  AND root.site_id IS NOT NULL
                  AND app_network_matches(root.network_id)
                  AND app_site_matches(root.site_id)
            )
        )
    );
