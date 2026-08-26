-- +migrate Up
-- Optimistic revisions prevent concurrent Plugin, Theme, or Language release replacement.

ALTER TABLE plugin_installations ADD COLUMN revision BIGINT NOT NULL DEFAULT 1, ADD CONSTRAINT plugin_installations_revision_positive CHECK (revision > 0);
ALTER TABLE theme_installations ADD COLUMN revision BIGINT NOT NULL DEFAULT 1, ADD CONSTRAINT theme_installations_revision_positive CHECK (revision > 0);
ALTER TABLE language_installations ADD COLUMN revision BIGINT NOT NULL DEFAULT 1, ADD CONSTRAINT language_installations_revision_positive CHECK (revision > 0);

CREATE FUNCTION increment_extension_installation_revision() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.revision = OLD.revision + 1; RETURN NEW; END;
$$;
CREATE TRIGGER plugin_installations_increment_revision BEFORE UPDATE ON plugin_installations FOR EACH ROW EXECUTE FUNCTION increment_extension_installation_revision();
CREATE TRIGGER theme_installations_increment_revision BEFORE UPDATE ON theme_installations FOR EACH ROW EXECUTE FUNCTION increment_extension_installation_revision();
CREATE TRIGGER language_installations_increment_revision BEFORE UPDATE ON language_installations FOR EACH ROW EXECUTE FUNCTION increment_extension_installation_revision();

-- +migrate Down
DROP TRIGGER plugin_installations_increment_revision ON plugin_installations;
DROP TRIGGER theme_installations_increment_revision ON theme_installations;
DROP TRIGGER language_installations_increment_revision ON language_installations;
DROP FUNCTION increment_extension_installation_revision();
ALTER TABLE plugin_installations DROP CONSTRAINT plugin_installations_revision_positive, DROP COLUMN revision;
ALTER TABLE theme_installations DROP CONSTRAINT theme_installations_revision_positive, DROP COLUMN revision;
ALTER TABLE language_installations DROP CONSTRAINT language_installations_revision_positive, DROP COLUMN revision;
