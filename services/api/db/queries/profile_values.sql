-- Member profile value reads and writes. Person-owned facts live in
-- person_profile_value (owner-only); network_profile_value is the per-Network
-- projection carrying the visibility decision. Exactly one value column is
-- populated per row (enforced by the one-value CHECK constraint).

-- name: ListMemberNetworkValues :many
SELECT f.field_key,
       v.visibility,
       v.ordinal,
       v.value_string,
       v.value_number,
       v.value_boolean,
       v.value_timestamp,
       v.value_opaque
FROM network_profile_value v
JOIN field_def f ON f.id = v.field_def_id
WHERE v.network_id = sqlc.arg(network_id)::bigint
  AND v.account_id = sqlc.arg(account_id)::bigint
ORDER BY f.id, v.ordinal;

-- name: ListPersonValues :many
SELECT f.field_key,
       v.id,
       v.ordinal,
       v.value_string,
       v.value_number,
       v.value_boolean,
       v.value_timestamp,
       v.value_opaque
FROM person_profile_value v
JOIN field_def f ON f.id = v.field_def_id
WHERE v.account_id = sqlc.arg(account_id)::bigint
ORDER BY f.id, v.ordinal;

-- name: UpsertPersonProfileValue :one
INSERT INTO person_profile_value (
    account_id, field_def_id, ordinal,
    value_string, value_number, value_boolean, value_timestamp, value_opaque
) VALUES (
    sqlc.arg(account_id)::bigint, sqlc.arg(field_def_id)::bigint, sqlc.arg(ordinal)::int,
    sqlc.narg(value_string)::text, sqlc.narg(value_number)::numeric,
    sqlc.narg(value_boolean)::boolean, sqlc.narg(value_timestamp)::timestamptz,
    sqlc.narg(value_opaque)::jsonb
)
ON CONFLICT (account_id, field_def_id, ordinal) DO UPDATE SET
    value_string = EXCLUDED.value_string,
    value_number = EXCLUDED.value_number,
    value_boolean = EXCLUDED.value_boolean,
    value_timestamp = EXCLUDED.value_timestamp,
    value_opaque = EXCLUDED.value_opaque,
    updated_at = NOW()
RETURNING id;

-- name: UpsertNetworkProfileValue :exec
INSERT INTO network_profile_value (
    network_id, account_id, field_def_id, source_person_value_id, ordinal,
    value_string, value_number, value_boolean, value_timestamp, value_opaque, visibility
) VALUES (
    sqlc.arg(network_id)::bigint, sqlc.arg(account_id)::bigint, sqlc.arg(field_def_id)::bigint,
    sqlc.narg(source_person_value_id)::bigint, sqlc.arg(ordinal)::int,
    sqlc.narg(value_string)::text, sqlc.narg(value_number)::numeric,
    sqlc.narg(value_boolean)::boolean, sqlc.narg(value_timestamp)::timestamptz,
    sqlc.narg(value_opaque)::jsonb, sqlc.arg(visibility)
)
ON CONFLICT (network_id, account_id, field_def_id, ordinal) DO UPDATE SET
    source_person_value_id = EXCLUDED.source_person_value_id,
    value_string = EXCLUDED.value_string,
    value_number = EXCLUDED.value_number,
    value_boolean = EXCLUDED.value_boolean,
    value_timestamp = EXCLUDED.value_timestamp,
    value_opaque = EXCLUDED.value_opaque,
    visibility = EXCLUDED.visibility,
    updated_at = NOW();

-- name: DeleteNetworkProfileValues :exec
-- Clears every value row for a field the member emptied (ordinals collapse).
DELETE FROM network_profile_value
WHERE network_id = sqlc.arg(network_id)::bigint
  AND account_id = sqlc.arg(account_id)::bigint
  AND field_def_id = sqlc.arg(field_def_id)::bigint;

-- name: DeletePersonProfileValues :exec
DELETE FROM person_profile_value
WHERE account_id = sqlc.arg(account_id)::bigint
  AND field_def_id = sqlc.arg(field_def_id)::bigint;

-- name: InsertMemberAudit :exec
-- Member self-service edits are administrative evidence like any other.
INSERT INTO audit_log (network_id, site_id, actor_account_id, action_key, subject_type, subject_id, correlation_id, after_json)
VALUES (sqlc.arg(network_id)::bigint, sqlc.narg(site_id)::bigint, sqlc.arg(actor_account_id)::bigint,
        sqlc.arg(action_key), sqlc.arg(subject_type), sqlc.arg(subject_id),
        sqlc.arg(correlation_id), sqlc.narg(after_json)::jsonb);
