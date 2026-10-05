-- +migrate Up
-- The bounded catalog exposes three starters plus at most 97 owner templates.
-- Serialize admission in PostgreSQL so direct writers and concurrent requests
-- cannot create durable templates that disappear from the picker.
CREATE FUNCTION enforce_form_template_capacity() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended(
        'form-template:' || NEW.network_id::TEXT || ':' || NEW.site_id::TEXT || ':' || NEW.owner_user_id::TEXT, 0));
    IF (SELECT COUNT(*) FROM (
        SELECT 1 FROM form_template
        WHERE network_id=NEW.network_id AND site_id=NEW.site_id AND owner_user_id=NEW.owner_user_id
        LIMIT 97
    ) AS bounded_templates) >= 97 THEN
        RAISE EXCEPTION 'Form template capacity reached'
            USING ERRCODE='P0001', CONSTRAINT='form_template_capacity';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER form_template_capacity BEFORE INSERT ON form_template
    FOR EACH ROW EXECUTE FUNCTION enforce_form_template_capacity();

-- +migrate Down
DROP TRIGGER form_template_capacity ON form_template;
DROP FUNCTION enforce_form_template_capacity();
