-- name: ListActiveNetworkIDs :many
SELECT network_id
FROM active_network_dispatch_scope
ORDER BY network_id;

-- name: InsertOutboxEvent :one
-- Producers call this inside the same transaction as the mutation, so the
-- event and the state change commit or roll back together.
INSERT INTO outbox_event (network_id, event_type, aggregate_type, aggregate_id, payload)
VALUES (sqlc.arg(network_id)::bigint, sqlc.arg(event_type), sqlc.arg(aggregate_type),
        sqlc.arg(aggregate_id)::bigint, sqlc.arg(payload))
RETURNING id;

-- name: ClaimOutboxEvents :many
UPDATE outbox_event AS event
SET status = 'processing',
    locked_at = NOW(),
    locked_by = sqlc.arg(worker_id),
    last_error = NULL
WHERE event.id IN (
    SELECT candidate.id
    FROM outbox_event AS candidate
    WHERE (
          candidate.status IN ('pending', 'failed')
          OR (candidate.status = 'processing' AND candidate.locked_at < NOW() - INTERVAL '5 minutes')
      )
      AND candidate.available_at <= NOW()
      AND candidate.retry_count < sqlc.arg(max_retries)
    ORDER BY candidate.available_at, candidate.id
    FOR UPDATE SKIP LOCKED
    LIMIT sqlc.arg(batch_size)
)
RETURNING event.id,
          event.network_id,
          event.event_type,
          event.aggregate_type,
          event.aggregate_id,
          event.payload,
          event.retry_count;

-- name: MarkOutboxEventProcessed :execrows
UPDATE outbox_event
SET status = 'processed',
    processed_at = NOW(),
    locked_at = NULL,
    locked_by = NULL,
    last_error = NULL
WHERE id = sqlc.arg(id)
  AND network_id = sqlc.arg(network_id)
  AND status = 'processing'
  AND locked_by = sqlc.arg(worker_id);

-- name: MarkOutboxEventFailed :execrows
UPDATE outbox_event
SET status = 'failed',
    retry_count = retry_count + 1,
    available_at = NOW() + make_interval(secs => sqlc.arg(delay_seconds)::int),
    locked_at = NULL,
    locked_by = NULL,
    last_error = LEFT(sqlc.arg(last_error), 4000)
WHERE id = sqlc.arg(id)
  AND network_id = sqlc.arg(network_id)
  AND status = 'processing'
  AND locked_by = sqlc.arg(worker_id);
