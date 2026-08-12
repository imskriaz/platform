package roles

import (
	"context"
	"fmt"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const maxRoleOverrideRows = 10000

type Repository struct{ pool *pgxpool.Pool }

func NewRepository(pool *pgxpool.Pool) *Repository { return &Repository{pool: pool} }

func (r *Repository) Read(ctx context.Context, actor Actor, scope Scope, keys []RoleKey) ([]OverrideRow, error) {
	tx, err := r.transaction(ctx, actor, scope)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	queries := dbgen.New(tx)
	if err := validateTarget(ctx, queries, scope); err != nil {
		return nil, err
	}
	rows, err := readOverrideRows(ctx, queries, scope, keys)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return rows, nil
}

func (r *Repository) Replace(
	ctx context.Context,
	actor Actor,
	scope Scope,
	role RoleKey,
	desired []OverrideRow,
	check func([]OverrideRow) (bool, error),
) ([]OverrideRow, error) {
	tx, err := r.transaction(ctx, actor, scope)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	queries := dbgen.New(tx)
	if err := validateTarget(ctx, queries, scope); err != nil {
		return nil, err
	}
	if err := queries.LockRoleOverrides(ctx, dbgen.LockRoleOverridesParams{
		ScopeType: string(scope.ScopeType), NetworkID: scope.NetworkID,
		SiteID: scope.SiteID, RoleKey: string(role),
	}); err != nil {
		return nil, err
	}
	current, err := readOverrideRows(ctx, queries, scope, []RoleKey{role})
	if err != nil {
		return nil, err
	}
	mutate, err := check(current)
	if err != nil {
		return nil, err
	}
	if mutate {
		roleID, err := queries.UpsertRoleScope(ctx, dbgen.UpsertRoleScopeParams{
			ScopeType: string(scope.ScopeType), NetworkID: scope.NetworkID,
			SiteID: scope.SiteID, RoleKey: string(role),
		})
		if err != nil {
			return nil, err
		}
		if _, err := queries.DeleteRoleCapabilities(ctx, roleID); err != nil {
			return nil, err
		}
		if len(desired) > 0 {
			keys := make([]string, 0, len(desired))
			actions := make([]string, 0, len(desired))
			effects := make([]bool, 0, len(desired))
			for _, row := range desired {
				keys = append(keys, row.CapabilityKey)
				actions = append(actions, string(row.Action))
				effects = append(effects, row.Effect)
			}
			if _, err := queries.InsertRoleCapabilities(ctx, dbgen.InsertRoleCapabilitiesParams{
				RoleID: roleID, CapabilityKeys: keys, CapabilityActions: actions, Effects: effects,
			}); err != nil {
				return nil, err
			}
		}
		if _, err := queries.DeleteEmptyRoleScope(ctx, dbgen.DeleteEmptyRoleScopeParams{
			ScopeType: string(scope.ScopeType), NetworkID: scope.NetworkID,
			SiteID: scope.SiteID, RoleKey: string(role),
		}); err != nil {
			return nil, err
		}
		current, err = readOverrideRows(ctx, queries, scope, []RoleKey{role})
		if err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return current, nil
}

func (r *Repository) transaction(ctx context.Context, actor Actor, scope Scope) (pgx.Tx, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	tenant := tenancy.TenantContext{
		NetworkID: scope.NetworkID, SiteID: scope.SiteID,
		UserID: actor.UserID, Scope: string(scope.ScopeType),
	}
	if !actor.PlatformAdmin && actor.NetworkID != "" {
		tenant.NetworkID = actor.NetworkID
	}
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, actor.PlatformAdmin); err != nil {
		_ = tx.Rollback(ctx)
		return nil, err
	}
	if _, err := tx.Exec(ctx, `SELECT set_config('app.is_network_admin', $1, true)`, fmt.Sprintf("%t", actor.NetworkAdmin)); err != nil {
		_ = tx.Rollback(ctx)
		return nil, fmt.Errorf("set role authorization context: %w", err)
	}
	return tx, nil
}

func validateTarget(ctx context.Context, queries *dbgen.Queries, scope Scope) error {
	if scope.ScopeType == ScopeNetwork {
		exists, err := queries.NetworkExists(ctx, scope.NetworkID)
		if err != nil {
			return err
		}
		if !exists {
			return ErrInvalidScope
		}
	}
	if scope.ScopeType == ScopeSite {
		exists, err := queries.SiteBelongsToNetwork(ctx, dbgen.SiteBelongsToNetworkParams{
			NetworkID: scope.NetworkID, SiteID: scope.SiteID,
		})
		if err != nil {
			return err
		}
		if !exists {
			return ErrInvalidScope
		}
	}
	return nil
}

func readOverrideRows(ctx context.Context, queries *dbgen.Queries, scope Scope, keys []RoleKey) ([]OverrideRow, error) {
	roleKeys := make([]string, 0, len(keys))
	for _, key := range keys {
		roleKeys = append(roleKeys, string(key))
	}
	databaseRows, err := queries.ListRoleOverrideRows(ctx, dbgen.ListRoleOverrideRowsParams{
		RoleKeys: roleKeys, NetworkID: scope.NetworkID, SiteID: scope.SiteID,
	})
	if err != nil {
		return nil, err
	}
	if len(databaseRows) > maxRoleOverrideRows {
		return nil, fmt.Errorf("role override row limit exceeded")
	}
	rows := make([]OverrideRow, 0, len(databaseRows))
	for _, row := range databaseRows {
		rows = append(rows, OverrideRow{
			RoleID:  row.RoleID,
			Scope:   Scope{ScopeType: ScopeType(row.ScopeType), NetworkID: row.NetworkID, SiteID: row.SiteID},
			RoleKey: RoleKey(row.RoleKey), CapabilityKey: row.CapabilityKey,
			Action: Action(row.CapabilityAction), Effect: row.Effect,
			RoleUpdatedAt:  timestamp(row.RoleUpdatedAt.Time, row.RoleUpdatedAt.Valid),
			GrantUpdatedAt: timestamp(row.CapabilityUpdatedAt.Time, row.CapabilityUpdatedAt.Valid),
			HasCapability:  row.HasCapability,
		})
	}
	return rows, nil
}

func timestamp(value time.Time, valid bool) time.Time {
	if !valid {
		return time.Time{}
	}
	return value
}
