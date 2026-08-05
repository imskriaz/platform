-- +goose Up
ALTER TABLE outbox_event
    ADD COLUMN available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN locked_at TIMESTAMPTZ,
    ADD COLUMN locked_by VARCHAR(120),
    ADD COLUMN last_error TEXT,
    ADD CONSTRAINT outbox_event_status_check
        CHECK (status IN ('pending', 'processing', 'failed', 'processed')),
    ADD CONSTRAINT outbox_event_lock_check
        CHECK (
            (status = 'processing' AND locked_at IS NOT NULL AND locked_by IS NOT NULL)
            OR status <> 'processing'
        );

CREATE INDEX outbox_event_dispatch_idx
    ON outbox_event (network_id, available_at, id)
    WHERE status IN ('pending', 'failed');

-- +goose Down
DROP INDEX IF EXISTS outbox_event_dispatch_idx;
ALTER TABLE outbox_event
    DROP CONSTRAINT IF EXISTS outbox_event_lock_check,
    DROP CONSTRAINT IF EXISTS outbox_event_status_check,
    DROP COLUMN IF EXISTS last_error,
    DROP COLUMN IF EXISTS locked_by,
    DROP COLUMN IF EXISTS locked_at,
    DROP COLUMN IF EXISTS available_at;

