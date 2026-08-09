package outbox

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrNoHandler = errors.New("no outbox handler is registered")

type Event struct {
	ID            int64
	NetworkID     int64
	Type          string
	AggregateType string
	AggregateID   int64
	Payload       json.RawMessage
	RetryCount    int32
}

type Dispatcher interface {
	Dispatch(context.Context, Event) error
}

type Handler func(context.Context, Event) error

// Router makes event handling explicit: an unknown type is retained and
// retried instead of being silently acknowledged and lost.
type Router map[string]Handler

func (r Router) Dispatch(ctx context.Context, event Event) error {
	handler, ok := r[event.Type]
	if !ok {
		return fmt.Errorf("%w: %s", ErrNoHandler, event.Type)
	}
	return handler(ctx, event)
}

type Worker struct {
	pool       *pgxpool.Pool
	dispatcher Dispatcher
	id         string
	batchSize  int32
	maxRetries int32
}

// NewWorker requires explicit tuning values; the process entrypoint owns the
// documented defaults (OUTBOX_BATCH_SIZE / OUTBOX_MAX_RETRIES).
func NewWorker(pool *pgxpool.Pool, dispatcher Dispatcher, id string, batchSize, maxRetries int32) (*Worker, error) {
	if pool == nil || dispatcher == nil || id == "" {
		return nil, errors.New("pool, dispatcher, and worker id are required")
	}
	if batchSize < 1 || maxRetries < 1 {
		return nil, errors.New("batch size and max retries must be positive")
	}
	return &Worker{pool: pool, dispatcher: dispatcher, id: id, batchSize: batchSize, maxRetries: maxRetries}, nil
}

func (w *Worker) Run(ctx context.Context, pollInterval time.Duration) error {
	if pollInterval <= 0 {
		pollInterval = time.Second
	}
	ticker := time.NewTicker(pollInterval)
	defer ticker.Stop()
	for {
		if err := w.RunOnce(ctx); err != nil && !errors.Is(err, context.Canceled) {
			log.Printf("outbox cycle failed: %v", err)
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-ticker.C:
		}
	}
}

func (w *Worker) RunOnce(ctx context.Context) error {
	networkIDs, err := dbgen.New(w.pool).ListActiveNetworkIDs(ctx)
	if err != nil {
		return fmt.Errorf("list active networks: %w", err)
	}
	for _, networkID := range networkIDs {
		events, err := w.claim(ctx, networkID)
		if err != nil {
			return err
		}
		for _, event := range events {
			dispatchErr := w.dispatcher.Dispatch(ctx, event)
			if err := w.finish(ctx, event, dispatchErr); err != nil {
				return err
			}
		}
	}
	return nil
}

func (w *Worker) claim(ctx context.Context, networkID int64) ([]Event, error) {
	var claimed []dbgen.ClaimOutboxEventsRow
	err := w.withNetworkTx(ctx, networkID, func(queries *dbgen.Queries) error {
		workerID := w.id
		rows, err := queries.ClaimOutboxEvents(ctx, dbgen.ClaimOutboxEventsParams{
			WorkerID: &workerID, MaxRetries: w.maxRetries, BatchSize: w.batchSize,
		})
		claimed = rows
		return err
	})
	if err != nil {
		return nil, fmt.Errorf("claim Network %d outbox: %w", networkID, err)
	}

	events := make([]Event, 0, len(claimed))
	for _, row := range claimed {
		events = append(events, Event{
			ID: row.ID, NetworkID: row.NetworkID, Type: row.EventType,
			AggregateType: row.AggregateType, AggregateID: row.AggregateID,
			Payload: json.RawMessage(row.Payload), RetryCount: row.RetryCount,
		})
	}
	return events, nil
}

func (w *Worker) finish(ctx context.Context, event Event, dispatchErr error) error {
	return w.withNetworkTx(ctx, event.NetworkID, func(queries *dbgen.Queries) error {
		workerID := w.id
		if dispatchErr == nil {
			rows, err := queries.MarkOutboxEventProcessed(ctx, dbgen.MarkOutboxEventProcessedParams{
				ID: event.ID, NetworkID: event.NetworkID, WorkerID: &workerID,
			})
			if err == nil && rows != 1 {
				return fmt.Errorf("processed acknowledgement affected %d rows", rows)
			}
			return err
		}

		delay := int32(1 << min(event.RetryCount, 8))
		rows, err := queries.MarkOutboxEventFailed(ctx, dbgen.MarkOutboxEventFailedParams{
			DelaySeconds: delay, LastError: dispatchErr.Error(), ID: event.ID,
			NetworkID: event.NetworkID, WorkerID: &workerID,
		})
		if err == nil && rows != 1 {
			return fmt.Errorf("failed acknowledgement affected %d rows", rows)
		}
		return err
	})
}

func (w *Worker) withNetworkTx(ctx context.Context, networkID int64, fn func(*dbgen.Queries) error) error {
	return tenancy.ExecInNetworkTx(ctx, w.pool, networkID, func(tx pgx.Tx) error {
		return fn(dbgen.New(tx))
	})
}
