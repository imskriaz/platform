-- +migrate Up
CREATE TABLE block_pattern (
    id UUID PRIMARY KEY,
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    creator_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    updater_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    translation_group_id UUID NOT NULL,
    locale VARCHAR(6) NOT NULL CHECK (locale ~ '^[a-z]{2,3}(-[A-Z]{2})?$'),
    name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
    description TEXT NOT NULL CHECK (char_length(description) <= 500),
    mode VARCHAR(6) NOT NULL CHECK (mode IN ('copied', 'synced')),
    revision VARCHAR(43) NOT NULL CHECK (revision ~ '^[A-Za-z0-9_-]{43}$'),
    published_revision VARCHAR(43),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (network_id, site_id, id),
    UNIQUE (network_id, site_id, translation_group_id, locale),
    FOREIGN KEY (network_id, site_id) REFERENCES sites(network_id, id) ON DELETE CASCADE
);
CREATE TABLE block_pattern_revision (
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    pattern_id UUID NOT NULL,
    revision VARCHAR(43) NOT NULL CHECK (revision ~ '^[A-Za-z0-9_-]{43}$'),
    blocks JSONB NOT NULL CHECK (jsonb_typeof(blocks) = 'array' AND jsonb_array_length(blocks) BETWEEN 1 AND 500 AND octet_length(blocks::TEXT) <= 1000000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (network_id, site_id, pattern_id, revision),
    FOREIGN KEY (network_id, site_id, pattern_id) REFERENCES block_pattern(network_id, site_id, id) ON DELETE CASCADE,
    CHECK (app_post_snapshot_block_metadata_valid(jsonb_build_object('blocks', jsonb_build_object('revision', revision, 'blocks', blocks)))),
    CHECK (NOT jsonb_path_exists(blocks, '$[*] ? (@.block_type == "core.pattern")'))
);
ALTER TABLE block_pattern ADD FOREIGN KEY (network_id, site_id, id, revision)
    REFERENCES block_pattern_revision(network_id, site_id, pattern_id, revision) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE block_pattern ADD FOREIGN KEY (network_id, site_id, id, published_revision)
    REFERENCES block_pattern_revision(network_id, site_id, pattern_id, revision) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX block_pattern_list_idx ON block_pattern(network_id, site_id, locale, updated_at DESC, id);
CREATE INDEX block_pattern_history_idx ON block_pattern_revision(network_id, site_id, pattern_id, created_at DESC, revision);
ALTER TABLE page_block ADD COLUMN pattern_id UUID GENERATED ALWAYS AS
    (CASE WHEN block_type='core.pattern' THEN (content_json->>'pattern_id')::UUID ELSE NULL END) STORED,
    ADD CONSTRAINT page_block_pattern_reference FOREIGN KEY (network_id, site_id, pattern_id)
        REFERENCES block_pattern(network_id, site_id, id) ON DELETE RESTRICT,
    ADD CONSTRAINT page_block_pattern_required CHECK (block_type <> 'core.pattern' OR pattern_id IS NOT NULL);
CREATE INDEX page_block_pattern_reference_idx ON page_block(network_id, site_id, pattern_id) WHERE pattern_id IS NOT NULL;
CREATE FUNCTION trim_block_pattern_history() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM block_pattern_revision AS history WHERE history.network_id=NEW.network_id AND history.site_id=NEW.site_id AND history.pattern_id=NEW.pattern_id
        AND history.revision IN (SELECT candidate.revision FROM block_pattern_revision AS candidate
            JOIN block_pattern AS pattern ON pattern.network_id=candidate.network_id AND pattern.site_id=candidate.site_id AND pattern.id=candidate.pattern_id
            WHERE candidate.network_id=NEW.network_id AND candidate.site_id=NEW.site_id AND candidate.pattern_id=NEW.pattern_id
                AND candidate.revision<>pattern.revision AND candidate.revision IS DISTINCT FROM pattern.published_revision
            ORDER BY candidate.created_at DESC,candidate.revision DESC OFFSET 18);
    RETURN NEW;
END $$;
CREATE TRIGGER block_pattern_history_bound AFTER INSERT ON block_pattern_revision FOR EACH ROW EXECUTE FUNCTION trim_block_pattern_history();

CREATE TABLE block_note (
    id UUID PRIMARY KEY,
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    post_id BIGINT NOT NULL,
    client_id VARCHAR(100) NOT NULL CHECK (client_id ~ '^[a-zA-Z0-9_-]{1,100}$'),
    author_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
    reply_to UUID,
    resolved BOOLEAN NOT NULL DEFAULT FALSE,
    revision VARCHAR(43) NOT NULL CHECK (revision ~ '^[A-Za-z0-9_-]{43}$'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (network_id, site_id, post_id, client_id, id),
    FOREIGN KEY (post_id, network_id, site_id) REFERENCES post(id, network_id, site_id) ON DELETE CASCADE,
    FOREIGN KEY (network_id, site_id, post_id, client_id, reply_to) REFERENCES block_note(network_id, site_id, post_id, client_id, id) ON DELETE CASCADE,
    CHECK (reply_to IS NULL OR reply_to <> id)
);
CREATE INDEX block_note_list_idx ON block_note(network_id, site_id, post_id, client_id, created_at, id);

CREATE TABLE block_authoring_command (
    network_id BIGINT NOT NULL,
    site_id BIGINT NOT NULL,
    requester_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind VARCHAR(7) NOT NULL CHECK (kind IN ('pattern', 'note')),
    command_key UUID NOT NULL CHECK (command_key::TEXT ~ '^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
    request_hash CHAR(64) NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
    result_id UUID NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (network_id, site_id, requester_user_id, kind, command_key),
    FOREIGN KEY (network_id, site_id) REFERENCES sites(network_id, id) ON DELETE CASCADE
);
CREATE INDEX block_authoring_command_expiry_idx ON block_authoring_command(network_id, site_id, requester_user_id, expires_at, command_key);

CREATE FUNCTION enforce_block_authoring_bounds() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE parent block_note%ROWTYPE;
BEGIN
    IF TG_TABLE_NAME = 'block_pattern' THEN
        PERFORM pg_advisory_xact_lock(hashtextextended('block-pattern:' || NEW.network_id || ':' || NEW.site_id, 0));
        IF (SELECT COUNT(*) FROM block_pattern WHERE network_id=NEW.network_id AND site_id=NEW.site_id) >= 100 THEN
            RAISE EXCEPTION 'Pattern capacity reached' USING ERRCODE='P0001', CONSTRAINT='block_pattern_capacity';
        END IF;
    ELSIF TG_TABLE_NAME = 'block_note' THEN
        PERFORM pg_advisory_xact_lock(hashtextextended('block-note:' || NEW.network_id || ':' || NEW.site_id || ':' || NEW.post_id, 0));
        IF (SELECT COUNT(*) FROM block_note WHERE network_id=NEW.network_id AND site_id=NEW.site_id AND post_id=NEW.post_id) >= 100 THEN
            RAISE EXCEPTION 'Note capacity reached' USING ERRCODE='P0001', CONSTRAINT='block_note_capacity';
        END IF;
        IF NEW.reply_to IS NOT NULL THEN
            SELECT * INTO parent FROM block_note WHERE network_id=NEW.network_id AND site_id=NEW.site_id AND post_id=NEW.post_id AND client_id=NEW.client_id AND id=NEW.reply_to FOR SHARE;
            IF NOT FOUND OR parent.reply_to IS NOT NULL OR parent.resolved THEN
                RAISE EXCEPTION 'The note thread is unavailable' USING ERRCODE='23514', CONSTRAINT='block_note_thread';
            END IF;
        END IF;
    ELSE
        PERFORM pg_advisory_xact_lock(hashtextextended('block-authoring-create:' || NEW.network_id || ':' || NEW.site_id || ':' || NEW.requester_user_id, 0));
        IF (SELECT COUNT(*) FROM block_authoring_command WHERE network_id=NEW.network_id AND site_id=NEW.site_id AND requester_user_id=NEW.requester_user_id) >= 256 THEN
            RAISE EXCEPTION 'Authoring command capacity reached' USING ERRCODE='P0001', CONSTRAINT='block_authoring_command_capacity';
        END IF;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER block_pattern_capacity BEFORE INSERT ON block_pattern FOR EACH ROW EXECUTE FUNCTION enforce_block_authoring_bounds();
CREATE TRIGGER block_note_capacity BEFORE INSERT ON block_note FOR EACH ROW EXECUTE FUNCTION enforce_block_authoring_bounds();
CREATE TRIGGER block_authoring_command_capacity BEFORE INSERT ON block_authoring_command FOR EACH ROW EXECUTE FUNCTION enforce_block_authoring_bounds();

ALTER TABLE block_pattern ENABLE ROW LEVEL SECURITY;
ALTER TABLE block_pattern FORCE ROW LEVEL SECURITY;
ALTER TABLE block_pattern_revision ENABLE ROW LEVEL SECURITY;
ALTER TABLE block_pattern_revision FORCE ROW LEVEL SECURITY;
ALTER TABLE block_note ENABLE ROW LEVEL SECURITY;
ALTER TABLE block_note FORCE ROW LEVEL SECURITY;
ALTER TABLE block_authoring_command ENABLE ROW LEVEL SECURITY;
ALTER TABLE block_authoring_command FORCE ROW LEVEL SECURITY;
CREATE POLICY block_pattern_site ON block_pattern USING (app_network_matches(network_id) AND app_site_matches(site_id)) WITH CHECK (app_network_matches(network_id) AND app_site_matches(site_id));
CREATE POLICY block_pattern_revision_site ON block_pattern_revision USING (app_network_matches(network_id) AND app_site_matches(site_id)) WITH CHECK (app_network_matches(network_id) AND app_site_matches(site_id));
CREATE POLICY block_note_site ON block_note USING (app_network_matches(network_id) AND app_site_matches(site_id) AND NULLIF(current_setting('app.user_id', true), '') IS NOT NULL) WITH CHECK (app_network_matches(network_id) AND app_site_matches(site_id) AND NULLIF(current_setting('app.user_id', true), '') IS NOT NULL);
CREATE POLICY block_authoring_command_owner ON block_authoring_command USING (app_network_matches(network_id) AND app_site_matches(site_id) AND app_user_matches(requester_user_id)) WITH CHECK (app_network_matches(network_id) AND app_site_matches(site_id) AND app_user_matches(requester_user_id));
REVOKE ALL ON block_pattern, block_pattern_revision, block_note, block_authoring_command FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON block_pattern, block_note TO app_runtime;
GRANT SELECT, INSERT, DELETE ON block_pattern_revision, block_authoring_command TO app_runtime;

-- +migrate Down
DO $$ BEGIN RAISE EXCEPTION '00106_block_patterns_notes retains authored patterns, history and private notes; migrate them before removal'; END $$;
