package authz

import (
	"context"
	"errors"
	"fmt"

	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type DatabaseAuthenticator struct {
	pool *pgxpool.Pool
}

func NewDatabaseAuthenticator(pool *pgxpool.Pool) *DatabaseAuthenticator {
	return &DatabaseAuthenticator{pool: pool}
}

func (a *DatabaseAuthenticator) Authenticate(ctx context.Context, tenant tenancy.TenantContext, token string) (Principal, error) {
	if _, _, err := ParseBearerHeader("Bearer " + token); err != nil {
		return Principal{}, ErrInvalidToken
	}
	var principal Principal
	err := tenancy.ExecInTenantTx(ctx, a.pool, tenant, func(tx pgx.Tx) error {
		// The hash is trusted server context derived from the opaque bearer token.
		// It permits the RLS-protected pre-authentication lookup, including a
		// Platform-scoped session that intentionally has no Network or Site id.
		if _, err := tx.Exec(ctx, `SELECT set_config('app.access_token_hash', $1, true)`, HashAccessToken(token)); err != nil {
			return fmt.Errorf("%w: establish access-token context: %v", ErrAuthUnavailable, err)
		}
		const sessionQuery = `SELECT id::text, account_id::text, scope_type,
			COALESCE(network_id::text, ''), COALESCE(site_id::text, '')
			FROM auth_session
			WHERE access_token_hash = $1
			  AND is_revoked = false
			  AND revoked_at IS NULL
			  AND expires_at > NOW()
			LIMIT 1`
		if err := tx.QueryRow(ctx, sessionQuery, HashAccessToken(token)).Scan(
			&principal.SessionID,
			&principal.AccountID,
			&principal.SessionScope,
			&principal.SessionNetworkID,
			&principal.SessionSiteID,
		); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrInvalidToken
			}
			return fmt.Errorf("%w: load access session: %v", ErrAuthUnavailable, err)
		}
		if !sessionFitsTenant(principal, tenant) {
			return ErrInvalidToken
		}
		if _, err := tx.Exec(ctx, `SELECT set_config('app.account_id', $1, true)`, principal.AccountID); err != nil {
			return fmt.Errorf("%w: establish authenticated account context: %v", ErrAuthUnavailable, err)
		}
		var accountActive bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (
			SELECT 1 FROM account WHERE entity_id = $1::bigint AND status = 'active'
		)`, principal.AccountID).Scan(&accountActive); err != nil {
			return fmt.Errorf("%w: validate session account: %v", ErrAuthUnavailable, err)
		}
		if !accountActive {
			return ErrInvalidToken
		}
		if err := loadPlatformPermissions(ctx, tx, &principal); err != nil {
			return err
		}
		if err := loadTenantPermissions(ctx, tx, tenant, &principal); err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		return Principal{}, err
	}
	return principal, nil
}

func sessionFitsTenant(principal Principal, tenant tenancy.TenantContext) bool {
	switch principal.SessionScope {
	case ScopePlatform:
		return principal.SessionNetworkID == "" && principal.SessionSiteID == ""
	case ScopeNetwork:
		return principal.SessionNetworkID == tenant.NetworkID && principal.SessionSiteID == ""
	case ScopeSite:
		return principal.SessionNetworkID == tenant.NetworkID && principal.SessionSiteID == tenant.SiteID
	default:
		return false
	}
}

func loadPlatformPermissions(ctx context.Context, tx pgx.Tx, principal *Principal) error {
	rows, err := tx.Query(ctx, `SELECT COALESCE(rp.permission_key, ''), COALESCE(rp.is_grant, false)
		FROM role_assignment ra
		JOIN role r ON r.id = ra.role_id AND r.scope_type = 'platform'
		LEFT JOIN role_permission rp ON rp.role_id = r.id
		WHERE ra.account_id = $1::bigint
		  AND ra.membership_id IS NULL
		  AND ra.assigned_at <= NOW()
		  AND (ra.expires_at IS NULL OR ra.expires_at > NOW())`, principal.AccountID)
	if err != nil {
		return fmt.Errorf("%w: load Platform permissions: %v", ErrAuthUnavailable, err)
	}
	defer rows.Close()
	for rows.Next() {
		principal.PlatformAccess = true
		var permission string
		var grant bool
		if err := rows.Scan(&permission, &grant); err != nil {
			return fmt.Errorf("%w: scan Platform permission: %v", ErrAuthUnavailable, err)
		}
		appendPermission(&principal.Platform, permission, grant)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("%w: iterate Platform permissions: %v", ErrAuthUnavailable, err)
	}
	return nil
}

func loadTenantPermissions(ctx context.Context, tx pgx.Tx, tenant tenancy.TenantContext, principal *Principal) error {
	// The user access level derives from membership itself; roles only elevate.
	if err := tx.QueryRow(ctx, `SELECT EXISTS (
		SELECT 1 FROM membership
		WHERE account_id = $1::bigint AND network_id = $2::bigint AND status = 'active'
	)`, principal.AccountID, tenant.NetworkID).Scan(&principal.MemberAccess); err != nil {
		return fmt.Errorf("%w: validate membership: %v", ErrAuthUnavailable, err)
	}
	rows, err := tx.Query(ctx, `SELECT r.scope_type, COALESCE(r.site_id::text, ''),
		COALESCE(rp.permission_key, ''), COALESCE(rp.is_grant, false)
		FROM role_assignment ra
		JOIN membership m ON m.id = ra.membership_id AND m.network_id = ra.network_id
		JOIN role r ON r.id = ra.role_id AND r.network_id = ra.network_id
		LEFT JOIN role_permission rp ON rp.role_id = r.id
		WHERE ra.network_id = $1::bigint
		  AND m.account_id = $2::bigint
		  AND m.status = 'active'
		  AND ra.assigned_at <= NOW()
		  AND (ra.expires_at IS NULL OR ra.expires_at > NOW())
		  AND (r.scope_type = 'network' OR (r.scope_type = 'site' AND r.site_id = $3::bigint))`,
		tenant.NetworkID, principal.AccountID, tenant.SiteID)
	if err != nil {
		return fmt.Errorf("%w: load tenant permissions: %v", ErrAuthUnavailable, err)
	}
	defer rows.Close()
	if principal.SiteAccess == nil {
		principal.SiteAccess = map[string]bool{}
	}
	if principal.Sites == nil {
		principal.Sites = map[string]PermissionSet{}
	}
	for rows.Next() {
		var scope Scope
		var siteID, permission string
		var grant bool
		if err := rows.Scan(&scope, &siteID, &permission, &grant); err != nil {
			return fmt.Errorf("%w: scan tenant permission: %v", ErrAuthUnavailable, err)
		}
		switch scope {
		case ScopeNetwork:
			principal.NetworkAccess = true
			appendPermission(&principal.Network, permission, grant)
		case ScopeSite:
			if siteID != tenant.SiteID {
				continue
			}
			principal.SiteAccess[siteID] = true
			permissions := principal.Sites[siteID]
			appendPermission(&permissions, permission, grant)
			principal.Sites[siteID] = permissions
		}
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("%w: iterate tenant permissions: %v", ErrAuthUnavailable, err)
	}
	return nil
}

func appendPermission(set *PermissionSet, permission string, grant bool) {
	if permission == "" {
		return
	}
	if grant {
		set.Grants = append(set.Grants, permission)
	} else {
		set.Denies = append(set.Denies, permission)
	}
}
