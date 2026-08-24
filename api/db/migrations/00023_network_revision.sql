-- +migrate Up
ALTER TABLE networks
    ADD COLUMN revision BIGINT NOT NULL DEFAULT 1,
    ADD CONSTRAINT networks_revision_positive CHECK (revision > 0);

CREATE FUNCTION increment_network_revision()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    NEW.revision = OLD.revision + 1;
    RETURN NEW;
END;
$$;

CREATE TRIGGER networks_increment_revision
    BEFORE UPDATE ON networks
    FOR EACH ROW EXECUTE FUNCTION increment_network_revision();

-- +migrate Down
DROP TRIGGER networks_increment_revision ON networks;
DROP FUNCTION increment_network_revision();
ALTER TABLE networks DROP CONSTRAINT networks_revision_positive;
ALTER TABLE networks DROP COLUMN revision;
