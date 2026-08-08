// Package workflows persists form submissions. A submission is an entity of
// kind form_submission plus its subtype row; it is written inside the tenant
// transaction, so row level security confines it to the resolved Network.
package workflows

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrInvalidInput = errors.New("invalid input")
	ErrFormNotFound = errors.New("no form with this id exists on the resolved Site")
)

type FormSubmissionDTO struct {
	ID         string `json:"id"`
	NetworkID  string `json:"network_id"`
	FormPostID string `json:"form_post_id"`
	Status     string `json:"status"`
	CreatedAt  string `json:"created_at"`
}

type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}

func parseID(name, raw string) (int64, error) {
	var id int64
	if _, err := fmt.Sscanf(raw, "%d", &id); err != nil || id < 1 {
		return 0, fmt.Errorf("%w: %s must be a positive integer", ErrInvalidInput, name)
	}
	return id, nil
}

// SubmitForm records a member's submission for a form post on the resolved
// Site. The form must exist on this Site; the submitting account is stored
// with the submission.
func (s *Service) SubmitForm(ctx context.Context, tCtx tenancy.TenantContext, formPostID string) (*FormSubmissionDTO, error) {
	postID, err := parseID("form_post_id", formPostID)
	if err != nil {
		return nil, err
	}
	networkID, err := parseID("network_id", tCtx.GetNetworkID())
	if err != nil {
		return nil, err
	}
	siteID, err := parseID("site_id", tCtx.SiteID)
	if err != nil {
		return nil, err
	}
	var submitterID *int64
	if tCtx.AccountID != "" {
		id, err := parseID("account_id", tCtx.AccountID)
		if err != nil {
			return nil, err
		}
		submitterID = &id
	}

	sub := &FormSubmissionDTO{
		NetworkID:  tCtx.GetNetworkID(),
		FormPostID: formPostID,
		Status:     "submitted",
	}
	err = tenancy.ExecInTenantTx(ctx, s.pool, tCtx, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		formSiteID, err := q.GetFormPostSiteID(ctx, postID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrFormNotFound
			}
			return fmt.Errorf("resolve form post: %w", err)
		}
		if formSiteID != tCtx.SiteID {
			return ErrFormNotFound
		}

		entityID, err := q.CreateEntity(ctx, dbgen.CreateEntityParams{
			NetworkID:     &networkID,
			Kind:          "form_submission",
			Status:        "active",
			OwnerEntityID: submitterID,
		})
		if err != nil {
			return fmt.Errorf("insert entity for form submission: %w", err)
		}
		row, err := q.CreateFormSubmissionRow(ctx, dbgen.CreateFormSubmissionRowParams{
			EntityID:           entityID,
			NetworkID:          networkID,
			SiteID:             siteID,
			FormPostID:         postID,
			SubmitterAccountID: submitterID,
		})
		if err != nil {
			return fmt.Errorf("insert form submission: %w", err)
		}
		sub.ID = fmt.Sprintf("%d", row.EntityID)
		if row.CreatedAt.Valid {
			sub.CreatedAt = row.CreatedAt.Time.UTC().Format(time.RFC3339)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return sub, nil
}
