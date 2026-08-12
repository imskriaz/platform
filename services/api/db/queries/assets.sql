-- name: CountAdminAssets :one
SELECT COUNT(*)
FROM assets
WHERE network_id = sqlc.arg(network_id)::TEXT::BIGINT
  AND site_id = sqlc.arg(site_id)::TEXT::BIGINT
  AND status = sqlc.arg(status)
  AND (
      sqlc.arg(kind)::TEXT = 'all'
      OR (sqlc.arg(kind)::TEXT = 'image' AND mime_type LIKE 'image/%')
      OR (sqlc.arg(kind)::TEXT = 'file' AND mime_type NOT LIKE 'image/%')
  )
  AND (
      sqlc.arg(search)::TEXT = ''
      OR LOWER(file_name) LIKE LOWER(sqlc.arg(search)::TEXT) || '%'
  );

-- name: ListAdminAssets :many
SELECT id::TEXT,
       network_id::TEXT,
       site_id::TEXT,
       uploaded_by_user_id::TEXT,
       object_key,
       file_name,
       mime_type,
       size_bytes,
       checksum_sha256,
       COALESCE(alt_text, '')::TEXT AS alt_text,
       status,
       created_at,
       updated_at
FROM assets
WHERE network_id = sqlc.arg(network_id)::TEXT::BIGINT
  AND site_id = sqlc.arg(site_id)::TEXT::BIGINT
  AND status = sqlc.arg(status)
  AND (
      sqlc.arg(kind)::TEXT = 'all'
      OR (sqlc.arg(kind)::TEXT = 'image' AND mime_type LIKE 'image/%')
      OR (sqlc.arg(kind)::TEXT = 'file' AND mime_type NOT LIKE 'image/%')
  )
  AND (
      sqlc.arg(search)::TEXT = ''
      OR LOWER(file_name) LIKE LOWER(sqlc.arg(search)::TEXT) || '%'
  )
ORDER BY created_at DESC, id DESC
LIMIT sqlc.arg(result_limit) OFFSET sqlc.arg(result_offset);

-- name: GetActiveAsset :one
SELECT id::TEXT,
       network_id::TEXT,
       site_id::TEXT,
       uploaded_by_user_id::TEXT,
       object_key,
       file_name,
       mime_type,
       size_bytes,
       checksum_sha256,
       COALESCE(alt_text, '')::TEXT AS alt_text,
       status,
       created_at,
       updated_at
FROM assets
WHERE id = sqlc.arg(asset_id)::TEXT::BIGINT
  AND network_id = sqlc.arg(network_id)::TEXT::BIGINT
  AND site_id = sqlc.arg(site_id)::TEXT::BIGINT
  AND status = 'active';

-- name: GetAdminAsset :one
SELECT id::TEXT,
       network_id::TEXT,
       site_id::TEXT,
       uploaded_by_user_id::TEXT,
       object_key,
       file_name,
       mime_type,
       size_bytes,
       checksum_sha256,
       COALESCE(alt_text, '')::TEXT AS alt_text,
       status,
       created_at,
       updated_at
FROM assets
WHERE id = sqlc.arg(asset_id)::TEXT::BIGINT
  AND network_id = sqlc.arg(network_id)::TEXT::BIGINT
  AND site_id = sqlc.arg(site_id)::TEXT::BIGINT;

-- name: LockAdminAssets :many
SELECT id::TEXT,
       network_id::TEXT,
       site_id::TEXT,
       uploaded_by_user_id::TEXT,
       object_key,
       file_name,
       mime_type,
       size_bytes,
       checksum_sha256,
       COALESCE(alt_text, '')::TEXT AS alt_text,
       status,
       created_at,
       updated_at
FROM assets
WHERE id = ANY(sqlc.arg(asset_ids)::TEXT[]::BIGINT[])
  AND network_id = sqlc.arg(network_id)::TEXT::BIGINT
  AND site_id = sqlc.arg(site_id)::TEXT::BIGINT
ORDER BY id
FOR UPDATE;

-- name: InsertAsset :one
INSERT INTO assets (
    network_id,
    site_id,
    uploaded_by_user_id,
    object_key,
    file_name,
    mime_type,
    size_bytes,
    checksum_sha256,
    alt_text
)
VALUES (
    sqlc.arg(network_id)::TEXT::BIGINT,
    sqlc.arg(site_id)::TEXT::BIGINT,
    sqlc.arg(user_id)::TEXT::BIGINT,
    sqlc.arg(object_key),
    sqlc.arg(file_name),
    sqlc.arg(mime_type),
    sqlc.arg(size_bytes),
    sqlc.arg(checksum_sha256),
    NULLIF(sqlc.arg(alt_text)::TEXT, '')
)
RETURNING id::TEXT,
          network_id::TEXT,
          site_id::TEXT,
          uploaded_by_user_id::TEXT,
          object_key,
          file_name,
          mime_type,
          size_bytes,
          checksum_sha256,
          COALESCE(alt_text, '')::TEXT AS alt_text,
          status,
          created_at,
          updated_at;

-- name: UpdateAssetMetadata :exec
UPDATE assets
SET file_name = sqlc.arg(file_name),
    alt_text = NULLIF(sqlc.arg(alt_text)::TEXT, '')
WHERE id = sqlc.arg(asset_id)::TEXT::BIGINT
  AND network_id = sqlc.arg(network_id)::TEXT::BIGINT
  AND site_id = sqlc.arg(site_id)::TEXT::BIGINT;

-- name: UpdateAssetsStatus :execrows
UPDATE assets
SET status = sqlc.arg(status)
WHERE id = ANY(sqlc.arg(asset_ids)::TEXT[]::BIGINT[])
  AND network_id = sqlc.arg(network_id)::TEXT::BIGINT
  AND site_id = sqlc.arg(site_id)::TEXT::BIGINT;

-- name: DeleteAsset :execrows
DELETE FROM assets
WHERE id = sqlc.arg(asset_id)::TEXT::BIGINT
  AND network_id = sqlc.arg(network_id)::TEXT::BIGINT
  AND site_id = sqlc.arg(site_id)::TEXT::BIGINT
  AND status = 'deleted';
