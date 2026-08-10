package users

import (
	"context"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Repository struct{ pool *pgxpool.Pool }

func NewRepository(pool *pgxpool.Pool) *Repository { return &Repository{pool: pool} }

func (r *Repository) List(ctx context.Context, tenant tenancy.TenantContext, input pagination.Input) (Page, error) {
	input = pagination.Normalize(input, 200)
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return Page{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		return Page{}, err
	}
	var total int64
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM user_data WHERE network_id = $1::BIGINT AND record_type = 'membership' AND status = 'active'`, tenant.NetworkID).Scan(&total); err != nil {
		return Page{}, err
	}
	rows, err := tx.Query(ctx, `
		SELECT user_row.id::TEXT, data.network_id::TEXT, user_row.email,
		       user_row.display_name, data.member_slug, COALESCE(data.headline, ''),
		       data.role, data.status
		FROM user_data AS data
		JOIN users AS user_row ON user_row.id = data.user_id
		WHERE data.network_id = $1::BIGINT
		  AND data.record_type = 'membership' AND data.status = 'active'
		ORDER BY user_row.display_name, user_row.id
		LIMIT $2 OFFSET $3`, tenant.NetworkID, input.Limit, input.Offset)
	if err != nil {
		return Page{}, err
	}
	defer rows.Close()
	items := []User{}
	for rows.Next() {
		var item User
		if err := rows.Scan(&item.ID, &item.NetworkID, &item.Email, &item.DisplayName,
			&item.MemberSlug, &item.Headline, &item.Role, &item.Status); err != nil {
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
