package fields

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
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM field_groups WHERE network_id = $1::BIGINT AND (site_id IS NULL OR site_id = $2::BIGINT) AND status = 'active'`, tenant.NetworkID, tenant.SiteID).Scan(&total); err != nil {
		return Page{}, err
	}
	rows, err := tx.Query(ctx, `
		WITH selected_groups AS (
			SELECT * FROM field_groups
			WHERE network_id = $1::BIGINT
			  AND (site_id IS NULL OR site_id = $2::BIGINT)
			  AND status = 'active'
			ORDER BY sort_order, id
			LIMIT $3 OFFSET $4
		)
		SELECT g.id::TEXT, COALESCE(g.parent_group_id::TEXT, ''), g.context_key,
		       g.schema_key, g.group_key, g.label,
		       COALESCE(f.id::TEXT, ''), COALESCE(f.field_key, ''), COALESCE(f.label, ''),
		       COALESCE(f.field_type::TEXT, ''), COALESCE(f.is_required, FALSE),
		       COALESCE(f.is_searchable, FALSE), COALESCE(f.sort_order, 0)
		FROM selected_groups AS g
		LEFT JOIN fields AS f
		  ON f.field_group_id = g.id AND f.network_id = g.network_id AND f.status = 'active'
		ORDER BY g.sort_order, g.id, f.sort_order, f.id`, tenant.NetworkID, tenant.SiteID, input.Limit, input.Offset)
	if err != nil {
		return Page{}, err
	}
	defer rows.Close()
	groups := []Group{}
	indexes := map[string]int{}
	for rows.Next() {
		var group Group
		var field Field
		if err := rows.Scan(&group.ID, &group.ParentGroupID, &group.ContextKey, &group.SchemaKey,
			&group.GroupKey, &group.Label, &field.ID, &field.FieldKey, &field.Label, &field.FieldType,
			&field.IsRequired, &field.IsSearchable, &field.SortOrder); err != nil {
			return Page{}, err
		}
		index, ok := indexes[group.ID]
		if !ok {
			group.Fields = []Field{}
			groups = append(groups, group)
			index = len(groups) - 1
			indexes[group.ID] = index
		}
		if field.ID != "" {
			field.FieldGroupID = group.ID
			groups[index].Fields = append(groups[index].Fields, field)
		}
	}
	if err := rows.Err(); err != nil {
		return Page{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Page{}, err
	}
	return Page{Items: groups, Page: pagination.Page{Limit: input.Limit, Offset: input.Offset, Total: total}}, nil
}
