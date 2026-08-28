-- +migrate Up
-- Automatic update scans rotate by extension key so unchanged rows cannot starve later installations.

DROP INDEX plugin_installations_auto_update_idx;
DROP INDEX theme_installations_auto_update_idx;
DROP INDEX language_installations_auto_update_idx;

CREATE INDEX plugin_installations_auto_update_idx
    ON plugin_installations (plugin_key) WHERE auto_update AND status <> 'quarantined';
CREATE INDEX theme_installations_auto_update_idx
    ON theme_installations (theme_key) WHERE auto_update AND status <> 'quarantined';
CREATE INDEX language_installations_auto_update_idx
    ON language_installations (language_key) WHERE auto_update AND status <> 'quarantined';

-- +migrate Down
DROP INDEX language_installations_auto_update_idx;
DROP INDEX theme_installations_auto_update_idx;
DROP INDEX plugin_installations_auto_update_idx;

CREATE INDEX plugin_installations_auto_update_idx
    ON plugin_installations (update_channel, plugin_key) WHERE auto_update AND status <> 'quarantined';
CREATE INDEX theme_installations_auto_update_idx
    ON theme_installations (update_channel, theme_key) WHERE auto_update AND status <> 'quarantined';
CREATE INDEX language_installations_auto_update_idx
    ON language_installations (update_channel, language_key) WHERE auto_update AND status <> 'quarantined';
