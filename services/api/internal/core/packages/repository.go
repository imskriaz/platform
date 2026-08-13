package packages

import (
	"context"
	"fmt"
	"strconv"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/alumnicommons/platform/services/api/internal/dbgen"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type LifecycleRow struct {
	ID          string
	NetworkID   string
	SiteID      string
	PackageKey  string
	PackageType PackageType
	Status      LifecycleState
	UpdatedAt   time.Time
}

type Store interface {
	Read(context.Context, Actor, Scope) ([]LifecycleRow, error)
	ReadKeys(context.Context, Actor, Scope, []string) ([]LifecycleRow, error)
	Change(context.Context, Actor, Scope, []string, []string, string, PackageType, LifecycleState, func([]LifecycleRow, []LifecycleRow) error) ([]LifecycleRow, error)
}

const (
	maxAdminLifecycleRows = 10000
	maxKeyLifecycleRows   = 3000
)

type Repository struct{ pool *pgxpool.Pool }

func NewRepository(pool *pgxpool.Pool) *Repository { return &Repository{pool: pool} }

func (r *Repository) Read(ctx context.Context, actor Actor, scope Scope) ([]LifecycleRow, error) {
	tx, err := r.transaction(ctx, actor, scope)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	queries := dbgen.New(tx)
	if err := validateTarget(ctx, queries, scope); err != nil {
		return nil, err
	}
	rows, err := readRows(ctx, queries, scope)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return rows, nil
}

func (r *Repository) ReadKeys(ctx context.Context, actor Actor, scope Scope, keys []string) ([]LifecycleRow, error) {
	tx, err := r.transaction(ctx, actor, scope)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	queries := dbgen.New(tx)
	if err := validateTarget(ctx, queries, scope); err != nil {
		return nil, err
	}
	rows, err := readRowsByKeys(ctx, queries, scope, keys)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return rows, nil
}

func (r *Repository) Change(
	ctx context.Context,
	actor Actor,
	scope Scope,
	keys []string,
	dependentKeys []string,
	key string,
	packageType PackageType,
	desired LifecycleState,
	check func([]LifecycleRow, []LifecycleRow) error,
) ([]LifecycleRow, error) {
	tx, err := r.transaction(ctx, actor, scope)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	queries := dbgen.New(tx)
	if err := validateTarget(ctx, queries, scope); err != nil {
		return nil, err
	}
	if err := queries.LockPackageLifecycle(ctx); err != nil {
		return nil, err
	}
	rows, err := readRowsByKeys(ctx, queries, scope, keys)
	if err != nil {
		return nil, err
	}
	descendants := []LifecycleRow{}
	if len(dependentKeys) > 0 && scope.ScopeType != ScopeSite {
		descendantKeys := append(append([]string{}, dependentKeys...), key)
		databaseRows, queryErr := queries.ListPackageLifecycleDescendantsByKeys(ctx, dbgen.ListPackageLifecycleDescendantsByKeysParams{
			PackageKeys: descendantKeys, ScopeType: string(scope.ScopeType), NetworkID: scope.NetworkID,
		})
		if queryErr != nil {
			return nil, queryErr
		}
		if len(databaseRows) > maxAdminLifecycleRows {
			return nil, fmt.Errorf("package lifecycle descendant row limit exceeded")
		}
		descendants = make([]LifecycleRow, 0, len(databaseRows))
		for _, row := range databaseRows {
			descendants = append(descendants, lifecycleRow(row.ID, row.NetworkID, row.SiteID, row.PackageKey, row.PackageType, row.Status, row.UpdatedAt.Time))
		}
	}
	if err := check(rows, descendants); err != nil {
		return nil, err
	}
	current := exactRow(rows, scope, key)
	mutationNeeded := desired == StateInherit && current != nil ||
		desired != StateInherit && (current == nil || current.PackageType != packageType || current.Status != desired)
	if mutationNeeded && desired == StateInherit {
		if _, err := queries.DeletePackageLifecycle(ctx, dbgen.DeletePackageLifecycleParams{
			NetworkID: scope.NetworkID, SiteID: scope.SiteID, PackageKey: key,
		}); err != nil {
			return nil, err
		}
	} else if mutationNeeded {
		if _, err := queries.UpsertPackageLifecycle(ctx, dbgen.UpsertPackageLifecycleParams{
			NetworkID: scope.NetworkID, SiteID: scope.SiteID, PackageKey: key,
			PackageType: string(packageType), Status: string(desired),
		}); err != nil {
			return nil, err
		}
	}
	if mutationNeeded {
		rows, err = readRowsByKeys(ctx, queries, scope, keys)
		if err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return rows, nil
}

func (r *Repository) transaction(ctx context.Context, actor Actor, scope Scope) (pgx.Tx, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	tenant := tenancy.TenantContext{
		NetworkID: scope.NetworkID,
		SiteID:    scope.SiteID,
		UserID:    actor.UserID,
		Scope:     string(scope.ScopeType),
	}
	if !actor.PlatformAdmin {
		tenant.NetworkID = actor.NetworkID
	}
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, actor.PlatformAdmin); err != nil {
		_ = tx.Rollback(ctx)
		return nil, err
	}
	if _, err := tx.Exec(ctx, `SELECT set_config('app.is_network_admin', $1, true)`, strconv.FormatBool(actor.NetworkAdmin)); err != nil {
		_ = tx.Rollback(ctx)
		return nil, err
	}
	if _, err := tx.Exec(ctx, `SELECT set_config('app.is_site_admin', $1, true)`, strconv.FormatBool(actor.SiteAdmin)); err != nil {
		_ = tx.Rollback(ctx)
		return nil, err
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
			return fmt.Errorf("%w: selected Network does not exist", ErrInvalidScope)
		}
		return nil
	}
	if scope.ScopeType != ScopeSite {
		return nil
	}
	exists, err := queries.SiteBelongsToNetwork(ctx, dbgen.SiteBelongsToNetworkParams{
		SiteID: scope.SiteID, NetworkID: scope.NetworkID,
	})
	if err != nil {
		return err
	}
	if !exists {
		return fmt.Errorf("%w: Site does not belong to the selected Network", ErrInvalidScope)
	}
	return nil
}

