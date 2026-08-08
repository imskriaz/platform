-- Content queries executed by the content service inside tenant transactions,
-- plus the search-projection read/write contract used by the outbox worker.

-- name: ListTenantPosts :many
-- Drafts and other non-published states are visible only to content managers;
-- everyone else receives published content only.
SELECT p.entity_id::text AS id,
       p.type_def_id::text AS type_def_id,
       p.title,
       p.slug,
       COALESCE(p.body_markdown, '') AS body_markdown,
       p.status,
       COALESCE(t.type_key, 'article') AS type_key,
       COALESCE(a.display_name, '') AS author_name,
       p.published_at,
       p.updated_at
FROM post p
LEFT JOIN type_def t ON t.id = p.type_def_id
LEFT JOIN entity e ON e.id = p.entity_id
LEFT JOIN account a ON a.entity_id = e.owner_entity_id
WHERE p.network_id = sqlc.arg(network_id)::bigint AND p.site_id = sqlc.arg(site_id)::bigint
  AND (sqlc.arg(include_all_states)::boolean OR p.status = 'published')
ORDER BY p.updated_at DESC, p.entity_id DESC;

-- name: GetActivePostTypeKey :one
SELECT t.type_key
FROM type_def t
WHERE t.id = sqlc.arg(type_def_id)::bigint AND t.network_id = sqlc.arg(network_id)::bigint
  AND t.target_kind = 'post' AND t.status = 'active';

-- name: CreatePostRow :one
INSERT INTO post (entity_id, network_id, site_id, type_def_id, title, slug, body_markdown, status)
VALUES (sqlc.arg(entity_id)::bigint, sqlc.arg(network_id)::bigint, sqlc.narg(site_id)::bigint,
        sqlc.arg(type_def_id)::bigint, sqlc.arg(title), sqlc.arg(slug), sqlc.narg(body_markdown), 'draft')
RETURNING entity_id;

-- name: GetPostForIndexing :one
SELECT p.title,
       COALESCE(p.body_markdown, '') AS body_markdown
FROM post p
WHERE p.entity_id = sqlc.arg(post_entity_id)::bigint;

-- name: UpsertSearchDocument :exec
INSERT INTO search_document (
    network_id, subject_entity_id, entity_kind, title, content_text, tsv_content
) VALUES (
    sqlc.arg(network_id)::bigint, sqlc.arg(subject_entity_id)::bigint, sqlc.arg(entity_kind)::text,
    sqlc.arg(title)::text, sqlc.narg(content_text)::text,
    to_tsvector('english', sqlc.arg(title)::text || ' ' || COALESCE(sqlc.narg(content_text)::text, ''))
)
ON CONFLICT (subject_entity_id) DO UPDATE SET
    title = EXCLUDED.title,
    content_text = EXCLUDED.content_text,
    tsv_content = EXCLUDED.tsv_content,
    updated_at = NOW();

-- name: DeleteSearchDocument :exec
DELETE FROM search_document
WHERE subject_entity_id = sqlc.arg(subject_entity_id)::bigint;
