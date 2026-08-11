package auth

import (
	"context"
	"errors"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5"
)

type browserHandoff struct {
	ID            string
	UserID        string
	CodeHash      string
	CodeChallenge string
	ExpiresAt     time.Time
	Attempts      int
	MaxAttempts   int
}

func (r repository) globalSession(
	ctx context.Context,
	brokerTenant tenancy.TenantContext,
	tokenHash string,
) (User, bool, error) {
	tx, err := r.transactionWithBroker(ctx, brokerTenant, true)
	if err != nil {
		return User{}, false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `SELECT set_config('app.session_token_hash', $1, true)`, tokenHash); err != nil {
		return User{}, false, err
	}
	var user User
	err = tx.QueryRow(ctx, `
		SELECT users.id::TEXT, users.email, users.display_name,
		       users.is_platform_admin
		FROM user_session AS session
		JOIN users ON users.id = session.user_id
		WHERE session.token_hash = $1
		  AND session.expires_at > NOW()
		  AND session.revoked_at IS NULL
		  AND users.status = 'active'`, tokenHash).Scan(
		&user.ID,
		&user.Email,
		&user.DisplayName,
		&user.PlatformAdmin,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return User{}, false, nil
	}
	if err != nil {
		return User{}, false, err
	}
	if err := tx.Commit(ctx); err != nil {
		return User{}, false, err
	}
	return user, true, nil
}

func (r repository) createBrowserHandoff(
	ctx context.Context,
	target tenancy.TenantContext,
	userID string,
	targetHostname string,
	codeHash string,
	codeChallenge string,
	expiresAt time.Time,
) (string, error) {
	tx, err := r.transactionWithBroker(ctx, target, true)
	if err != nil {
		return "", err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	user, err := browserTargetUser(ctx, tx, target.NetworkID, userID)
	if err != nil {
		return "", err
	}
	var id string
	err = tx.QueryRow(ctx, `
		INSERT INTO otp (
			network_id, site_id, purpose, channel_type, recipient, user_id,
			target_hostname, code_hash, code_challenge, max_attempts, expires_at
		)
		VALUES (
			$1::BIGINT, $2::BIGINT, 'session_handoff', 'browser_redirect',
			$3, $4::BIGINT, $5, $6, $7, 1, $8
		)
		RETURNING id::TEXT`,
		target.NetworkID,
		target.SiteID,
		user.Email,
		user.ID,
		targetHostname,
		codeHash,
		codeChallenge,
		expiresAt,
	).Scan(&id)
	if err != nil {
		return "", err
	}
	if err := tx.Commit(ctx); err != nil {
		return "", err
	}
	return id, nil
}

func (r repository) lockBrowserHandoff(
	ctx context.Context,
	tx pgx.Tx,
	target tenancy.TenantContext,
	handoffID string,
	targetHostname string,
) (browserHandoff, error) {
	var handoff browserHandoff
	err := tx.QueryRow(ctx, `
		SELECT id::TEXT, user_id::TEXT, code_hash, code_challenge,
		       expires_at, attempts, max_attempts
		FROM otp
		WHERE id = $1::BIGINT
		  AND network_id = $2::BIGINT
		  AND site_id = $3::BIGINT
		  AND target_hostname = $4
		  AND purpose = 'session_handoff'
		  AND channel_type = 'browser_redirect'
		  AND consumed_at IS NULL
		  AND attempts < max_attempts
		FOR UPDATE`, handoffID, target.NetworkID, target.SiteID, targetHostname).Scan(
		&handoff.ID,
		&handoff.UserID,
		&handoff.CodeHash,
		&handoff.CodeChallenge,
		&handoff.ExpiresAt,
		&handoff.Attempts,
		&handoff.MaxAttempts,
	)
	return handoff, err
}

func browserTargetUser(
	ctx context.Context,
	tx pgx.Tx,
	networkID string,
	userID string,
) (User, error) {
	var user User
	err := tx.QueryRow(ctx, `
		SELECT users.id::TEXT, users.email, users.display_name,
		       users.is_platform_admin,
		       COALESCE(membership.role, ''), membership.id IS NOT NULL
		FROM users
		LEFT JOIN user_data AS membership
		  ON membership.membership_user_id = users.id
		 AND membership.network_id = $1::BIGINT
		 AND membership.record_type = 'membership'
		 AND membership.status = 'active'
		WHERE users.id = $2::BIGINT
		  AND users.status = 'active'
		  AND (users.is_platform_admin OR membership.id IS NOT NULL)`, networkID, userID).Scan(
		&user.ID,
		&user.Email,
		&user.DisplayName,
		&user.PlatformAdmin,
		&user.NetworkRole,
		&user.NetworkMember,
	)
	return user, err
}

func recordBrowserHandoffFailure(ctx context.Context, tx pgx.Tx, handoffID string) error {
	_, err := tx.Exec(ctx, `
		UPDATE otp
		SET attempts = LEAST(attempts + 1, max_attempts)
		WHERE id = $1::BIGINT`, handoffID)
	return err
}

func consumeBrowserHandoff(ctx context.Context, tx pgx.Tx, handoffID string) error {
	command, err := tx.Exec(ctx, `
		UPDATE otp
		SET consumed_at = NOW()
		WHERE id = $1::BIGINT AND consumed_at IS NULL`, handoffID)
	if err != nil {
		return err
	}
	if command.RowsAffected() != 1 {
		return ErrInvalidBrowserFlow
	}
	return nil
}
