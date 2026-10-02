-- +migrate Up
-- Upload intent stays on the existing asset authority before a file is written.
-- Existing objects are ready; new application uploads explicitly reserve staged.
ALTER TABLE assets ADD COLUMN storage_state TEXT NOT NULL DEFAULT 'ready'
  CHECK (storage_state IN ('staged', 'ready'));
CREATE INDEX assets_storage_recovery_idx ON assets (updated_at, id)
  WHERE storage_state = 'staged' OR purge_started_at IS NOT NULL;

-- +migrate Down
DROP INDEX assets_storage_recovery_idx;
ALTER TABLE assets DROP COLUMN storage_state;
