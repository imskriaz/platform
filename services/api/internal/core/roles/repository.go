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

func (r *Repository) ReadDefinitions(ctx context.Context, actor Actor, scope Scope) ([]DefinitionRow, error) {
	tx, err := r.transaction(ctx, actor, scope)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := validateTarget(ctx, dbgen.New(tx), scope); err != nil {
		return nil, err
	}
	rows, err := tx.Query(ctx, `SELECT role.scope_type, COALESCE(role.network_id::text,''), COALESCE(role.site_id::text,''), role.role_key, role.definition_state, COALESCE(role.name,''), COALESCE(role.description,''), COALESCE(role.base_role_key,''), role.is_default, role.updated_at,
		(SELECT count(*) FROM role_assignments assignment WHERE assignment.role_id=role.id AND (($3='platform') OR ($3='network' AND assignment.scope_type='network' AND assignment.network_id=$1::bigint) OR ($3='site' AND assignment.scope_type='site' AND assignment.network_id=$1::bigint AND assignment.site_id=$2::bigint)))
		FROM roles role WHERE role.scope_type='platform' OR (role.scope_type='network' AND role.network_id=$1::bigint) OR (role.scope_type='site' AND role.network_id=$1::bigint AND role.site_id=$2::bigint)
		ORDER BY CASE role.scope_type WHEN 'platform' THEN 0 WHEN 'network' THEN 1 ELSE 2 END, role.role_key`, nullableID(scope.NetworkID), nullableID(scope.SiteID), scope.ScopeType)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []DefinitionRow{}
	for rows.Next() {
		var row DefinitionRow
		var scopeType string
		if err := rows.Scan(&scopeType, &row.Scope.NetworkID, &row.Scope.SiteID, &row.RoleKey, &row.State, &row.Name, &row.Description, &row.BaseRoleKey, &row.Default, &row.UpdatedAt, &row.AssignmentCount); err != nil {
			return nil, err
		}
		row.Scope.ScopeType = ScopeType(scopeType)
		result = append(result, row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return result, nil
}

func (r *Repository) CreateDefinition(ctx context.Context, actor Actor, definition DefinitionRow) error {
	tx, err := r.transaction(ctx, actor, definition.Scope)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := validateTarget(ctx, dbgen.New(tx), definition.Scope); err != nil {
		return err
	}
	if err := lockRoleDefault(ctx, tx, definition.Scope); err != nil {
		return err
	}
	if err := lockRoleHierarchy(ctx, tx, definition.Scope, definition.RoleKey); err != nil {
		return err
	}
	if definition.Default {
		if err := materializeSingleDefault(ctx, tx, definition); err != nil {
			return err
		}
	}
	command, err := tx.Exec(ctx, `INSERT INTO roles(scope_type,network_id,site_id,role_key,definition_state,name,description,base_role_key,is_default) VALUES($1,$2::bigint,$3::bigint,$4,'defined',$5,$6,$7,$8) ON CONFLICT DO NOTHING`, definition.Scope.ScopeType, nullableID(definition.Scope.NetworkID), nullableID(definition.Scope.SiteID), definition.RoleKey, definition.Name, definition.Description, nullableRole(definition.BaseRoleKey), definition.Default)
	if err != nil {
		return err
	}
	if command.RowsAffected() != 1 {
		return ErrRoleConflict
	}
	return tx.Commit(ctx)
}

func effectiveDefinitionRows(ctx context.Context, tx pgx.Tx, scope Scope) ([]DefinitionRow, error) {
	rows, err := tx.Query(ctx, `SELECT scope_type,COALESCE(network_id::text,''),COALESCE(site_id::text,''),role_key,definition_state,COALESCE(name,''),COALESCE(description,''),COALESCE(base_role_key,''),is_default,updated_at FROM (SELECT DISTINCT ON(role_key) * FROM roles WHERE scope_type='platform' OR (scope_type='network' AND network_id=$1::bigint) OR (scope_type='site' AND network_id=$1::bigint AND site_id=$2::bigint) ORDER BY role_key,CASE scope_type WHEN 'platform' THEN 0 WHEN 'network' THEN 1 ELSE 2 END DESC) effective WHERE definition_state='defined' ORDER BY role_key`, nullableID(scope.NetworkID), nullableID(scope.SiteID))
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []DefinitionRow{}
	for rows.Next() {
		var row DefinitionRow
		var scopeType string
		if err = rows.Scan(&scopeType, &row.Scope.NetworkID, &row.Scope.SiteID, &row.RoleKey, &row.State, &row.Name, &row.Description, &row.BaseRoleKey, &row.Default, &row.UpdatedAt); err != nil {
			return nil, err
		}
		row.Scope.ScopeType = ScopeType(scopeType)
		result = append(result, row)
	}
	return result, rows.Err()
}

func materializeSingleDefault(ctx context.Context, tx pgx.Tx, target DefinitionRow) error {
	rows, err := effectiveDefinitionRows(ctx, tx, target.Scope)
	if err != nil {
		return err
	}
	for _, row := range rows {
		if !row.Default || row.RoleKey == target.RoleKey {
			continue
		}
		_, err = tx.Exec(ctx, `INSERT INTO roles(scope_type,network_id,site_id,role_key,definition_state,name,description,base_role_key,is_default) VALUES($1,$2::bigint,$3::bigint,$4,'defined',$5,$6,$7,false) ON CONFLICT(scope_type,network_id,site_id,role_key) DO UPDATE SET definition_state='defined',name=EXCLUDED.name,description=EXCLUDED.description,base_role_key=EXCLUDED.base_role_key,is_default=false,updated_at=now()`, target.Scope.ScopeType, nullableID(target.Scope.NetworkID), nullableID(target.Scope.SiteID), row.RoleKey, row.Name, row.Description, nullableRole(row.BaseRoleKey))
		if err != nil {
			return err
		}
	}
	return nil
}

func validateEffectiveDefault(ctx context.Context, tx pgx.Tx, scope Scope) error {
	rows, err := effectiveDefinitionRows(ctx, tx, scope)
	if err != nil {
		return err
	}
	count := 0
	for _, row := range rows {
		if row.Default {
			count++
		}
	}
	if count != 1 {
		return ErrDefaultRole
	}
	return nil
}

func (r *Repository) DeleteDefinitions(ctx context.Context, actor Actor, scope Scope, keys []RoleKey) error {
	tx, err := r.transaction(ctx, actor, scope)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := validateTarget(ctx, dbgen.New(tx), scope); err != nil {
		return err
	}
	if err = lockRoleDefault(ctx, tx, scope); err != nil {
		return err
	}
	for _, key := range keys {
		if err = lockRoleHierarchy(ctx, tx, scope, key); err != nil {
			return err
		}
		var assigned, dependent int64
		if err = tx.QueryRow(ctx, `SELECT count(*) FROM role_assignments a JOIN roles r ON r.id=a.role_id WHERE r.role_key=$1 AND (($2='platform') OR ($2='network' AND a.network_id=$3::bigint) OR ($2='site' AND a.network_id=$3::bigint AND a.site_id=$4::bigint))`, key, scope.ScopeType, nullableID(scope.NetworkID), nullableID(scope.SiteID)).Scan(&assigned); err != nil {
			return err
		}
		if err = tx.QueryRow(ctx, `SELECT count(*) FROM roles WHERE definition_state='defined' AND base_role_key=$1 AND (($2='platform') OR ($2='network' AND (scope_type='network' OR scope_type='site') AND network_id=$3::bigint) OR ($2='site' AND scope_type='site' AND network_id=$3::bigint AND site_id=$4::bigint))`, key, scope.ScopeType, nullableID(scope.NetworkID), nullableID(scope.SiteID)).Scan(&dependent); err != nil {
			return err
		}
		if assigned > 0 {
			return ErrRoleInUse
		}
		if dependent > 0 {
			return ErrRoleDependency
		}
	}
	for _, key := range keys {
		_, err = tx.Exec(ctx, `INSERT INTO roles(scope_type,network_id,site_id,role_key,definition_state) VALUES($1,$2::bigint,$3::bigint,$4,'deleted') ON CONFLICT(scope_type,network_id,site_id,role_key) DO UPDATE SET definition_state='deleted',name=NULL,description=NULL,base_role_key=NULL,is_default=false,updated_at=now()`, scope.ScopeType, nullableID(scope.NetworkID), nullableID(scope.SiteID), key)
		if err != nil {
			return err
		}
	}
	if err = validateEffectiveDefault(ctx, tx, scope); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (r *Repository) AssignedRole(ctx context.Context, actor Actor, scope Scope) (RoleKey, error) {
	tx, err := r.transaction(ctx, actor, scope)
	if err != nil {
		return "", err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var key string
	err = tx.QueryRow(ctx, `SELECT r.role_key FROM role_assignments a JOIN roles r ON r.id=a.role_id WHERE a.user_id=$1::bigint AND ((a.scope_type='site' AND $4='site' AND a.network_id=$2::bigint AND a.site_id=$3::bigint) OR (a.scope_type='network' AND a.network_id=$2::bigint)) ORDER BY CASE a.scope_type WHEN 'site' THEN 0 ELSE 1 END LIMIT 1`, actor.UserID, nullableID(scope.NetworkID), nullableID(scope.SiteID), scope.ScopeType).Scan(&key)
	if err == pgx.ErrNoRows {
		if err = tx.Commit(ctx); err != nil {
			return "", err
		}
		return "", nil
	}
	if err != nil {
		return "", err
	}
	if err = tx.Commit(ctx); err != nil {
		return "", err
	}
	return RoleKey(key), nil
}

func (r *Repository) Assign(ctx context.Context, actor Actor, scope Scope, key RoleKey, userIDs []string) error {
	tx, err := r.transaction(ctx, actor, scope)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err = validateTarget(ctx, dbgen.New(tx), scope); err != nil {
		return err
	}
	var roleID, definitionScope, definitionNetwork, definitionSite string
	err = tx.QueryRow(ctx, `SELECT id::text,scope_type,COALESCE(network_id::text,''),COALESCE(site_id::text,'') FROM roles WHERE role_key=$1 AND definition_state='defined' AND (scope_type='platform' OR (scope_type='network' AND network_id=$2::bigint) OR (scope_type='site' AND network_id=$2::bigint AND site_id=$3::bigint)) ORDER BY CASE scope_type WHEN 'site' THEN 0 WHEN 'network' THEN 1 ELSE 2 END LIMIT 1`, key, nullableID(scope.NetworkID), nullableID(scope.SiteID)).Scan(&roleID, &definitionScope, &definitionNetwork, &definitionSite)
	if err == pgx.ErrNoRows {
		return ErrRoleNotFound
	}
	if err != nil {
		return err
	}
	if err = lockRoleHierarchy(ctx, tx, Scope{ScopeType: ScopeType(definitionScope), NetworkID: definitionNetwork, SiteID: definitionSite}, key); err != nil {
		return err
	}
	var memberCount int
	err = tx.QueryRow(ctx, `SELECT count(DISTINCT membership.user_id) FROM user_data membership JOIN users account ON account.id=membership.user_id WHERE membership.record_type='membership' AND membership.network_id=$1::bigint AND membership.status='active' AND membership.role<>'administrator' AND NOT account.is_platform_admin AND membership.user_id=ANY($2::bigint[])`, scope.NetworkID, userIDs).Scan(&memberCount)
	if err != nil {
		return err
	}
	if memberCount != len(userIDs) {
		return ErrInvalidInput
	}
	_, err = tx.Exec(ctx, `INSERT INTO role_assignments(user_id,role_id,scope_type,network_id,site_id) SELECT value::bigint,$1::bigint,$2,$3::bigint,$4::bigint FROM unnest($5::text[]) value ON CONFLICT(scope_type,network_id,site_id,user_id) DO UPDATE SET role_id=EXCLUDED.role_id,updated_at=now()`, roleID, scope.ScopeType, nullableID(scope.NetworkID), nullableID(scope.SiteID), userIDs)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func nullableID(value string) any {
	if value == "" {
		return nil
	}
	return value
}
func nullableRole(value RoleKey) any {
	if value == "" {
		return nil
	}
	return string(value)
}

func lockRoleHierarchy(ctx context.Context, tx pgx.Tx, scope Scope, key RoleKey) error {
	scopes := resolutionScopes(scope)
	for _, candidate := range scopes {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended(CONCAT_WS(':','alumnicommons.roles.definition',$1,$2,$3,$4),0))`, candidate.ScopeType, candidate.NetworkID, candidate.SiteID, key); err != nil {
			return err
		}
	}
	return nil
}
func lockRoleDefault(ctx context.Context, tx pgx.Tx, scope Scope) error {
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended(CONCAT_WS(':','alumnicommons.roles.default',$1,$2,$3),0))`, scope.ScopeType, scope.NetworkID, scope.SiteID)
	return err
}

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
	definition DefinitionRow,
	desired []OverrideRow,
	check func([]OverrideRow) (bool, error),
) ([]OverrideRow, error) {
	scope, role := definition.Scope, definition.RoleKey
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
	if err := lockRoleDefault(ctx, tx, scope); err != nil {
		return nil, err
	}
	if err := lockRoleHierarchy(ctx, tx, scope, role); err != nil {
		return nil, err
	}
	var currentName, currentDescription, currentBase string
	var currentDefault bool
	err = tx.QueryRow(ctx, `SELECT COALESCE(name,''),COALESCE(description,''),COALESCE(base_role_key,''),is_default FROM roles WHERE role_key=$3 AND definition_state='defined' AND (scope_type='platform' OR (scope_type='network' AND network_id=$1::bigint) OR (scope_type='site' AND network_id=$1::bigint AND site_id=$2::bigint)) ORDER BY CASE scope_type WHEN 'site' THEN 0 WHEN 'network' THEN 1 ELSE 2 END LIMIT 1`, nullableID(scope.NetworkID), nullableID(scope.SiteID), role).Scan(&currentName, &currentDescription, &currentBase, &currentDefault)
	if err == pgx.ErrNoRows {
		return nil, ErrRevisionConflict
	}
	if err != nil {
		return nil, err
	}
	if currentName != definition.ExpectedName || currentDescription != definition.ExpectedDescription || RoleKey(currentBase) != definition.ExpectedBaseRoleKey || currentDefault != definition.ExpectedDefault {
		return nil, ErrRevisionConflict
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
		if definition.Default {
			if err := materializeSingleDefault(ctx, tx, definition); err != nil {
				return nil, err
			}
		}
		roleID, err := queries.UpsertRoleScope(ctx, dbgen.UpsertRoleScopeParams{
			ScopeType: string(scope.ScopeType), NetworkID: scope.NetworkID,
			SiteID: scope.SiteID, RoleKey: string(role),
		})
		if err != nil {
			return nil, err
		}
		_, err = tx.Exec(ctx, `UPDATE roles SET definition_state='defined',name=$1,description=$2,base_role_key=$3,is_default=$4,updated_at=now() WHERE id=$5::bigint`, definition.Name, definition.Description, nullableRole(definition.BaseRoleKey), definition.Default, roleID)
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
	if err := validateEffectiveDefault(ctx, tx, scope); err != nil {
		return nil, err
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
	if _, err := tx.Exec(ctx, `SELECT set_config('app.is_site_admin', $1, true)`, fmt.Sprintf("%t", actor.SiteAdmin)); err != nil {
		_ = tx.Rollback(ctx)
		return nil, fmt.Errorf("set Site role authorization context: %w", err)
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
