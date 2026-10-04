-- +migrate Up
-- Entries may read receipt headers only in the exact resolved Network and Site.
-- Respondent receipt lookup also predicates owner_user_id explicitly.
CREATE POLICY form_submission_receipt_admin_read ON form_submission_receipt FOR SELECT
    USING (app_network_matches(network_id) AND app_site_matches(site_id)
        AND (app_is_platform_admin() OR app_is_network_admin() OR app_is_site_admin()));

-- A historical key belongs to its accepted response even when its owner is
-- invisible to the current respondent. This trigger exposes no callable lookup.
CREATE FUNCTION reject_historical_form_receipt_key()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public SET row_security = off AS $$
BEGIN
    IF public.app_network_matches(NEW.network_id) IS NOT TRUE
       OR public.app_site_matches(NEW.site_id) IS NOT TRUE
       OR public.app_user_matches(NEW.owner_user_id) IS NOT TRUE THEN
        RAISE EXCEPTION 'Form receipt owner or scope is not authorized' USING ERRCODE = 'insufficient_privilege';
    END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
        'form-submission:' || NEW.network_id::TEXT || ':' || NEW.site_id::TEXT || ':' || NEW.form_id::TEXT || ':' || NEW.submission_key::TEXT, 0));
    IF EXISTS (SELECT 1 FROM public.form_data AS data
        WHERE data.network_id = NEW.network_id AND data.site_id = NEW.site_id
          AND data.form_id = NEW.form_id AND data.submission_key = NEW.submission_key) THEN
        RAISE EXCEPTION 'Form submission key is already accepted'
            USING ERRCODE = 'unique_violation', CONSTRAINT = 'form_submission_receipt_historical_key_unique';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION reject_historical_form_receipt_key() FROM PUBLIC;
REVOKE ALL ON FUNCTION reject_historical_form_receipt_key() FROM app_runtime;
CREATE TRIGGER form_submission_receipt_historical_key BEFORE INSERT ON form_submission_receipt
    FOR EACH ROW EXECUTE FUNCTION reject_historical_form_receipt_key();

-- Old answer-only writers and current header-first writers share the same
-- transaction lock. Answer insertion cannot attach another owner's receipt.
CREATE FUNCTION reject_foreign_form_receipt_answer()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public SET row_security = off AS $$
BEGIN
    IF public.app_network_matches(NEW.network_id) IS NOT TRUE
       OR public.app_site_matches(NEW.site_id) IS NOT TRUE
       OR public.app_user_matches(NEW.submitted_by_user_id) IS NOT TRUE THEN
        RAISE EXCEPTION 'Form answer owner or scope is not authorized' USING ERRCODE = 'insufficient_privilege';
    END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
        'form-submission:' || NEW.network_id::TEXT || ':' || NEW.site_id::TEXT || ':' || NEW.form_id::TEXT || ':' || NEW.submission_key::TEXT, 0));
    IF EXISTS (SELECT 1 FROM public.form_submission_receipt AS receipt
        WHERE receipt.network_id = NEW.network_id AND receipt.site_id = NEW.site_id
          AND receipt.form_id = NEW.form_id AND receipt.submission_key = NEW.submission_key
          AND receipt.owner_user_id IS DISTINCT FROM NEW.submitted_by_user_id) THEN
        RAISE EXCEPTION 'Form response belongs to a different owner'
            USING ERRCODE = 'unique_violation', CONSTRAINT = 'form_data_receipt_owner_unique';
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION reject_foreign_form_receipt_answer() FROM PUBLIC;
REVOKE ALL ON FUNCTION reject_foreign_form_receipt_answer() FROM app_runtime;
CREATE TRIGGER form_data_receipt_owner BEFORE INSERT ON form_data
    FOR EACH ROW EXECUTE FUNCTION reject_foreign_form_receipt_answer();

-- +migrate Down
DO $$ BEGIN RAISE EXCEPTION '00089_form_submission_receipt_admin_read is an irreversible submission identity protection migration'; END $$;
