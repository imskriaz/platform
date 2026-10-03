-- +migrate Up
-- Admission may be pending within its owning transaction, never after commit.
CREATE FUNCTION plugin_operation_require_completed()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,public
SET row_security=off
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.plugin_operation_command
    WHERE network_id=NEW.network_id AND site_id=NEW.site_id
      AND requester_user_id=NEW.requester_user_id AND owner_key=NEW.owner_key
      AND operation_key=NEW.operation_key AND command_key=NEW.command_key
      AND status='pending') THEN
    RAISE EXCEPTION 'Plugin operation admission must complete within its owning transaction';
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION plugin_operation_require_completed() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER plugin_operation_completed_at_commit
AFTER INSERT OR UPDATE ON plugin_operation_command
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION plugin_operation_require_completed();

-- +migrate Down
DROP TRIGGER plugin_operation_completed_at_commit ON plugin_operation_command;
DROP FUNCTION plugin_operation_require_completed();
