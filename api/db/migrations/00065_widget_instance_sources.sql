-- +migrate Up
-- A contribution may have several independently ordered instances. Content
-- remains in its canonical Post block; the locator deliberately survives
-- missing/deleted sources so the Customiser can show and repair the placement.
ALTER TABLE site_widget_placement ADD COLUMN placement_id UUID NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE site_widget_placement ADD COLUMN source_post_id BIGINT;
ALTER TABLE site_widget_placement ADD COLUMN source_client_id VARCHAR(100);
ALTER TABLE site_widget_placement ADD CONSTRAINT site_widget_source_valid CHECK (
    (source_post_id IS NULL AND source_client_id IS NULL)
    OR (source_post_id IS NOT NULL AND source_post_id > 0 AND source_client_id IS NOT NULL
        AND source_client_id ~ '^[a-zA-Z0-9_-]{1,100}$')
);
ALTER TABLE site_widget_placement DROP CONSTRAINT site_widget_placement_pkey;
ALTER TABLE site_widget_placement ADD PRIMARY KEY (network_id, site_id, placement_id);
ALTER TABLE site_widget_placement ALTER COLUMN placement_id DROP DEFAULT;

-- +migrate Down
-- Multiple placements cannot be collapsed without discarding user choices.
-- +migrate StatementBegin
DO $$ BEGIN RAISE EXCEPTION '00065_widget_instance_sources requires an explicit data cutover to reverse'; END $$;
-- +migrate StatementEnd
