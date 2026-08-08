package outbox

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/jackc/pgx/v5"
)

// Event types are the producer/consumer contract between services and the
// worker. Every type registered here must have exactly one producer call site
// and one handler registered in cmd/worker.
const (
	// EventPostUpserted fires when a post is created or changed; the search
	// projection consumes it. Payload: {"post_entity_id": <id>}.
	EventPostUpserted = "post.upserted"
)

// Emit inserts an outbox event inside the caller's transaction, so the event
// and the state change commit or roll back together.
func Emit(ctx context.Context, tx pgx.Tx, networkID int64, eventType, aggregateType string, aggregateID int64, payload any) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("marshal outbox payload for %s: %w", eventType, err)
	}
	if _, err := dbgen.New(tx).InsertOutboxEvent(ctx, dbgen.InsertOutboxEventParams{
		NetworkID:     networkID,
		EventType:     eventType,
		AggregateType: aggregateType,
		AggregateID:   aggregateID,
		Payload:       body,
	}); err != nil {
		return fmt.Errorf("insert %s outbox event: %w", eventType, err)
	}
	return nil
}
