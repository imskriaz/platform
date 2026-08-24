-- +migrate Up
-- Optimistic installation revisions prevent concurrent release requests from
-- silently replacing one another after slow remote downloads or extraction.

ALTER TABLE package_installations
    ADD COLUMN revision BIGINT NOT NULL DEFAULT 1,
    ADD CONSTRAINT package_installations_revision_positive CHECK (revision > 0);

CREATE FUNCTION increment_package_installation_revision()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.revision = OLD.revision + 1;
    RETURN NEW;
END;
$$;

CREATE TRIGGER package_installations_increment_revision
    BEFORE UPDATE ON package_installations
    FOR EACH ROW EXECUTE FUNCTION increment_package_installation_revision();

-- +migrate Down
DROP TRIGGER package_installations_increment_revision ON package_installations;
DROP FUNCTION increment_package_installation_revision();
ALTER TABLE package_installations DROP CONSTRAINT package_installations_revision_positive;
ALTER TABLE package_installations DROP COLUMN revision;
