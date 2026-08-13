package post

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Repository struct{ pool *pgxpool.Pool }

func NewRepository(pool *pgxpool.Pool) *Repository { return &Repository{pool: pool} }

const postColumns = `id::TEXT, network_id::TEXT, site_id::TEXT, COALESCE(author_user_id::TEXT, ''), post_type, title, slug,
	COALESCE(excerpt, ''), body_markdown, status, published_at, created_at, updated_at`

func scanPost(row pgx.Row) (Post, error) {
	var item Post
	err := row.Scan(&item.ID, &item.NetworkID, &item.SiteID, &item.AuthorUserID, &item.PostType, &item.Title, &item.Slug,
		&item.Excerpt, &item.BodyMarkdown, &item.Status, &item.PublishedAt, &item.CreatedAt, &item.UpdatedAt)
	if err == nil {
		item.Revision = revision(item)
	}
	return item, err
}

func revision(item Post) string {
	publishedAt := ""
	if item.PublishedAt != nil {
		publishedAt = item.PublishedAt.UTC().Format(time.RFC3339Nano)
	}
	digest := sha256.Sum256([]byte(strings.Join([]string{
		item.ID, item.AuthorUserID, item.PostType, item.Title, item.Slug, item.Excerpt,
		item.BodyMarkdown, item.Status, publishedAt, item.UpdatedAt.UTC().Format(time.RFC3339Nano),
	}, "\x00")))
	return base64.RawURLEncoding.EncodeToString(digest[:])
}

func (r *Repository) ListPublished(ctx context.Context, tenant tenancy.TenantContext, input pagination.Input) (PublishedPage, error) {
	input = pagination.Normalize(input, 50)
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return PublishedPage{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return PublishedPage{}, err
	}
	var total int64
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM post WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND status = 'published'`, tenant.NetworkID, tenant.SiteID).Scan(&total); err != nil {
		return PublishedPage{}, err
	}
	rows, err := tx.Query(ctx, `SELECT `+postColumns+` FROM post WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND status = 'published' ORDER BY COALESCE(published_at, created_at) DESC, id DESC LIMIT $3 OFFSET $4`, tenant.NetworkID, tenant.SiteID, input.Limit, input.Offset)
	if err != nil {
		return PublishedPage{}, err
	}
	defer rows.Close()
	items, err := scanPosts(rows)
	if err != nil {
		return PublishedPage{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return PublishedPage{}, err
	}
	published := make([]PublishedPost, 0, len(items))
	for _, item := range items {
		published = append(published, PublishedPost{
			ID: item.ID, PostType: item.PostType, Title: item.Title, Slug: item.Slug, Excerpt: item.Excerpt,
			BodyMarkdown: item.BodyMarkdown, Status: item.Status, PublishedAt: item.PublishedAt,
			CreatedAt: item.CreatedAt, UpdatedAt: item.UpdatedAt,
		})
	}
	return PublishedPage{Items: published, Page: pagination.Page{Limit: input.Limit, Offset: input.Offset, Total: total}}, nil
}

func (r *Repository) ListAdmin(ctx context.Context, tenant tenancy.TenantContext, input ListInput, access AccessFilter) (Page, error) {
	input, err := normalizeListInput(input)
	if err != nil {
		return Page{}, err
	}
	page := pagination.Normalize(pagination.Input{Limit: input.Limit, Offset: input.Offset}, 50)
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return Page{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return Page{}, err
	}
	search := "%" + escapeLike(input.Search) + "%"
	where := `network_id = $1::BIGINT AND site_id = $2::BIGINT AND post_type = $3
		AND ($4 = '' OR status = $4) AND ($5 = '' OR title ILIKE $6 ESCAPE E'\\' OR slug ILIKE $6 ESCAPE E'\\')
		AND (($7::BOOLEAN AND author_user_id = $8::BIGINT) OR ($9::BOOLEAN AND author_user_id IS DISTINCT FROM $8::BIGINT))
		AND (status = 'published' OR $10::BOOLEAN)`
	arguments := []any{tenant.NetworkID, tenant.SiteID, input.PostType, input.Status, input.Search, search, access.ReadOwn, access.UserID, access.ReadOthers, access.ReadUnpublished}
	var total int64
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM post WHERE `+where, arguments...).Scan(&total); err != nil {
		return Page{}, err
	}
	arguments = append(arguments, page.Limit, page.Offset)
	rows, err := tx.Query(ctx, `SELECT `+postColumns+` FROM post WHERE `+where+` ORDER BY updated_at DESC, id DESC LIMIT $11 OFFSET $12`, arguments...)
	if err != nil {
		return Page{}, err
	}
	defer rows.Close()
	items, err := scanPosts(rows)
	if err != nil {
		return Page{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Page{}, err
	}
	return Page{Items: items, Page: pagination.Page{Limit: page.Limit, Offset: page.Offset, Total: total}}, nil
}

