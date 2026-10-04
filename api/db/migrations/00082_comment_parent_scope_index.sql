-- +migrate Up
-- Permanent comment deletion checks for any child status in one tenant.
-- Keep the lookup bounded without relying on the approved-only public index.
CREATE INDEX comment_parent_scope_idx
    ON comment (network_id, site_id, parent_comment_id, id);

-- +migrate Down
DROP INDEX IF EXISTS comment_parent_scope_idx;
