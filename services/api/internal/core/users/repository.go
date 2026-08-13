package users

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
	"github.com/alumnicommons/platform/services/api/internal/core/roles"
	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrInvalidInput = errors.New("invalid user input")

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
		SELECT user_row.id::TEXT, data.network_id::TEXT,
		       user_row.display_name, data.member_slug, 'user', data.status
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
		if err := rows.Scan(&item.ID, &item.NetworkID, &item.DisplayName,
			&item.MemberSlug, &item.Role, &item.Status); err != nil {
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

func (r *Repository) ListPlatform(ctx context.Context, input pagination.Input, search string) (PlatformUserPage, error) {
	input = pagination.Normalize(input, 200)
	search, err := normalizeSearch(search)
	if err != nil {
		return PlatformUserPage{}, err
	}
	tx, err := r.transaction(ctx, tenancy.TenantContext{Scope: "platform"}, true)
	if err != nil {
		return PlatformUserPage{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var total int64
	if err := tx.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM users u
		WHERE $1 = ''
		   OR LOWER(u.display_name) LIKE LOWER($1) || '%' ESCAPE E'\\'
		   OR LOWER(u.email) LIKE LOWER($1) || '%' ESCAPE E'\\'`, search).Scan(&total); err != nil {
		return PlatformUserPage{}, err
	}
	rows, err := tx.Query(ctx, `
		SELECT u.id::TEXT, u.display_name, u.email, u.status,
		       u.is_platform_admin, COUNT(d.id), u.created_at
		FROM users u
		LEFT JOIN user_data d
		  ON d.membership_user_id = u.id
		 AND d.record_type = 'membership'
		 AND d.status = 'active'
		WHERE $1 = ''
		   OR LOWER(u.display_name) LIKE LOWER($1) || '%' ESCAPE E'\\'
		   OR LOWER(u.email) LIKE LOWER($1) || '%' ESCAPE E'\\'
		GROUP BY u.id
		ORDER BY u.display_name, u.id
		LIMIT $2 OFFSET $3`, search, input.Limit, input.Offset)
	if err != nil {
		return PlatformUserPage{}, err
	}
	defer rows.Close()
	items := []PlatformUserSummary{}
	for rows.Next() {
		var item PlatformUserSummary
		if err := rows.Scan(
			&item.ID,
			&item.DisplayName,
			&item.Email,
			&item.Status,
			&item.PlatformAdmin,
			&item.MembershipCount,
			&item.CreatedAt,
		); err != nil {
			return PlatformUserPage{}, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return PlatformUserPage{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return PlatformUserPage{}, err
	}
	return PlatformUserPage{
		Items: items,
		Page:  pagination.Page{Limit: input.Limit, Offset: input.Offset, Total: total},
	}, nil
}

func (r *Repository) GetPlatform(ctx context.Context, userID string) (PlatformUser, error) {
	if err := validateUserID(userID); err != nil {
		return PlatformUser{}, err
	}
	tx, err := r.transaction(ctx, tenancy.TenantContext{Scope: "platform"}, true)
	if err != nil {
		return PlatformUser{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var value PlatformUser
	if err := tx.QueryRow(ctx, `
		SELECT id::TEXT, display_name, email, phone, status, locale, timezone,
		       is_platform_admin, email_verified_at, created_at, updated_at
		FROM users
		WHERE id = $1::BIGINT`, userID).Scan(
		&value.ID,
		&value.DisplayName,
		&value.Email,
		&value.Phone,
		&value.Status,
		&value.Locale,
		&value.Timezone,
		&value.PlatformAdmin,
		&value.EmailVerifiedAt,
		&value.CreatedAt,
		&value.UpdatedAt,
	); err != nil {
		return PlatformUser{}, err
	}
	rows, err := tx.Query(ctx, `
		SELECT d.network_id::TEXT, n.name, d.member_slug,
		       CASE
		           WHEN d.role = 'administrator' THEN 'network_admin'
		           ELSE COALESCE(assigned_role.role_key, default_role.role_key)
		       END,
		       d.status, d.joined_at,
		       NOT (u.is_platform_admin OR d.role = 'administrator')
		FROM user_data d
		JOIN users u ON u.id = d.membership_user_id
		JOIN networks n ON n.id = d.network_id
		LEFT JOIN role_assignments assignment
		  ON assignment.scope_type = 'network'
		 AND assignment.network_id = d.network_id
		 AND assignment.site_id IS NULL
		 AND assignment.user_id = d.membership_user_id
		LEFT JOIN roles assigned_role ON assigned_role.id = assignment.role_id
		LEFT JOIN LATERAL (
			SELECT role.role_key
			FROM roles role
			WHERE role.definition_state = 'defined' AND role.is_default
			  AND (role.scope_type = 'platform'
			       OR (role.scope_type = 'network' AND role.network_id = d.network_id AND role.site_id IS NULL))
			ORDER BY CASE role.scope_type WHEN 'network' THEN 0 ELSE 1 END
			LIMIT 1
		) default_role ON TRUE
		WHERE d.membership_user_id = $1::BIGINT
		  AND d.record_type = 'membership'
		ORDER BY n.name, d.id`, userID)
	if err != nil {
		return PlatformUser{}, err
	}
	defer rows.Close()
	value.Memberships = []PlatformUserMembership{}
	membershipIndexes := map[string]int{}
	for rows.Next() {
		var membership PlatformUserMembership
		if err := rows.Scan(
			&membership.NetworkID,
			&membership.NetworkName,
			&membership.MemberSlug,
			&membership.Role,
			&membership.Status,
			&membership.JoinedAt,
			&membership.RoleEditable,
		); err != nil {
			return PlatformUser{}, err
		}
		membership.Sites = []UserSiteAccess{}
		membershipIndexes[membership.NetworkID] = len(value.Memberships)
		value.Memberships = append(value.Memberships, membership)
	}
	if err := rows.Err(); err != nil {
		return PlatformUser{}, err
	}
	siteRows, err := tx.Query(ctx, `
		SELECT membership.network_id::TEXT, site.id::TEXT, site.name, site.url,
		       assigned_role.role_key
		FROM user_data membership
		JOIN sites site ON site.network_id = membership.network_id
		LEFT JOIN role_assignments assignment
		  ON assignment.scope_type = 'site'
		 AND assignment.network_id = membership.network_id
		 AND assignment.site_id = site.id
		 AND assignment.user_id = membership.membership_user_id
		LEFT JOIN roles assigned_role ON assigned_role.id = assignment.role_id
		WHERE membership.membership_user_id = $1::BIGINT
		  AND membership.record_type = 'membership'
		ORDER BY membership.network_id, site.is_primary DESC, site.name, site.id`, userID)
	if err != nil {
		return PlatformUser{}, err
	}
	defer siteRows.Close()
	for siteRows.Next() {
		var networkID string
		var site UserSiteAccess
		if err := siteRows.Scan(&networkID, &site.SiteID, &site.SiteName, &site.SiteURL, &site.Role); err != nil {
			return PlatformUser{}, err
		}
		if index, exists := membershipIndexes[networkID]; exists {
			value.Memberships[index].Sites = append(value.Memberships[index].Sites, site)
		}
	}
	if err := siteRows.Err(); err != nil {
		return PlatformUser{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return PlatformUser{}, err
	}
	return value, nil
}

func (r *Repository) ListNetworkAdmin(ctx context.Context, tenant tenancy.TenantContext, input pagination.Input, search string, roleScope string, defaultRole roles.RoleKey) (NetworkAdminUserPage, error) {
	input = pagination.Normalize(input, 200)
	if roleScope != "network" && roleScope != "site" {
		return NetworkAdminUserPage{}, ErrInvalidInput
	}
	if defaultRole == "" || defaultRole == roles.RoleGuest || defaultRole == roles.RoleAdmin || defaultRole == roles.RoleNetworkAdmin || defaultRole == roles.RolePlatformAdmin {
		return NetworkAdminUserPage{}, ErrInvalidInput
	}
	search, err := normalizeSearch(search)
	if err != nil {
		return NetworkAdminUserPage{}, err
	}
	tx, err := r.transaction(ctx, tenant, false)
	if err != nil {
		return NetworkAdminUserPage{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var total int64
	if err := tx.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM user_data d
		JOIN users u ON u.id = d.membership_user_id
		WHERE d.network_id = $1::BIGINT
		  AND d.record_type = 'membership'
		  AND ($2 = ''
		       OR LOWER(u.display_name) LIKE LOWER($2) || '%' ESCAPE E'\\'
		       OR LOWER(u.email) LIKE LOWER($2) || '%' ESCAPE E'\\'
		       OR LOWER(d.member_slug) LIKE LOWER($2) || '%' ESCAPE E'\\')`, tenant.NetworkID, search).Scan(&total); err != nil {
		return NetworkAdminUserPage{}, err
	}
	rows, err := tx.Query(ctx, `
		SELECT u.id::TEXT, u.display_name, u.email, d.member_slug,
		       CASE
		           WHEN (u.is_platform_admin OR d.role = 'administrator') AND $5 = 'site' THEN 'admin'
		           WHEN u.is_platform_admin OR d.role = 'administrator' THEN 'network_admin'
		           ELSE COALESCE(assigned_role.role_key, $7)
		       END,
		       d.status, d.joined_at,
		       NOT (u.is_platform_admin OR d.role = 'administrator')
		FROM user_data d
		JOIN users u ON u.id = d.membership_user_id
		LEFT JOIN LATERAL (
			SELECT assigned_role.role_key
			FROM role_assignments assignment
			JOIN roles assigned_role ON assigned_role.id = assignment.role_id
			WHERE assignment.user_id = d.membership_user_id
			  AND assignment.network_id = d.network_id
			  AND (
			      ($5 = 'site' AND assignment.scope_type = 'site' AND assignment.site_id = $6::BIGINT)
			      OR assignment.scope_type = 'network'
			  )
			ORDER BY CASE assignment.scope_type WHEN 'site' THEN 0 ELSE 1 END
			LIMIT 1
		) assigned_role ON TRUE
		WHERE d.network_id = $1::BIGINT
		  AND d.record_type = 'membership'
		  AND ($2 = ''
		       OR LOWER(u.display_name) LIKE LOWER($2) || '%' ESCAPE E'\\'
		       OR LOWER(u.email) LIKE LOWER($2) || '%' ESCAPE E'\\'
		       OR LOWER(d.member_slug) LIKE LOWER($2) || '%' ESCAPE E'\\')
		ORDER BY u.display_name, u.id
		LIMIT $3 OFFSET $4`, tenant.NetworkID, search, input.Limit, input.Offset, roleScope, tenant.SiteID, defaultRole)
	if err != nil {
		return NetworkAdminUserPage{}, err
	}
	defer rows.Close()
	items := []NetworkAdminUserSummary{}
	for rows.Next() {
		var item NetworkAdminUserSummary
		if err := rows.Scan(
			&item.ID,
			&item.DisplayName,
			&item.Email,
			&item.MemberSlug,
			&item.Role,
			&item.Status,
			&item.JoinedAt,
			&item.RoleEditable,
		); err != nil {
			return NetworkAdminUserPage{}, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return NetworkAdminUserPage{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return NetworkAdminUserPage{}, err
	}
	return NetworkAdminUserPage{
		Items: items,
		Page:  pagination.Page{Limit: input.Limit, Offset: input.Offset, Total: total},
	}, nil
}

func (r *Repository) GetNetworkAdmin(ctx context.Context, tenant tenancy.TenantContext, userID string, roleScope string, defaultRole roles.RoleKey) (NetworkAdminUser, error) {
	if err := validateUserID(userID); err != nil {
		return NetworkAdminUser{}, err
	}
	if roleScope != "network" && roleScope != "site" {
		return NetworkAdminUser{}, ErrInvalidInput
	}
	if defaultRole == "" || defaultRole == roles.RoleGuest || defaultRole == roles.RoleAdmin || defaultRole == roles.RoleNetworkAdmin || defaultRole == roles.RolePlatformAdmin {
		return NetworkAdminUser{}, ErrInvalidInput
	}
	tx, err := r.transaction(ctx, tenant, false)
	if err != nil {
		return NetworkAdminUser{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var value NetworkAdminUser
	err = tx.QueryRow(ctx, `
		SELECT u.id::TEXT, u.display_name, u.email, u.phone, u.status,
		       u.locale, u.timezone, u.email_verified_at, d.member_slug,
		       CASE
		           WHEN (u.is_platform_admin OR d.role = 'administrator') AND $3 = 'site' THEN 'admin'
		           WHEN u.is_platform_admin OR d.role = 'administrator' THEN 'network_admin'
		           ELSE COALESCE(assigned_role.role_key, $5)
		       END,
		       d.status, d.joined_at,
		       NOT (u.is_platform_admin OR d.role = 'administrator')
		FROM user_data d
		JOIN users u ON u.id = d.membership_user_id
		LEFT JOIN LATERAL (
			SELECT role.role_key
			FROM role_assignments assignment
			JOIN roles role ON role.id = assignment.role_id
			WHERE assignment.user_id = d.membership_user_id
			  AND assignment.network_id = d.network_id
			  AND (
			      ($3 = 'site' AND assignment.scope_type = 'site' AND assignment.site_id = $4::BIGINT)
			      OR assignment.scope_type = 'network'
			  )
			ORDER BY CASE assignment.scope_type WHEN 'site' THEN 0 ELSE 1 END
			LIMIT 1
		) assigned_role ON TRUE
		WHERE d.network_id = $1::BIGINT
		  AND d.record_type = 'membership'
		  AND u.id = $2::BIGINT`, tenant.NetworkID, userID, roleScope, tenant.SiteID, defaultRole).Scan(
		&value.ID,
		&value.DisplayName,
		&value.Email,
		&value.Phone,
		&value.GlobalStatus,
		&value.Locale,
		&value.Timezone,
		&value.EmailVerifiedAt,
		&value.MemberSlug,
		&value.Role,
		&value.Status,
		&value.JoinedAt,
		&value.RoleEditable,
	)
	if err != nil {
		return NetworkAdminUser{}, err
	}
	value.Sites = []UserSiteAccess{}
	siteRows, err := tx.Query(ctx, `
		SELECT site.id::TEXT, site.name, site.url, assigned_role.role_key
		FROM sites site
		LEFT JOIN role_assignments assignment
		  ON assignment.scope_type = 'site'
		 AND assignment.network_id = site.network_id
		 AND assignment.site_id = site.id
		 AND assignment.user_id = $2::BIGINT
		LEFT JOIN roles assigned_role ON assigned_role.id = assignment.role_id
		WHERE site.network_id = $1::BIGINT
		  AND ($3 = 'network' OR site.id = $4::BIGINT)
		ORDER BY site.is_primary DESC, site.name, site.id`, tenant.NetworkID, userID, roleScope, tenant.SiteID)
	if err != nil {
		return NetworkAdminUser{}, err
	}
	defer siteRows.Close()
	for siteRows.Next() {
		var site UserSiteAccess
		if err := siteRows.Scan(&site.SiteID, &site.SiteName, &site.SiteURL, &site.Role); err != nil {
			return NetworkAdminUser{}, err
		}
		value.Sites = append(value.Sites, site)
	}
	if err := siteRows.Err(); err != nil {
		return NetworkAdminUser{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return NetworkAdminUser{}, err
	}
	return value, nil
}

func (r *Repository) UpdatePlatform(ctx context.Context, userID string, input UpdatePlatformUser) (PlatformUser, error) {
	if err := validateUserID(userID); err != nil {
		return PlatformUser{}, err
	}
	normalized, err := normalizePlatformUpdate(input)
	if err != nil {
		return PlatformUser{}, err
	}
	tx, err := r.transaction(ctx, tenancy.TenantContext{Scope: "platform"}, true)
	if err != nil {
		return PlatformUser{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	command, err := tx.Exec(ctx, `
		UPDATE users
		SET display_name = $2, email = $3, phone = $4, status = $5,
		    locale = $6, timezone = $7
		WHERE id = $1::BIGINT`, userID, normalized.DisplayName, normalized.Email,
		normalized.Phone, normalized.Status, normalized.Locale, normalized.Timezone)
	if err != nil {
		return PlatformUser{}, err
	}
	if command.RowsAffected() != 1 {
		return PlatformUser{}, pgx.ErrNoRows
	}
	if err := tx.Commit(ctx); err != nil {
		return PlatformUser{}, err
	}
	return r.GetPlatform(ctx, userID)
}

func (r *Repository) UpdateMembershipStatus(ctx context.Context, tenant tenancy.TenantContext, platform bool, userID, networkID, status string) error {
	if err := validateUserID(userID); err != nil || validateUserID(networkID) != nil || !validStatus(status) {
		return ErrInvalidInput
	}
	if !platform && networkID != tenant.NetworkID {
		return ErrInvalidInput
	}
	tx, err := r.transaction(ctx, tenant, platform)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	command, err := tx.Exec(ctx, `
		UPDATE user_data membership
		SET status = $3
		FROM users account
		WHERE membership.network_id = $1::BIGINT
		  AND membership.membership_user_id = $2::BIGINT
		  AND membership.record_type = 'membership'
		  AND account.id = membership.membership_user_id
		  AND ($4 OR NOT (account.is_platform_admin OR membership.role = 'administrator'))`, networkID, userID, status, platform)
	if err != nil {
		return err
	}
	if command.RowsAffected() != 1 {
		return pgx.ErrNoRows
	}
	return tx.Commit(ctx)
}

// RegenerateMemberSlug uses the caller's last-observed slug as a compare-and-set
// token. Replaying the same request returns the first generated value instead of
// rotating the public identifier again.
func (r *Repository) RegenerateMemberSlug(ctx context.Context, tenant tenancy.TenantContext, platform bool, userID, networkID, expected string) (string, error) {
	if err := validateUserID(userID); err != nil || validateUserID(networkID) != nil {
		return "", ErrInvalidInput
	}
	expected, err := normalizeExpectedMemberSlug(expected)
	if err != nil || !platform && networkID != tenant.NetworkID {
		return "", ErrInvalidInput
	}
	tx, err := r.transaction(ctx, tenant, platform)
	if err != nil {
		return "", err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('alumnicommons.member-slug:' || $1, 0))`, networkID); err != nil {
		return "", err
	}
	var current string
	if err := tx.QueryRow(ctx, `
		SELECT membership.member_slug
		FROM user_data membership
		JOIN users account ON account.id = membership.membership_user_id
		WHERE membership.network_id = $1::BIGINT
		  AND membership.membership_user_id = $2::BIGINT
		  AND membership.record_type = 'membership'
		  AND ($3 OR NOT (account.is_platform_admin OR membership.role = 'administrator'))`, networkID, userID, platform).Scan(&current); err != nil {
		return "", err
	}
	if current != expected {
		if err := tx.Commit(ctx); err != nil {
			return "", err
		}
		return current, nil
	}
	for attempt := 0; attempt < 8; attempt++ {
		candidate, err := newMemberSlug()
		if err != nil {
			return "", err
		}
		command, err := tx.Exec(ctx, `
			UPDATE user_data
			SET member_slug = $3
			WHERE network_id = $1::BIGINT AND membership_user_id = $2::BIGINT
			  AND record_type = 'membership'
			  AND NOT EXISTS (
			      SELECT 1 FROM user_data collision
			      WHERE collision.network_id = $1::BIGINT
			        AND collision.record_type = 'membership'
			        AND collision.member_slug = $3
			  )`, networkID, userID, candidate)
		if err != nil {
			return "", err
		}
		if command.RowsAffected() == 1 {
			if err := tx.Commit(ctx); err != nil {
				return "", err
			}
			return candidate, nil
		}
	}
	return "", errors.New("could not allocate unique member slug")
}

func (r *Repository) transaction(ctx context.Context, tenant tenancy.TenantContext, platformAdmin bool) (pgx.Tx, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, platformAdmin); err != nil {
		_ = tx.Rollback(ctx)
		return nil, err
	}
	return tx, nil
}

func normalizeSearch(value string) (string, error) {
	value = strings.TrimSpace(value)
	if utf8.RuneCountInString(value) > 100 {
		return "", ErrInvalidInput
	}
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(value), nil
}

func validateUserID(value string) error {
	parsed, err := strconv.ParseInt(strings.TrimSpace(value), 10, 64)
	if err != nil || parsed < 1 {
		return ErrInvalidInput
	}
	return nil
}
