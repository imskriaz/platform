package admin

import (
	"context"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/settings"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Repository struct {
	pool     *pgxpool.Pool
	resolver *tenancy.Resolver
}

func NewRepository(pool *pgxpool.Pool, resolver *tenancy.Resolver) *Repository {
	return &Repository{pool: pool, resolver: resolver}
}

func (r *Repository) transaction(ctx context.Context, tenant tenancy.TenantContext) (pgx.Tx, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, true); err != nil {
		_ = tx.Rollback(ctx)
		return nil, err
	}
	return tx, nil
}

func (r *Repository) Dashboard(ctx context.Context, tenant tenancy.TenantContext) (Dashboard, error) {
	tx, err := r.transaction(ctx, tenant)
	if err != nil {
		return Dashboard{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var value Dashboard
	err = tx.QueryRow(ctx, `SELECT (SELECT COUNT(*) FROM networks),(SELECT COUNT(*) FROM sites),(SELECT COUNT(*) FROM user_data WHERE record_type='membership' AND status='active'),(SELECT COUNT(*) FROM post WHERE status='published')`).Scan(&value.NetworkCount, &value.SiteCount, &value.ActiveUserCount, &value.PublishedPostCount)
	if err != nil {
		return Dashboard{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Dashboard{}, err
	}
	return value, nil
}

func (r *Repository) Networks(ctx context.Context, tenant tenancy.TenantContext, input ListInput) (NetworkPage, error) {
	input = normalizeListInput(input)
	tx, err := r.transaction(ctx, tenant)
	if err != nil {
		return NetworkPage{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var total int64
	if err := tx.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM networks
		WHERE $1 = '' OR LOWER(name) LIKE LOWER($1) || '%' ESCAPE E'\\'`, input.Search).Scan(&total); err != nil {
		return NetworkPage{}, err
	}
	rows, err := tx.Query(ctx, `
		SELECT n.id::TEXT, n.name, n.status, n.default_locale, n.default_timezone,
		       COALESCE(primary_site.id::TEXT, ''), COALESCE(primary_site.name, ''),
		       COALESCE(primary_site.url, ''),
		       (SELECT COUNT(*) FROM sites s WHERE s.network_id = n.id),
		       (SELECT COUNT(*) FROM user_data d
		        WHERE d.network_id = n.id
		          AND d.record_type = 'membership'
		          AND d.status = 'active'),
		       n.created_at, n.updated_at
		FROM networks n
		LEFT JOIN sites primary_site
		  ON primary_site.network_id = n.id AND primary_site.is_primary
		WHERE $1 = '' OR LOWER(n.name) LIKE LOWER($1) || '%' ESCAPE E'\\'
		ORDER BY n.name, n.id
		LIMIT $2 OFFSET $3`, input.Search, input.Limit, input.Offset)
	if err != nil {
		return NetworkPage{}, err
	}
	defer rows.Close()
	items := []Network{}
	for rows.Next() {
		var item Network
		if err := rows.Scan(
			&item.ID,
			&item.Name,
			&item.Status,
			&item.DefaultLocale,
			&item.DefaultTimezone,
			&item.PrimarySiteID,
			&item.PrimarySiteName,
			&item.PrimaryURL,
			&item.SiteCount,
			&item.ActiveUserCount,
			&item.CreatedAt,
			&item.UpdatedAt,
		); err != nil {
			return NetworkPage{}, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return NetworkPage{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return NetworkPage{}, err
	}
	return NetworkPage{Items: items, Page: Page{Limit: input.Limit, Offset: input.Offset, Total: total}}, nil
}

func (r *Repository) Sites(ctx context.Context, tenant tenancy.TenantContext, input ListInput) (SitePage, error) {
	input = normalizeListInput(input)
	if input.NetworkID != "" {
		if err := validatePositiveID(input.NetworkID, "network_id"); err != nil {
			return SitePage{}, err
		}
	}
	tx, err := r.transaction(ctx, tenant)
	if err != nil {
		return SitePage{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var total int64
	if err := tx.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM sites s
		JOIN networks n ON n.id = s.network_id
		WHERE ($1 = '' OR s.network_id = $1::BIGINT)
		  AND (
		      $2 = ''
			      OR LOWER(s.name) LIKE LOWER($2) || '%' ESCAPE E'\\'
			      OR LOWER(site_url_host(s.url)) LIKE LOWER($2) || '%' ESCAPE E'\\'
			      OR LOWER(n.name) LIKE LOWER($2) || '%' ESCAPE E'\\'
		  )`, input.NetworkID, input.Search).Scan(&total); err != nil {
		return SitePage{}, err
	}
	rows, err := tx.Query(ctx, `
		SELECT s.id::TEXT, s.network_id::TEXT, n.name, s.name, s.url,
		       s.is_primary, s.status, s.default_locale,
		       s.created_at, s.updated_at
		FROM sites s
		JOIN networks n ON n.id = s.network_id
		WHERE ($1 = '' OR s.network_id = $1::BIGINT)
		  AND (
		      $2 = ''
			      OR LOWER(s.name) LIKE LOWER($2) || '%' ESCAPE E'\\'
			      OR LOWER(site_url_host(s.url)) LIKE LOWER($2) || '%' ESCAPE E'\\'
			      OR LOWER(n.name) LIKE LOWER($2) || '%' ESCAPE E'\\'
		  )
		ORDER BY n.name, s.name, s.id
		LIMIT $3 OFFSET $4`, input.NetworkID, input.Search, input.Limit, input.Offset)
	if err != nil {
		return SitePage{}, err
	}
	defer rows.Close()
	items := []Site{}
	for rows.Next() {
		var item Site
		if err := rows.Scan(
			&item.ID,
			&item.NetworkID,
			&item.NetworkName,
			&item.Name,
			&item.URL,
			&item.Primary,
			&item.Status,
			&item.DefaultLocale,
			&item.CreatedAt,
			&item.UpdatedAt,
		); err != nil {
			return SitePage{}, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return SitePage{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return SitePage{}, err
	}
	return SitePage{Items: items, Page: Page{Limit: input.Limit, Offset: input.Offset, Total: total}}, nil
}

func normalizeListInput(input ListInput) ListInput {
	page := pagination.Normalize(pagination.Input{Limit: input.Limit, Offset: input.Offset}, 200)
	input.Limit = page.Limit
	input.Offset = page.Offset
	input.Search = strings.TrimSpace(input.Search)
	input.NetworkID = strings.TrimSpace(input.NetworkID)
	searchRunes := []rune(input.Search)
	if len(searchRunes) > 100 {
		input.Search = string(searchRunes[:100])
	}
	input.Search = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(input.Search)
	return input
}

func (r *Repository) CreateNetwork(ctx context.Context, tenant tenancy.TenantContext, input CreateNetwork) (Resource, error) {
	input, err := normalizeCreateNetwork(input)
	if err != nil {
		return Resource{}, err
	}
	tx, err := r.transaction(ctx, tenant)
	if err != nil {
		return Resource{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var result Resource
	err = tx.QueryRow(ctx, `
		INSERT INTO networks (name, default_locale, default_timezone)
		VALUES ($1, $2, $3)
		RETURNING id::TEXT`, input.Name, input.DefaultLocale, input.DefaultTimezone).Scan(&result.ID)
	if err != nil {
		return Resource{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Resource{}, err
	}
	r.invalidateTenantCache(ctx)
	return result, nil
}

func (r *Repository) CreateSite(ctx context.Context, tenant tenancy.TenantContext, input CreateSite) (Resource, error) {
	input, err := normalizeCreateSite(input)
	if err != nil {
		return Resource{}, err
	}
	tx, err := r.transaction(ctx, tenant)
	if err != nil {
		return Resource{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if input.Primary {
		if _, err := tx.Exec(ctx, `UPDATE sites SET is_primary=FALSE WHERE network_id=$1::BIGINT`, input.NetworkID); err != nil {
			return Resource{}, err
		}
	}
	var result Resource
	err = tx.QueryRow(ctx, `
		INSERT INTO sites (
			network_id, name, url, is_primary, default_locale
		)
		VALUES ($1::BIGINT, $2, $3, $4, $5)
		RETURNING id::TEXT`,
		input.NetworkID,
		input.Name,
		input.URL,
		input.Primary,
		input.DefaultLocale,
	).Scan(&result.ID)
	if err != nil {
		return Resource{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Resource{}, err
	}
	r.invalidateTenantCache(ctx)
	return result, nil
}

func (r *Repository) UpdateSite(ctx context.Context, tenant tenancy.TenantContext, siteID string, input UpdateSite) error {
	if err := validatePositiveID(siteID, "site_id"); err != nil {
		return err
	}
	input, err := normalizeUpdateSite(input)
	if err != nil {
		return err
	}
	tx, err := r.transaction(ctx, tenant)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := settings.LockPlatformURL(ctx, tx); err != nil {
		return err
	}
	var primary bool
	var siteURL, platformURL string
	if err := tx.QueryRow(ctx, `
		SELECT s.is_primary, s.url,
		       COALESCE((
		           SELECT value_text
		           FROM setting
		           WHERE network_id IS NULL
		             AND site_id IS NULL
		             AND setting_key = 'platform_url'
		             AND value_kind = 'text'
		       ), '')
		FROM sites s
		WHERE s.id = $1::BIGINT
		FOR UPDATE OF s`, siteID).Scan(&primary, &siteURL, &platformURL); err != nil {
		return err
	}
	if primary && input.Status != "active" {
		return invalid("a primary Site must remain active; select another primary Site first")
	}
	if platformURLReferencesSite(platformURL, siteURL) &&
		(input.URL != siteURL || input.Status != "active") {
		return invalid("the Platform URL Site must remain active at its configured root address; update platform_url first")
	}
	command, err := tx.Exec(ctx, `
		UPDATE sites
		SET name = $2,
		    url = $3,
		    status = $4,
		    default_locale = $5
		WHERE id = $1::BIGINT`,
		siteID,
		input.Name,
		input.URL,
		input.Status,
		input.DefaultLocale,
	)
	if err != nil {
		return err
	}
	if command.RowsAffected() != 1 {
		return pgx.ErrNoRows
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	r.invalidateTenantCache(ctx)
	return nil
}

func (r *Repository) invalidateTenantCache(ctx context.Context) {
	if r.resolver == nil {
		return
	}
	invalidationContext, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	_ = r.resolver.Invalidate(invalidationContext)
}

func platformURLReferencesSite(platformURL, siteURL string) bool {
	return platformURL != "" && platformURL == siteURL
}

func (r *Repository) SetPrimarySite(ctx context.Context, tenant tenancy.TenantContext, networkID, siteID string) error {
	if err := validatePositiveID(networkID, "network_id"); err != nil {
		return err
	}
	if siteID != "" {
		if err := validatePositiveID(siteID, "site_id"); err != nil {
			return err
		}
	}
	tx, err := r.transaction(ctx, tenant)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `UPDATE sites SET is_primary=FALSE WHERE network_id=$1::BIGINT`, networkID); err != nil {
		return err
	}
	if siteID != "" {
		command, err := tx.Exec(ctx, `UPDATE sites SET is_primary=TRUE WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND status='active'`, siteID, networkID)
		if err != nil {
			return err
		}
		if command.RowsAffected() != 1 {
			return pgx.ErrNoRows
		}
	}
	return tx.Commit(ctx)
}
