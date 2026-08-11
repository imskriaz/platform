package auth

import (
	"context"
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

func (r repository) createBrowserHandoff(
	ctx context.Context,
	target tenancy.TenantContext,
	userID string,
	targetOrigin string,
	codeHash string,
	codeChallenge string,
	expiresAt time.Time,
) (string, error) {
	tx, err := r.transactionWithAuthentication(ctx, target, true)
	if err != nil {
		return "", err
	}
	defer rollbackTransaction(tx)
	user, err := browserTargetUser(ctx, tx, target.NetworkID, userID)
	if err != nil {
		return "", err
	}
	if err := lockChallengeRequests(
		ctx, tx, target, "session_handoff", "browser_redirect", NormalizeEmail(user.Email),
	); err != nil {
		return "", err
	}
	if _, err := tx.Exec(ctx, `
		DELETE FROM otp
		WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
		  AND purpose = 'session_handoff' AND channel_type = 'browser_redirect'
		  AND LOWER(recipient) = LOWER($3)
		  AND created_at <= NOW() - INTERVAL '1 hour'`,
		target.NetworkID, target.SiteID, user.Email); err != nil {
		return "", err
	}
	var recentHandoffs int
	if err := tx.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM otp
		WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
		  AND purpose = 'session_handoff' AND channel_type = 'browser_redirect'
		  AND LOWER(recipient) = LOWER($3)
		  AND created_at > NOW() - ($4 * INTERVAL '1 second')`,
		target.NetworkID,
		target.SiteID,
		user.Email,
		int(browserHandoffWindow.Seconds()),
	).Scan(&recentHandoffs); err != nil {
		return "", err
	}
	if recentHandoffs >= browserHandoffLimit {
		return "", ErrBrowserFlowThrottled
	}
	var id string
	err = tx.QueryRow(ctx, `
		INSERT INTO otp (
			network_id, site_id, purpose, channel_type, recipient, user_id,
			target_origin, code_hash, code_challenge, max_attempts, expires_at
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
		targetOrigin,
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
	targetOrigin string,
) (browserHandoff, error) {
	var handoff browserHandoff
	err := tx.QueryRow(ctx, `
		SELECT id::TEXT, user_id::TEXT, code_hash, code_challenge,
		       expires_at, attempts, max_attempts
		FROM otp
		WHERE id = $1::BIGINT
		  AND network_id = $2::BIGINT
		  AND site_id = $3::BIGINT
		  AND target_origin = $4
		  AND purpose = 'session_handoff'
		  AND channel_type = 'browser_redirect'
		  AND consumed_at IS NULL
		  AND attempts < max_attempts
		FOR UPDATE`, handoffID, target.NetworkID, target.SiteID, targetOrigin).Scan(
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
