package post

import (
	"context"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Repository struct{ pool *pgxpool.Pool }

func NewRepository(pool *pgxpool.Pool) *Repository { return &Repository{pool: pool} }

func (r *Repository) List(ctx context.Context, tenant tenancy.TenantContext, all bool, input pagination.Input) (Page, error) {
	input = pagination.Normalize(input, 100)
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return Page{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return Page{}, err
	}
	var total int64
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM post WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND ($3::BOOLEAN OR status = 'published')`, tenant.NetworkID, tenant.SiteID, all).Scan(&total); err != nil {
		return Page{}, err
	}
	query := `
		SELECT id::TEXT, network_id::TEXT, site_id::TEXT, post_type, title, slug,
		       COALESCE(excerpt, ''), body_markdown, status, published_at, created_at, updated_at
		FROM post WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT`
	if !all {
		query += ` AND status = 'published'`
	}
	query += ` ORDER BY COALESCE(published_at, created_at) DESC, id DESC LIMIT $3 OFFSET $4`
	rows, err := tx.Query(ctx, query, tenant.NetworkID, tenant.SiteID, input.Limit, input.Offset)
	if err != nil {
		return Page{}, err
	}
	defer rows.Close()
	items := []Post{}
	for rows.Next() {
		var item Post
		if err := rows.Scan(&item.ID, &item.NetworkID, &item.SiteID, &item.PostType, &item.Title, &item.Slug, &item.Excerpt, &item.BodyMarkdown, &item.Status, &item.PublishedAt, &item.CreatedAt, &item.UpdatedAt); err != nil {
			return Page{}, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return Page{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Page{}, err
	}
	return Page{Items: items, Page: pagination.Page{Limit: input.Limit, Offset: input.Offset, Total: total}}, nil
}

func (r *Repository) Create(ctx context.Context, tenant tenancy.TenantContext, userID string, input CreateInput) (Post, error) {
	input, err := normalizeCreateInput(input)
	if err != nil {
		return Post{}, err
	}
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return Post{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return Post{}, err
	}
	var item Post
	err = tx.QueryRow(ctx, `INSERT INTO post (network_id,site_id,author_user_id,post_type,title,slug,excerpt,body_markdown,status) VALUES ($1::BIGINT,$2::BIGINT,$3::BIGINT,$4,$5,$6,NULLIF($7,''),$8,'draft') RETURNING id::TEXT,network_id::TEXT,site_id::TEXT,post_type,title,slug,COALESCE(excerpt,''),body_markdown,status,published_at,created_at,updated_at`, tenant.NetworkID, tenant.SiteID, userID, input.PostType, input.Title, input.Slug, input.Excerpt, input.BodyMarkdown).Scan(&item.ID, &item.NetworkID, &item.SiteID, &item.PostType, &item.Title, &item.Slug, &item.Excerpt, &item.BodyMarkdown, &item.Status, &item.PublishedAt, &item.CreatedAt, &item.UpdatedAt)
	if err != nil {
		return Post{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Post{}, err
	}
	return item, nil
}
