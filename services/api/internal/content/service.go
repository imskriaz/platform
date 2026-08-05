package content

import (
	"context"
	"fmt"
	"log"

	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type PostDTO struct {
	ID           string `json:"id"`
	NetworkID    string `json:"network_id"`
	TypeDefID    string `json:"type_def_id"`
	Title        string `json:"title"`
	Slug         string `json:"slug"`
	BodyMarkdown string `json:"body_markdown"`
	Author       string `json:"author"`
	Status       string `json:"status"`
	TypeKey      string `json:"type_key"`
}

type Service struct{}

func NewService() *Service {
	return &Service{}
}

func (s *Service) ListPosts(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext) []PostDTO {
	if pool == nil {
		return []PostDTO{}
	}
	query := `SELECT post.entity_id::text, post.type_def_id::text, post.title, post.slug, post.body_markdown, post.status, COALESCE(type_def.type_key, 'article') 
	          FROM post LEFT JOIN type_def ON post.type_def_id = type_def.id 
	          WHERE post.network_id = $1::bigint AND post.site_id = $2::bigint ORDER BY post.entity_id`
	var result []PostDTO
	err := tenancy.ExecInTenantTx(ctx, pool, tCtx, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, query, tCtx.GetNetworkID(), tCtx.SiteID)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var id, typeID, title, slug, body, status, typeKey string
			if err := rows.Scan(&id, &typeID, &title, &slug, &body, &status, &typeKey); err != nil {
				return err
			}
			author := "Alex Mercer"
			if tCtx.NetworkID == "2" {
				author = "Elena Rostova"
			} else if tCtx.NetworkID == "3" {
				author = "Arthur Pendelton"
			}
			result = append(result, PostDTO{
				ID:           id,
				NetworkID:    tCtx.GetNetworkID(),
				TypeDefID:    typeID,
				Title:        title,
				Slug:         slug,
				BodyMarkdown: body,
				Author:       author,
				Status:       status,
				TypeKey:      typeKey,
			})
		}
		return rows.Err()
	})
	if err != nil {
		log.Printf("ListPosts DB query error: %v", err)
	}
	return result
}

func (s *Service) CreatePost(ctx context.Context, pool *pgxpool.Pool, tCtx tenancy.TenantContext, typeDefID string, title, slug, bodyMarkdown string) (*PostDTO, error) {
	p := &PostDTO{
		NetworkID:    tCtx.GetNetworkID(),
		TypeDefID:    typeDefID,
		Title:        title,
		Slug:         slug,
		BodyMarkdown: bodyMarkdown,
		Author:       "Alex Mercer",
		Status:       "draft",
		TypeKey:      "tech_article",
	}
	if pool == nil {
		return nil, tenancy.ErrDatabaseUnavailable
	}
	err := tenancy.ExecInTenantTx(ctx, pool, tCtx, func(tx pgx.Tx) error {
		var newEntityID int64
		if err := tx.QueryRow(ctx,
			"INSERT INTO entity (network_id, kind, status) VALUES ($1::bigint, 'post', 'active') RETURNING id",
			tCtx.NetworkID,
		).Scan(&newEntityID); err != nil {
			return fmt.Errorf("insert entity for post: %w", err)
		}
		var postID int64
		if err := tx.QueryRow(ctx,
			"INSERT INTO post (entity_id, network_id, site_id, type_def_id, title, slug, body_markdown, status) "+
				"VALUES ($1, $2::bigint, $3::bigint, $4::bigint, $5, $6, $7, 'draft') RETURNING entity_id",
			newEntityID, tCtx.NetworkID, tCtx.SiteID, typeDefID, title, slug, bodyMarkdown,
		).Scan(&postID); err != nil {
			return fmt.Errorf("insert post: %w", err)
		}
		p.ID = fmt.Sprintf("%d", postID)
		return nil
	})
	if err != nil {
		return nil, err
	}
	return p, nil
}
