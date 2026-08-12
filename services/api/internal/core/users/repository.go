package users

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/alumnicommons/platform/services/api/internal/core/pagination"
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
		       CASE WHEN d.role = 'administrator' THEN 'network_admin' ELSE 'user' END,
		       d.status, d.joined_at
		FROM user_data d
		JOIN networks n ON n.id = d.network_id
		WHERE d.membership_user_id = $1::BIGINT
		  AND d.record_type = 'membership'
		ORDER BY n.name, d.id`, userID)
	if err != nil {
		return PlatformUser{}, err
	}
	defer rows.Close()
	value.Memberships = []PlatformUserMembership{}
	for rows.Next() {
		var membership PlatformUserMembership
		if err := rows.Scan(
			&membership.NetworkID,
			&membership.NetworkName,
			&membership.MemberSlug,
			&membership.Role,
			&membership.Status,
			&membership.JoinedAt,
		); err != nil {
			return PlatformUser{}, err
		}
		value.Memberships = append(value.Memberships, membership)
	}
	if err := rows.Err(); err != nil {
		return PlatformUser{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return PlatformUser{}, err
	}
	return value, nil
}

func (r *Repository) ListNetworkAdmin(ctx context.Context, tenant tenancy.TenantContext, input pagination.Input, search string) (NetworkAdminUserPage, error) {
	input = pagination.Normalize(input, 200)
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
		       CASE WHEN u.is_platform_admin OR d.role = 'administrator' THEN 'network_admin' ELSE 'user' END,
		       d.status, d.joined_at
		FROM user_data d
		JOIN users u ON u.id = d.membership_user_id
		WHERE d.network_id = $1::BIGINT
		  AND d.record_type = 'membership'
		  AND ($2 = ''
		       OR LOWER(u.display_name) LIKE LOWER($2) || '%' ESCAPE E'\\'
		       OR LOWER(u.email) LIKE LOWER($2) || '%' ESCAPE E'\\'
		       OR LOWER(d.member_slug) LIKE LOWER($2) || '%' ESCAPE E'\\')
		ORDER BY u.display_name, u.id
		LIMIT $3 OFFSET $4`, tenant.NetworkID, search, input.Limit, input.Offset)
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

func (r *Repository) GetNetworkAdmin(ctx context.Context, tenant tenancy.TenantContext, userID string) (NetworkAdminUser, error) {
	if err := validateUserID(userID); err != nil {
		return NetworkAdminUser{}, err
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
		       CASE WHEN u.is_platform_admin OR d.role = 'administrator' THEN 'network_admin' ELSE 'user' END,
		       d.status, d.joined_at
		FROM user_data d
		JOIN users u ON u.id = d.membership_user_id
		WHERE d.network_id = $1::BIGINT
		  AND d.record_type = 'membership'
		  AND u.id = $2::BIGINT`, tenant.NetworkID, userID).Scan(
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
	)
	if err != nil {
		return NetworkAdminUser{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return NetworkAdminUser{}, err
	}
	return value, nil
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
