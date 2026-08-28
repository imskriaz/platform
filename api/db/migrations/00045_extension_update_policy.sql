-- +migrate Up
-- WordPress-style update preferences remain with each installed extension authority.

ALTER TABLE plugin_installations
    ADD COLUMN marketplace_slug VARCHAR(160),
    ADD COLUMN auto_update BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN update_channel VARCHAR(10) NOT NULL DEFAULT 'stable'
        CHECK (update_channel IN ('stable', 'beta'));
ALTER TABLE theme_installations
    ADD COLUMN marketplace_slug VARCHAR(160),
    ADD COLUMN auto_update BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN update_channel VARCHAR(10) NOT NULL DEFAULT 'stable'
        CHECK (update_channel IN ('stable', 'beta'));
ALTER TABLE language_installations
    ADD COLUMN marketplace_slug VARCHAR(160),
    ADD COLUMN auto_update BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN update_channel VARCHAR(10) NOT NULL DEFAULT 'stable'
        CHECK (update_channel IN ('stable', 'beta'));

UPDATE plugin_installations SET marketplace_slug = plugin_key;
UPDATE theme_installations SET marketplace_slug = theme_key;
UPDATE language_installations SET marketplace_slug = language_key;
ALTER TABLE plugin_installations ALTER COLUMN marketplace_slug SET NOT NULL,
    ADD CONSTRAINT plugin_installations_marketplace_slug_valid CHECK (marketplace_slug ~ '^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$');
ALTER TABLE theme_installations ALTER COLUMN marketplace_slug SET NOT NULL,
    ADD CONSTRAINT theme_installations_marketplace_slug_valid CHECK (marketplace_slug ~ '^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$');
ALTER TABLE language_installations ALTER COLUMN marketplace_slug SET NOT NULL,
    ADD CONSTRAINT language_installations_marketplace_slug_valid CHECK (marketplace_slug ~ '^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$');

CREATE INDEX plugin_installations_auto_update_idx
    ON plugin_installations (update_channel, plugin_key) WHERE auto_update AND status <> 'quarantined';
CREATE INDEX theme_installations_auto_update_idx
    ON theme_installations (update_channel, theme_key) WHERE auto_update AND status <> 'quarantined';
CREATE INDEX language_installations_auto_update_idx
    ON language_installations (update_channel, language_key) WHERE auto_update AND status <> 'quarantined';

-- +migrate Down
DROP INDEX language_installations_auto_update_idx;
DROP INDEX theme_installations_auto_update_idx;
DROP INDEX plugin_installations_auto_update_idx;
ALTER TABLE language_installations DROP COLUMN update_channel, DROP COLUMN auto_update, DROP COLUMN marketplace_slug;
ALTER TABLE theme_installations DROP COLUMN update_channel, DROP COLUMN auto_update, DROP COLUMN marketplace_slug;
ALTER TABLE plugin_installations DROP COLUMN update_channel, DROP COLUMN auto_update, DROP COLUMN marketplace_slug;
