package networks

import (
	"context"
	"fmt"
	"strconv"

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
		SELECT network.id::TEXT, network.name,
		       COALESCE(primary_site.name, ''), COALESCE(primary_site.url, ''),
		       ($2::BOOLEAN OR EXISTS (
		           SELECT 1
		           FROM user_data AS administrator_membership
		           WHERE administrator_membership.network_id = network.id
		             AND administrator_membership.user_id = $1::BIGINT
		             AND administrator_membership.record_type = 'membership'
		             AND administrator_membership.role = 'administrator'
		             AND administrator_membership.status = 'active'
		       ))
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
	networkIDs := make([]int64, 0, input.Limit)
	for rows.Next() {
		var item Network
		if err := rows.Scan(
			&item.ID,
			&item.Name,
			&item.PrimarySiteName,
			&item.URL,
			&item.CanAdminister,
		); err != nil {
			return Page{}, err
		}
		networkID, err := strconv.ParseInt(item.ID, 10, 64)
		if err != nil {
			return Page{}, fmt.Errorf("parse Network id: %w", err)
		}
		item.Sites = []Site{}
		items = append(items, item)
		networkIDs = append(networkIDs, networkID)
	}
	if err := rows.Err(); err != nil {
		return Page{}, err
	}
	if len(networkIDs) > 0 {
		siteRows, err := tx.Query(ctx, `
			SELECT site.network_id, site.id::TEXT, site.name, site.url,
			       CASE WHEN site.icon_asset_id IS NULL THEN ''
			            ELSE '/api/v1/assets/' || site.icon_asset_id::TEXT || '/content'
			       END
			FROM sites AS site
			WHERE site.network_id = ANY($1::BIGINT[])
			  AND site.status = 'active'
			ORDER BY site.network_id, site.name, site.id
			LIMIT 5001`, networkIDs)
		if err != nil {
			return Page{}, err
		}
		defer siteRows.Close()
		itemIndex := make(map[int64]int, len(networkIDs))
		for index, networkID := range networkIDs {
			itemIndex[networkID] = index
		}
		const maxSitesPerPage = 5000
		siteCount := 0
		for siteRows.Next() {
			var networkID int64
			var site Site
			if err := siteRows.Scan(&networkID, &site.ID, &site.Name, &site.URL, &site.IconURL); err != nil {
				return Page{}, err
			}
			siteCount++
			if siteCount > maxSitesPerPage {
				return Page{}, fmt.Errorf("accessible Site list exceeds %d entries", maxSitesPerPage)
			}
			index, exists := itemIndex[networkID]
			if !exists {
				return Page{}, fmt.Errorf("Site references an unrequested Network")
			}
			items[index].Sites = append(items[index].Sites, site)
		}
		if err := siteRows.Err(); err != nil {
			return Page{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return Page{}, err
	}
	return Page{
		Items: items,
		Page:  pagination.Page{Limit: input.Limit, Offset: input.Offset, Total: total},
	}, nil
}
