-- name: CreatePost :one
INSERT INTO post (
    entity_id, network_id, site_id, type_def_id, title, slug, body_markdown, status
) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8
) RETURNING *;

-- name: GetPostByID :one
SELECT * FROM post
WHERE entity_id = $1;

-- name: ListPostsForNetwork :many
SELECT * FROM post
WHERE network_id = $1 AND status = 'published'
ORDER BY created_at DESC
LIMIT $2 OFFSET $3;

-- name: UpsertSearchDocument :exec
INSERT INTO search_document (
    network_id, subject_entity_id, entity_kind, title, content_text, tsv_content
) VALUES (
    $1, $2, $3, $4, $5, to_tsvector('english', $4 || ' ' || COALESCE($5, ''))
)
ON CONFLICT (subject_entity_id) DO UPDATE SET
    title = EXCLUDED.title,
    content_text = EXCLUDED.content_text,
    tsv_content = EXCLUDED.tsv_content,
    updated_at = NOW();

-- name: SearchEntities :many
SELECT subject_entity_id, entity_kind, title, content_text, ts_rank(tsv_content, plainto_tsquery('english', $2)) AS rank
FROM search_document
WHERE network_id = $1 AND tsv_content @@ plainto_tsquery('english', $2)
ORDER BY rank DESC
LIMIT $3;