func (r *Repository) Get(ctx context.Context, tenant tenancy.TenantContext, id string) (Post, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return Post{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return Post{}, err
	}
	item, err := scanPost(tx.QueryRow(ctx, `SELECT `+postColumns+` FROM post WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT`, tenant.NetworkID, tenant.SiteID, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return Post{}, ErrNotFound
	}
	if err != nil {
		return Post{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Post{}, err
	}
	return item, nil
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
	item, err := scanPost(tx.QueryRow(ctx, `INSERT INTO post (network_id,site_id,author_user_id,post_type,title,slug,excerpt,body_markdown,status) VALUES ($1::BIGINT,$2::BIGINT,$3::BIGINT,$4,$5,$6,NULLIF($7,''),$8,'draft') RETURNING `+postColumns, tenant.NetworkID, tenant.SiteID, userID, input.PostType, input.Title, input.Slug, input.Excerpt, input.BodyMarkdown))
	if err != nil {
		return Post{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Post{}, err
	}
	return item, nil
}

func (r *Repository) Update(ctx context.Context, tenant tenancy.TenantContext, id string, input UpdateInput) (Post, error) {
	input, err := normalizeUpdateInput(input)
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
	current, err := scanPost(tx.QueryRow(ctx, `SELECT `+postColumns+` FROM post WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT FOR UPDATE`, tenant.NetworkID, tenant.SiteID, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return Post{}, ErrNotFound
	}
	if err != nil {
		return Post{}, err
	}
	if current.Revision != input.Revision {
		if sameUpdate(current, input) {
			if err := tx.Commit(ctx); err != nil {
				return Post{}, err
			}
			return current, nil
		}
		return Post{}, ErrConflict
	}
	item, err := scanPost(tx.QueryRow(ctx, `UPDATE post SET title = $4, slug = $5, excerpt = NULLIF($6, ''), body_markdown = $7, status = $8,
		published_at = CASE WHEN $8 = 'published' THEN COALESCE(published_at, NOW()) ELSE NULL END
		WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT RETURNING `+postColumns,
		tenant.NetworkID, tenant.SiteID, id, input.Title, input.Slug, input.Excerpt, input.BodyMarkdown, input.Status))
	if err != nil {
		return Post{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Post{}, err
	}
	return item, nil
}

func sameUpdate(current Post, input UpdateInput) bool {
	return current.Title == input.Title && current.Slug == input.Slug && current.Excerpt == input.Excerpt &&
		current.BodyMarkdown == input.BodyMarkdown && current.Status == input.Status
}

func (r *Repository) DeleteArchived(ctx context.Context, tenant tenancy.TenantContext, id, expectedRevision string) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return err
	}
	current, err := scanPost(tx.QueryRow(ctx, `SELECT `+postColumns+` FROM post WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT FOR UPDATE`, tenant.NetworkID, tenant.SiteID, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if current.Revision != expectedRevision {
		return ErrConflict
	}
	if current.Status != StatusArchived {
		return ErrInvalidInput
	}
	if _, err := tx.Exec(ctx, `DELETE FROM post WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT`, tenant.NetworkID, tenant.SiteID, id); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func scanPosts(rows pgx.Rows) ([]Post, error) {
	items := []Post{}
	for rows.Next() {
		item, err := scanPost(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func escapeLike(value string) string {
	value = strings.ReplaceAll(value, `\`, `\\`)
	value = strings.ReplaceAll(value, `%`, `\%`)
	return strings.ReplaceAll(value, `_`, `\_`)
}
