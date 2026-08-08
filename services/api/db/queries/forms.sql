-- Form submission queries. A submission is an entity (kind
-- 'form_submission') plus its subtype row; answers live in
-- entity_field_value keyed by the submission entity.

-- name: GetFormPostSiteID :one
-- Inside a tenant transaction RLS already restricts this to the resolved
-- Network; the service additionally pins the resolved Site.
SELECT COALESCE(p.site_id::text, '') AS site_id
FROM post p
WHERE p.entity_id = sqlc.arg(form_post_id)::bigint;

-- name: CreateFormSubmissionRow :one
INSERT INTO form_submission (entity_id, network_id, site_id, form_post_id, submitter_account_id, status)
VALUES (sqlc.arg(entity_id)::bigint, sqlc.arg(network_id)::bigint, sqlc.arg(site_id)::bigint,
        sqlc.arg(form_post_id)::bigint, sqlc.narg(submitter_account_id)::bigint, 'submitted')
RETURNING entity_id, created_at;
