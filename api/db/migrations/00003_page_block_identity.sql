-- +migrate Up

ALTER TABLE page_block ADD COLUMN client_id VARCHAR(100);
UPDATE page_block SET client_id = 'legacy-' || id::TEXT WHERE client_id IS NULL;
ALTER TABLE page_block ALTER COLUMN client_id SET NOT NULL;
ALTER TABLE page_block ADD CONSTRAINT page_block_client_id_valid CHECK (client_id ~ '^[a-zA-Z0-9_-]{1,100}$');
CREATE UNIQUE INDEX page_block_post_client_id_unique ON page_block (network_id, site_id, post_id, client_id);