func readRows(ctx context.Context, queries *dbgen.Queries, scope Scope) ([]LifecycleRow, error) {
	databaseRows, err := queries.ListPackageLifecycleRows(ctx, dbgen.ListPackageLifecycleRowsParams{
		NetworkID: scope.NetworkID, SiteID: scope.SiteID,
	})
	if err != nil {
		return nil, err
	}
	if len(databaseRows) > maxAdminLifecycleRows {
		return nil, fmt.Errorf("package lifecycle row limit exceeded")
	}
	rows := make([]LifecycleRow, 0, len(databaseRows))
	for _, row := range databaseRows {
		rows = append(rows, lifecycleRow(row.ID, row.NetworkID, row.SiteID, row.PackageKey, row.PackageType, row.Status, row.UpdatedAt.Time))
	}
	return rows, nil
}

func readRowsByKeys(ctx context.Context, queries *dbgen.Queries, scope Scope, keys []string) ([]LifecycleRow, error) {
	databaseRows, err := queries.ListPackageLifecycleRowsByKeys(ctx, dbgen.ListPackageLifecycleRowsByKeysParams{
		PackageKeys: keys, NetworkID: scope.NetworkID, SiteID: scope.SiteID,
	})
	if err != nil {
		return nil, err
	}
	if len(databaseRows) > maxKeyLifecycleRows {
		return nil, fmt.Errorf("package lifecycle key row limit exceeded")
	}
	rows := make([]LifecycleRow, 0, len(databaseRows))
	for _, row := range databaseRows {
		rows = append(rows, lifecycleRow(row.ID, row.NetworkID, row.SiteID, row.PackageKey, row.PackageType, row.Status, row.UpdatedAt.Time))
	}
	return rows, nil
}

func lifecycleRow(id, networkID, siteID, key, packageType, status string, updatedAt time.Time) LifecycleRow {
	return LifecycleRow{
		ID: id, NetworkID: networkID, SiteID: siteID, PackageKey: key,
		PackageType: PackageType(packageType), Status: LifecycleState(status), UpdatedAt: updatedAt,
	}
}
