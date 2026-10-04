-- +migrate Up
-- Recovery stores only command identity and destination, never a second Form
-- snapshot. Source/destination IDs intentionally outlive deleted definitions.
CREATE TABLE form_duplication_command (
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    requester_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    command_key UUID NOT NULL CHECK (command_key::TEXT ~ '^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
    source_form_id BIGINT NOT NULL CHECK (source_form_id > 0),
    destination_form_id BIGINT NOT NULL CHECK (destination_form_id > 0),
    expires_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (network_id, site_id, command_key),
    FOREIGN KEY (site_id, network_id) REFERENCES sites(id, network_id) ON DELETE CASCADE,
    CHECK (expires_at = TIMESTAMPTZ 'epoch' +
      ((('x' || replace(left(command_key::TEXT,13),'-',''))::BIT(48)::BIGINT + 86400000) * INTERVAL '1 millisecond'))
);
CREATE INDEX form_duplication_command_expiry_idx
    ON form_duplication_command (network_id,site_id,requester_user_id,expires_at,command_key);
CREATE INDEX form_duplication_command_cleanup_idx ON form_duplication_command (expires_at,network_id,site_id,command_key);
ALTER TABLE form_duplication_command ENABLE ROW LEVEL SECURITY;
ALTER TABLE form_duplication_command FORCE ROW LEVEL SECURITY;
CREATE POLICY form_duplication_command_read ON form_duplication_command FOR SELECT
    USING (app_network_matches(network_id) AND app_site_matches(site_id) AND app_user_matches(requester_user_id));
CREATE POLICY form_duplication_command_insert ON form_duplication_command FOR INSERT
    WITH CHECK (app_network_matches(network_id) AND app_site_matches(site_id) AND app_user_matches(requester_user_id)
      AND expires_at > clock_timestamp()
      AND expires_at <= clock_timestamp() + INTERVAL '24 hours 30 seconds');
CREATE POLICY form_duplication_command_delete ON form_duplication_command FOR DELETE
    USING (expires_at <= clock_timestamp() AND app_network_matches(network_id) AND app_site_matches(site_id) AND app_user_matches(requester_user_id));
CREATE POLICY form_duplication_command_expired_read ON form_duplication_command FOR SELECT
    USING (app_is_task_worker() AND expires_at <= clock_timestamp());
CREATE POLICY form_duplication_command_expired_delete ON form_duplication_command FOR DELETE
    USING (app_is_task_worker() AND expires_at <= clock_timestamp());
CREATE TRIGGER form_duplication_command_immutable BEFORE UPDATE ON form_duplication_command
    FOR EACH ROW EXECUTE FUNCTION reject_form_data_mutation();
REVOKE ALL ON TABLE form_duplication_command FROM app_runtime;
GRANT SELECT, INSERT, DELETE ON TABLE form_duplication_command TO app_runtime;

-- +migrate Down
DO $$ BEGIN RAISE EXCEPTION '00090_form_duplication_commands is an irreversible duplication identity migration'; END $$;
