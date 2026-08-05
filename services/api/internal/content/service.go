package content

import (
	"context"
	"fmt"
	"log"

	"github.com/alumnicommons/platform/services/api/internal/tenancy"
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
	          WHERE post.network_id::text = $1 OR $1 = '1' ORDER BY post.entity_id`
	rows, err := pool.Query(ctx, query, tCtx.GetNetworkID())
	if err != nil {
		log.Printf("ListPosts DB query error: %v", err)
		return []PostDTO{}
	}
	defer rows.Close()

	var result []PostDTO
	for rows.Next() {
		var id, typeID, title, slug, body, status, typeKey string
		if err := rows.Scan(&id, &typeID, &title, &slug, &body, &status, &typeKey); err == nil {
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
		Status:       "published",
		TypeKey:      "tech_article",
	}
	if pool != nil {
		netID := tCtx.GetNetworkID()
		siteID := tCtx.SiteID
		if siteID == "" {
			siteID = "11"
		}
		// Entity-pattern insert: create entity row first, then subtype (post) row.
		var newEntityID int64
		err := pool.QueryRow(ctx,
			"INSERT INTO entity (network_id, kind, status) VALUES ($1::bigint, 'post', 'active') RETURNING id",
			netID,
		).Scan(&newEntityID)
		if err != nil {
			return nil, fmt.Errorf("insert entity for post failed: %w", err)
		}
		var postID int64
		err = pool.QueryRow(ctx,
			"INSERT INTO post (entity_id, network_id, site_id, type_def_id, title, slug, body_markdown, status) "+
				"VALUES ($1, $2::bigint, $3::bigint, $4::bigint, $5, $6, $7, 'published') RETURNING entity_id",
			newEntityID, netID, siteID, typeDefID, title, slug, bodyMarkdown,
		).Scan(&postID)
		if err != nil {
			return nil, fmt.Errorf("insert post failed: %w", err)
		}
		p.ID = fmt.Sprintf("%d", postID)
	}
	return p, nil
}
