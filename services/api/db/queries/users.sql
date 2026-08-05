-- name: CreateAccount :one
INSERT INTO account (
    entity_id, email, phone, display_name
) VALUES (
    $1, $2, $3, $4
) RETURNING *;

-- name: GetAccountByID :one
SELECT * FROM account
WHERE entity_id = $1 AND status = 'active';

-- name: GetAccountByEmail :one
SELECT * FROM account
WHERE email = $1 AND status = 'active';

-- name: CreateSpace :one
INSERT INTO space (
    entity_id, network_id, parent_space_id, name, slug, space_type
) VALUES (
    $1, $2, $3, $4, $5, $6
) RETURNING *;

-- name: ListSpacesForNetwork :many
SELECT * FROM space
WHERE network_id = $1 AND status = 'active'
ORDER BY created_at DESC;

-- name: CreateMembership :one
INSERT INTO membership (
    network_id, account_id, space_entity_id, status
) VALUES (
    $1, $2, $3, $4
) RETURNING *;
