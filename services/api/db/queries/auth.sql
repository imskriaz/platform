-- name: CreateAuthChallenge :one
INSERT INTO auth_challenge (
    user_identity_id, challenge_type, code_hash, expires_at
) VALUES (
    $1, $2, $3, $4
) RETURNING *;

-- name: GetAuthChallenge :one
SELECT * FROM auth_challenge
WHERE id = $1 AND expires_at > NOW() AND verified_at IS NULL;

-- name: MarkChallengeVerified :exec
UPDATE auth_challenge
SET verified_at = NOW()
WHERE id = $1;

-- name: CreateAuthSession :one
INSERT INTO auth_session (
    account_id, network_id, scope_type, ip_address, user_agent, expires_at
) VALUES (
    $1, $2, 'network', $3, $4, $5
) RETURNING *;

-- name: GetActiveAuthSession :one
SELECT * FROM auth_session
WHERE id = $1 AND is_revoked = FALSE AND expires_at > NOW();

-- name: RevokeAuthSession :exec
UPDATE auth_session
SET is_revoked = TRUE
WHERE id = $1;
-- name: ListPermissionKeys :many
SELECT permission_key::TEXT
FROM permission_catalog
ORDER BY permission_key;
