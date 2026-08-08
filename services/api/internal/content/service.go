// Package content serves tenant content: typed posts and their search
// projection events. Reads and writes run inside tenant transactions and
// return only database-sourced values.
package content

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/alumnicommons/platform/services/api/internal/outbox"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrInvalidInput  = errors.New("invalid input")
	ErrTypeNotFound  = errors.New("no active post type with this id in the resolved Network")
	ErrAuthorUnknown = errors.New("authenticated account is required to author content")
)

type PostDTO struct {
	ID           string `json:"id"`
	NetworkID    string `json:"network_id"`
	TypeDefID    string `json:"type_def_id"`
	Title        string `json:"title"`
	Slug         string `json:"slug"`
	BodyMarkdown string `json:"body_markdown"`
	Author       string `json:"author,omitempty"`
	Status       string `json:"status"`
	TypeKey      string `json:"type_key"`
	PublishedAt  string `json:"published_at,omitempty"`
	UpdatedAt    string `json:"updated_at,omitempty"`
}

type Service struct{}

func NewService() *Service {
	return &Service{}
}

func formatTime(t pgtype.Timestamptz) string {
	if !t.Valid {
		return ""
	}
	return t.Time.UTC().Format(time.RFC3339)
}

func parseID(name, raw string) (int64, error) {
	var id int64
	if _, err := fmt.Sscanf(raw, "%d", &id); err != nil || id < 1 {
		return 0, fmt.Errorf("%w: %s must be a positive integer", ErrInvalidInput, name)
	}
	return id, nil
}

// ListPosts returns the resolved Site's content. Callers pass includeAll only
// when the request carries the cms.manage capability; everyone else receives
// published content only.
func (s *Service) ListPosts(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext, includeAll bool) ([]PostDTO, error) {
	networkID, err := parseID("network_id", tCtx.GetNetworkID())
	if err != nil {
		return nil, err
	}
	siteID, err := parseID("site_id", tCtx.SiteID)
	if err != nil {
		return nil, err
	}
	var result []PostDTO
	err = tenancy.ExecInTenantTx(ctx, pool, tCtx, func(tx pgx.Tx) error {
		rows, err := dbgen.New(tx).ListTenantPosts(ctx, dbgen.ListTenantPostsParams{
			NetworkID:        networkID,
			SiteID:           siteID,
			IncludeAllStates: includeAll,
		})
		if err != nil {
			return err
		}
		result = make([]PostDTO, 0, len(rows))
		for _, row := range rows {
			result = append(result, PostDTO{
				ID:           row.ID,
				NetworkID:    tCtx.GetNetworkID(),
				TypeDefID:    row.TypeDefID,
				Title:        row.Title,
				Slug:         row.Slug,
				BodyMarkdown: row.BodyMarkdown,
				Author:       row.AuthorName,
				Status:       row.Status,
				TypeKey:      row.TypeKey,
				PublishedAt:  formatTime(row.PublishedAt),
				UpdatedAt:    formatTime(row.UpdatedAt),
			})
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return result, nil
}

// CreatePost writes the entity and post rows and emits the search-projection
// event in one transaction; the outbox worker indexes published state from
// there. The authoring account is recorded as the entity owner.
func (s *Service) CreatePost(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext, typeDefID, title, slug, bodyMarkdown string) (*PostDTO, error) {
	title = strings.TrimSpace(title)
	slug = strings.ToLower(strings.TrimSpace(slug))
	typeID, err := parseID("type_def_id", typeDefID)
	if err != nil {
		return nil, err
	}
	if len(title) < 3 {
		return nil, fmt.Errorf("%w: title must be at least 3 characters", ErrInvalidInput)
	}
	if len(slug) < 2 {
		return nil, fmt.Errorf("%w: slug must be at least 2 characters", ErrInvalidInput)
	}
	networkID, err := parseID("network_id", tCtx.GetNetworkID())
	if err != nil {
		return nil, err
	}
	siteID, err := parseID("site_id", tCtx.SiteID)
	if err != nil {
		return nil, err
	}
	if tCtx.AccountID == "" {
		return nil, ErrAuthorUnknown
	}
	accountID, err := parseID("account_id", tCtx.AccountID)
	if err != nil {
		return nil, err
	}

	p := &PostDTO{
		NetworkID:    tCtx.GetNetworkID(),
		TypeDefID:    typeDefID,
		Title:        title,
		Slug:         slug,
		BodyMarkdown: bodyMarkdown,
		Status:       "draft",
	}
	err = tenancy.ExecInTenantTx(ctx, pool, tCtx, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		typeKey, err := q.GetActivePostTypeKey(ctx, dbgen.GetActivePostTypeKeyParams{
			TypeDefID: typeID,
			NetworkID: networkID,
		})
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrTypeNotFound
			}
			return fmt.Errorf("resolve post type: %w", err)
		}
		p.TypeKey = typeKey

		authorName, err := q.GetAccountDisplayName(ctx, accountID)
		if err != nil {
			return fmt.Errorf("resolve author account: %w", err)
		}
		p.Author = authorName

		entityID, err := q.CreateEntity(ctx, dbgen.CreateEntityParams{
			NetworkID:     &networkID,
			Kind:          "post",
			Status:        "active",
			OwnerEntityID: &accountID,
		})
		if err != nil {
			return fmt.Errorf("insert entity for post: %w", err)
		}
		if _, err := q.CreatePostRow(ctx, dbgen.CreatePostRowParams{
			EntityID:     entityID,
			NetworkID:    networkID,
			SiteID:       &siteID,
			TypeDefID:    typeID,
			Title:        title,
			Slug:         slug,
			BodyMarkdown: &bodyMarkdown,
		}); err != nil {
			return fmt.Errorf("insert post: %w", err)
		}
		if err := outbox.Emit(ctx, tx, networkID, outbox.EventPostUpserted, "post", entityID, map[string]int64{
			"post_entity_id": entityID,
		}); err != nil {
			return err
		}
		p.ID = fmt.Sprintf("%d", entityID)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return p, nil
}
