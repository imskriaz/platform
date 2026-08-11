package packages

import (
	"context"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Repository struct{ pool *pgxpool.Pool }

func NewRepository(pool *pgxpool.Pool) *Repository { return &Repository{pool: pool} }
func (r *Repository) List(ctx context.Context, tenant tenancy.TenantContext, input pagination.Input) (Page, error) {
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
	if err := tx.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM packages
		WHERE status = 'enabled'
		  AND (
		      network_id IS NULL
		      OR (network_id = $1::BIGINT AND (site_id IS NULL OR site_id = $2::BIGINT))
		  )`, tenant.NetworkID, tenant.SiteID).Scan(&total); err != nil {
		return Page{}, err
	}
	rows, err := tx.Query(ctx, `
		SELECT id::TEXT,
		       CASE
		           WHEN network_id IS NULL THEN 'platform'
		           WHEN site_id IS NULL THEN 'network'
		           ELSE 'site'
		       END AS scope_type,
		       package_key, package_type, status
		FROM packages
		WHERE status = 'enabled'
		  AND (
		      network_id IS NULL
		      OR (network_id = $1::BIGINT AND (site_id IS NULL OR site_id = $2::BIGINT))
		  )
		ORDER BY package_type, package_key, id
		LIMIT $3 OFFSET $4`, tenant.NetworkID, tenant.SiteID, input.Limit, input.Offset)
	if err != nil {
		return Page{}, err
	}
	defer rows.Close()
	items := []Package{}
	for rows.Next() {
		var item Package
		if err := rows.Scan(&item.ID, &item.ScopeType, &item.PackageKey, &item.PackageType, &item.Status); err != nil {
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
