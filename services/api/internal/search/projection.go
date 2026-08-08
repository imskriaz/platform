// Package search maintains the rebuildable search_document projection. It is
// the outbox worker's consumer for content events; the projection is the only
// read model for full-text search and is rebuildable from the post table.
package search

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/alumnicommons/platform/services/api/internal/outbox"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// PostProjection upserts the search_document row for a post whenever a
// post.upserted event is dispatched. A deleted or vanished post removes the
// projection row, so the index never serves phantom content.
type PostProjection struct {
	pool *pgxpool.Pool
}

func NewPostProjection(pool *pgxpool.Pool) *PostProjection {
	return &PostProjection{pool: pool}
}

func (p *PostProjection) Handle(ctx context.Context, event outbox.Event) error {
	var payload struct {
		PostEntityID int64 `json:"post_entity_id"`
	}
	if err := json.Unmarshal(event.Payload, &payload); err != nil {
		return fmt.Errorf("decode %s payload: %w", event.Type, err)
	}
	if payload.PostEntityID < 1 {
		return fmt.Errorf("%s payload requires post_entity_id", event.Type)
	}
	return tenancy.ExecInNetworkTx(ctx, p.pool, event.NetworkID, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		post, err := q.GetPostForIndexing(ctx, payload.PostEntityID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return q.DeleteSearchDocument(ctx, payload.PostEntityID)
			}
			return fmt.Errorf("load post %d for indexing: %w", payload.PostEntityID, err)
		}
		return q.UpsertSearchDocument(ctx, dbgen.UpsertSearchDocumentParams{
			NetworkID:       event.NetworkID,
			SubjectEntityID: payload.PostEntityID,
			EntityKind:      "post",
			Title:           post.Title,
			ContentText:     &post.BodyMarkdown,
		})
	})
}
