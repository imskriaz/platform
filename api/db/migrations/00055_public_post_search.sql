-- +migrate Up
-- Public archive search uses one bounded indexed document over published content.

CREATE INDEX post_public_search_idx
    ON post USING GIN (
        to_tsvector(
            'simple'::regconfig,
            COALESCE(title, '') || ' ' || COALESCE(excerpt, '') || ' ' || COALESCE(body_markdown, '')
        )
    )
    WHERE status = 'published' AND visibility = 'public';

-- +migrate Down
DROP INDEX post_public_search_idx;
