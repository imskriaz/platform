-- +migrate Up
ALTER TABLE form ADD COLUMN opens_at TIMESTAMPTZ;
ALTER TABLE form ADD COLUMN closes_at TIMESTAMPTZ;
ALTER TABLE form ADD COLUMN response_limit INTEGER;
ALTER TABLE form ADD CONSTRAINT form_schedule_valid CHECK (opens_at IS NULL OR closes_at IS NULL OR closes_at > opens_at);
ALTER TABLE form ADD CONSTRAINT form_response_limit_valid CHECK (response_limit IS NULL OR response_limit BETWEEN 1 AND 1000000);

-- Only a reason leaves this all-owner read. Never expose respondent counts.
CREATE FUNCTION form_submission_availability(target_network BIGINT, target_site BIGINT, target_form BIGINT)
RETURNS TEXT LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog, public SET row_security = off AS $$
DECLARE current_form public.form%ROWTYPE; sampled TIMESTAMPTZ; accepted BIGINT;
BEGIN
  IF public.app_network_matches(target_network) IS NOT TRUE OR public.app_site_matches(target_site) IS NOT TRUE
     OR NOT EXISTS (SELECT 1 FROM public.user_data WHERE network_id = target_network AND membership_user_id = NULLIF(current_setting('app.user_id', true), '')::BIGINT AND record_type = 'membership' AND status = 'active') THEN
    RAISE EXCEPTION 'Form availability scope is not authorized' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO current_form FROM public.form WHERE network_id = target_network AND site_id = target_site AND id = target_form AND status = 'published';
  IF NOT FOUND THEN RETURN 'closed'; END IF;
  sampled := clock_timestamp();
  IF current_form.opens_at IS NOT NULL AND sampled < current_form.opens_at THEN RETURN 'not_open'; END IF;
  IF current_form.closes_at IS NOT NULL AND sampled >= current_form.closes_at THEN RETURN 'closed'; END IF;
  IF current_form.response_limit IS NOT NULL THEN
    SELECT COUNT(*) INTO accepted FROM (
      (SELECT submission_key FROM public.form_submission_receipt WHERE network_id = target_network AND site_id = target_site AND form_id = target_form LIMIT current_form.response_limit)
      UNION
      (SELECT submission_key FROM public.form_data WHERE network_id = target_network AND site_id = target_site AND form_id = target_form GROUP BY submission_key LIMIT current_form.response_limit)
      LIMIT current_form.response_limit
    ) AS responses;
    IF accepted >= current_form.response_limit THEN RETURN 'limit_reached'; END IF;
  END IF;
  RETURN 'open';
END;
$$;
REVOKE ALL ON FUNCTION form_submission_availability(BIGINT, BIGINT, BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION form_submission_availability(BIGINT, BIGINT, BIGINT) TO app_runtime;

CREATE FUNCTION enforce_form_submission_availability()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public SET row_security = off AS $$
DECLARE reason TEXT; owner_id BIGINT;
BEGIN
  IF TG_TABLE_NAME = 'form_submission_receipt' THEN owner_id := NEW.owner_user_id; ELSE owner_id := NEW.submitted_by_user_id; END IF;
  IF public.app_network_matches(NEW.network_id) IS NOT TRUE OR public.app_site_matches(NEW.site_id) IS NOT TRUE OR public.app_user_matches(owner_id) IS NOT TRUE
     OR NOT EXISTS (SELECT 1 FROM public.user_data WHERE network_id = NEW.network_id AND membership_user_id = owner_id AND record_type = 'membership' AND status = 'active') THEN
    RAISE EXCEPTION 'Form submission scope is not authorized' USING ERRCODE = 'insufficient_privilege';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('form-submission:' || NEW.network_id::TEXT || ':' || NEW.site_id::TEXT || ':' || NEW.form_id::TEXT || ':' || NEW.submission_key::TEXT, 0));
  -- Match repository ordering: form SHARE before admission lock, never upgrade.
  PERFORM id FROM public.form WHERE id = NEW.form_id AND network_id = NEW.network_id AND site_id = NEW.site_id FOR SHARE;
  PERFORM pg_advisory_xact_lock(hashtextextended('form-admission:' || NEW.network_id::TEXT || ':' || NEW.site_id::TEXT || ':' || NEW.form_id::TEXT, 0));
  IF EXISTS (SELECT 1 FROM public.form_submission_receipt WHERE network_id = NEW.network_id AND site_id = NEW.site_id AND form_id = NEW.form_id AND submission_key = NEW.submission_key AND owner_user_id IS DISTINCT FROM owner_id)
     OR EXISTS (SELECT 1 FROM public.form_data WHERE network_id = NEW.network_id AND site_id = NEW.site_id AND form_id = NEW.form_id AND submission_key = NEW.submission_key AND submitted_by_user_id IS DISTINCT FROM owner_id) THEN
    IF TG_TABLE_NAME = 'form_submission_receipt' THEN RAISE EXCEPTION 'Form response belongs to another owner' USING ERRCODE = 'unique_violation', CONSTRAINT = 'form_submission_receipt_historical_key_unique'; END IF;
    RAISE EXCEPTION 'Form response belongs to another owner' USING ERRCODE = 'unique_violation', CONSTRAINT = 'form_data_receipt_owner_unique';
  END IF;
  IF TG_TABLE_NAME = 'form_submission_receipt' AND EXISTS (SELECT 1 FROM public.form_data WHERE network_id = NEW.network_id AND site_id = NEW.site_id AND form_id = NEW.form_id AND submission_key = NEW.submission_key) THEN
    RAISE EXCEPTION 'Historical Form response has no receipt' USING ERRCODE = 'unique_violation', CONSTRAINT = 'form_submission_receipt_historical_key_unique';
  END IF;
  -- Remaining answers of an accepted receipt/historical response reserve no slot.
  IF TG_TABLE_NAME = 'form_data' AND (EXISTS (SELECT 1 FROM public.form_submission_receipt WHERE network_id = NEW.network_id AND site_id = NEW.site_id AND form_id = NEW.form_id AND submission_key = NEW.submission_key)
      OR EXISTS (SELECT 1 FROM public.form_data WHERE network_id = NEW.network_id AND site_id = NEW.site_id AND form_id = NEW.form_id AND submission_key = NEW.submission_key)) THEN RETURN NEW; END IF;
  reason := public.form_submission_availability(NEW.network_id, NEW.site_id, NEW.form_id);
  IF reason <> 'open' THEN RAISE EXCEPTION 'Form does not accept new responses' USING ERRCODE = 'P0001', CONSTRAINT = 'form_submission_availability', DETAIL = reason; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION enforce_form_submission_availability() FROM PUBLIC;
REVOKE ALL ON FUNCTION enforce_form_submission_availability() FROM app_runtime;
CREATE TRIGGER form_submission_availability BEFORE INSERT ON form_submission_receipt FOR EACH ROW EXECUTE FUNCTION enforce_form_submission_availability();
CREATE TRIGGER form_data_availability BEFORE INSERT ON form_data FOR EACH ROW EXECUTE FUNCTION enforce_form_submission_availability();

-- +migrate Down
DO $$ BEGIN RAISE EXCEPTION '00092_form_submission_availability is an irreversible Forms admission cutover'; END $$;
