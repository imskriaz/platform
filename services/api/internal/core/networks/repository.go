package networks

import (
	"context"

	"github.com/alumnicommons/platform/services/api/internal/core/auth"
	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Repository struct{ pool *pgxpool.Pool }

func NewRepository(pool *pgxpool.Pool) *Repository { return &Repository{pool: pool} }

func (r *Repository) List(
	ctx context.Context,
	tenant tenancy.TenantContext,
	user auth.User,
	input pagination.Input,
) (Page, error) {
	input = pagination.Normalize(input, 200)
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return Page{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	tenant.UserID = user.ID
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, user.PlatformAdmin); err != nil {
		return Page{}, err
	}
	filter := `
		network.status = 'active'
		AND (
			$2::BOOLEAN
			OR EXISTS (
				SELECT 1 FROM user_data
				WHERE user_data.network_id = network.id
				  AND user_data.user_id = $1::BIGINT
				  AND user_data.record_type = 'membership'
				  AND user_data.status = 'active'
			)
		)`
	var total int64
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM networks AS network WHERE `+filter, user.ID, user.PlatformAdmin).Scan(&total); err != nil {
		return Page{}, err
	}
	rows, err := tx.Query(ctx, `
		SELECT network.id::TEXT, network.name, network.slug,
		       COALESCE(primary_site.name, ''), COALESCE(primary_site.hostname, ''),
		       COALESCE(primary_site.path_prefix, '')
		FROM networks AS network
		LEFT JOIN sites AS primary_site
		  ON primary_site.network_id = network.id
		 AND primary_site.is_primary AND primary_site.status = 'active'
		WHERE `+filter+`
		ORDER BY network.name, network.id
		LIMIT $3 OFFSET $4`, user.ID, user.PlatformAdmin, input.Limit, input.Offset)
	if err != nil {
		return Page{}, err
	}
	defer rows.Close()
	items := []Network{}
	for rows.Next() {
		var item Network
		if err := rows.Scan(
			&item.ID,
			&item.Name,
			&item.Slug,
			&item.PrimarySiteName,
			&item.Hostname,
			&item.PathPrefix,
		); err != nil {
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
	return Page{
		Items: items,
		Page:  pagination.Page{Limit: input.Limit, Offset: input.Offset, Total: total},
	}, nil
}
