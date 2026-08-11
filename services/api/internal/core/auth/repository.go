package auth

import (
	"context"
	"fmt"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type repository struct {
	pool *pgxpool.Pool
}

func rollbackTransaction(tx pgx.Tx) {
	rollbackCtx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	_ = tx.Rollback(rollbackCtx)
}

func (r repository) transaction(ctx context.Context, tenant tenancy.TenantContext) (pgx.Tx, error) {
	return r.transactionWithAuthentication(ctx, tenant, false)
}

func (r repository) transactionWithAuthentication(
	ctx context.Context,
	tenant tenancy.TenantContext,
	authentication bool,
) (pgx.Tx, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	tenant.UserID = ""
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, false); err != nil {
		rollbackTransaction(tx)
		return nil, err
	}
	if _, err := tx.Exec(
		ctx,
		`SELECT set_config('app.is_authentication', $1, true)`,
		fmt.Sprintf("%t", authentication),
	); err != nil {
		rollbackTransaction(tx)
		return nil, fmt.Errorf("set authentication transaction context: %w", err)
	}
	return tx, nil
}

func (r repository) userByEmail(
	ctx context.Context,
	tx pgx.Tx,
	tenant tenancy.TenantContext,
	email string,
) (User, error) {
	var user User
	err := tx.QueryRow(ctx, `
		SELECT users.id::TEXT, users.email, users.display_name,
		       users.is_platform_admin,
		       COALESCE(membership.role, ''), membership.id IS NOT NULL
		FROM users
		LEFT JOIN user_data AS membership
		  ON membership.membership_user_id = users.id
		 AND membership.network_id = $2::BIGINT
		 AND membership.record_type = 'membership'
		 AND membership.status = 'active'
		WHERE LOWER(users.email) = LOWER($1) AND users.status = 'active'
		  AND (users.is_platform_admin OR membership.id IS NOT NULL)`, email, tenant.NetworkID).Scan(
		&user.ID, &user.Email, &user.DisplayName, &user.PlatformAdmin,
		&user.NetworkRole, &user.NetworkMember,
	)
	return user, err
}

func (r repository) storeOTP(ctx context.Context, tx pgx.Tx, tenant tenancy.TenantContext, recipient, hash string, expiresAt time.Time) error {
	normalizedRecipient := NormalizeEmail(recipient)
	if err := lockChallengeRequests(ctx, tx, tenant, "login", "email", normalizedRecipient); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		DELETE FROM otp
		WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
		  AND purpose = 'login' AND channel_type = 'email'
		  AND LOWER(recipient) = LOWER($3)
		  AND created_at <= NOW() - ($4 * INTERVAL '1 second')`,
		tenant.NetworkID, tenant.SiteID, recipient, int(otpRequestWindow.Seconds())); err != nil {
		return err
	}
	var throttled bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM otp
			WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
			  AND purpose = 'login' AND channel_type = 'email'
			  AND LOWER(recipient) = LOWER($3)
			  AND created_at > NOW() - ($4 * INTERVAL '1 second')
		)`, tenant.NetworkID, tenant.SiteID, recipient, int(otpRequestWait.Seconds())).Scan(&throttled); err != nil {
		return err
	}
	if throttled {
		return ErrOTPRequestThrottled
	}
	var recentRequests int
	if err := tx.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM otp
		WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
		  AND purpose = 'login' AND channel_type = 'email'
		  AND LOWER(recipient) = LOWER($3)
		  AND created_at > NOW() - ($4 * INTERVAL '1 second')`,
		tenant.NetworkID, tenant.SiteID, recipient, int(otpRequestWindow.Seconds())).Scan(&recentRequests); err != nil {
		return err
	}
	if recentRequests >= otpRequestLimit {
		return ErrOTPRequestLimited
	}
	if _, err := tx.Exec(ctx, `
		UPDATE otp
		SET consumed_at = NOW()
		WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
		  AND purpose = 'login' AND channel_type = 'email'
		  AND LOWER(recipient) = LOWER($3) AND consumed_at IS NULL`,
		tenant.NetworkID, tenant.SiteID, recipient); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, `
		INSERT INTO otp (
			network_id, site_id, purpose, channel_type, recipient, code_hash,
			max_attempts, expires_at
		)
		VALUES ($1::BIGINT, $2::BIGINT, 'login', 'email', $3, $4, $5, $6)`,
		tenant.NetworkID, tenant.SiteID, recipient, hash, otpMaxAttempts, expiresAt)
	return err
}

func lockChallengeRequests(
	ctx context.Context,
	tx pgx.Tx,
	tenant tenancy.TenantContext,
	purpose string,
	channel string,
	recipient string,
) error {
	lockKey := fmt.Sprintf(
		"%d:%s%d:%s%d:%s%d:%s%d:%s",
		len(tenant.NetworkID), tenant.NetworkID,
		len(tenant.SiteID), tenant.SiteID,
		len(purpose), purpose,
		len(channel), channel,
		len(recipient), recipient,
	)
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, lockKey)
	return err
}

func (r repository) verifyState(
	ctx context.Context,
	tx pgx.Tx,
	tenant tenancy.TenantContext,
	email string,
) (User, string, string, time.Time, int, int, error) {
	var user User
	var challengeID string
	var hash string
	var expires time.Time
	var attempts int
	var maxAttempts int
	err := tx.QueryRow(ctx, `
		SELECT users.id::TEXT, users.email, users.display_name,
		       users.is_platform_admin,
		       COALESCE(membership.role, ''), membership.id IS NOT NULL,
		       challenge.id::TEXT, challenge.code_hash, challenge.expires_at,
		       challenge.attempts, challenge.max_attempts
		FROM users
		LEFT JOIN user_data AS membership
		  ON membership.membership_user_id = users.id
		 AND membership.network_id = $2::BIGINT
		 AND membership.record_type = 'membership'
		 AND membership.status = 'active'
		JOIN LATERAL (
			SELECT id, code_hash, expires_at, attempts, max_attempts
			FROM otp
			WHERE network_id = $2::BIGINT AND site_id = $3::BIGINT
			  AND purpose = 'login' AND channel_type = 'email'
			  AND LOWER(recipient) = LOWER($1) AND consumed_at IS NULL
			ORDER BY id DESC
			LIMIT 1
			FOR UPDATE
		) AS challenge ON TRUE
		WHERE LOWER(users.email) = LOWER($1) AND users.status = 'active'
		  AND (users.is_platform_admin OR membership.id IS NOT NULL)`,
		email, tenant.NetworkID, tenant.SiteID).Scan(
		&user.ID, &user.Email, &user.DisplayName, &user.PlatformAdmin,
		&user.NetworkRole, &user.NetworkMember,
		&challengeID, &hash, &expires, &attempts, &maxAttempts,
	)
	return user, challengeID, hash, expires, attempts, maxAttempts, err
}

func (r repository) recordFailedAttempt(ctx context.Context, tx pgx.Tx, challengeID string) error {
	_, err := tx.Exec(ctx, `UPDATE otp SET attempts = attempts + 1 WHERE id = $1::BIGINT`, challengeID)
	return err
}

func (r repository) consumeOTP(ctx context.Context, tx pgx.Tx, challengeID string) error {
	_, err := tx.Exec(ctx, `UPDATE otp SET consumed_at = NOW() WHERE id = $1::BIGINT`, challengeID)
	return err
}

func (r repository) createSession(ctx context.Context, tx pgx.Tx, userID, tokenHash string, clientType ClientType, expiresAt time.Time) error {
	if _, err := tx.Exec(ctx, `SELECT set_config('app.user_id', $1, true)`, userID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE users
		SET email_verified_at = COALESCE(email_verified_at, NOW())
		WHERE id = $1::BIGINT`, userID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		DELETE FROM user_session
		WHERE user_id = $1::BIGINT AND (revoked_at IS NOT NULL OR expires_at <= NOW())`, userID); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, `
		INSERT INTO user_session (user_id, token_hash, client_type, expires_at)
		VALUES ($1::BIGINT, $2, $3, $4)`, userID, tokenHash, clientType, expiresAt)
	return err
}

func (r repository) sessionByHash(ctx context.Context, tenant tenancy.TenantContext, tokenHash string) (User, time.Time, error) {
	tx, err := r.transaction(ctx, tenant)
	if err != nil {
		return User{}, time.Time{}, err
	}
	defer rollbackTransaction(tx)
	if _, err := tx.Exec(ctx, `SELECT set_config('app.session_token_hash', $1, true)`, tokenHash); err != nil {
		return User{}, time.Time{}, err
	}
	var user User
	var expires time.Time
	err = tx.QueryRow(ctx, `
		SELECT u.id::TEXT, u.email, u.display_name, u.is_platform_admin,
		       COALESCE(data.role, ''), data.id IS NOT NULL,
		       session.expires_at
		FROM user_session AS session
		JOIN users AS u ON u.id = session.user_id
		LEFT JOIN user_data AS data
		  ON data.membership_user_id = u.id AND data.network_id = NULLIF($2, '')::BIGINT
		 AND data.record_type = 'membership' AND data.status = 'active'
		WHERE session.token_hash = $1 AND session.expires_at > NOW()
		  AND session.revoked_at IS NULL
		  AND u.status = 'active'
		  AND (u.is_platform_admin OR data.id IS NOT NULL)`, tokenHash, tenant.NetworkID).Scan(
		&user.ID, &user.Email, &user.DisplayName, &user.PlatformAdmin,
		&user.NetworkRole, &user.NetworkMember, &expires,
	)
	if err != nil {
		return User{}, time.Time{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return User{}, time.Time{}, err
	}
	return user, expires, nil
}

func (r repository) revoke(ctx context.Context, tenant tenancy.TenantContext, tokenHash string) error {
	tx, err := r.transaction(ctx, tenant)
	if err != nil {
		return err
	}
	defer rollbackTransaction(tx)
	if _, err := tx.Exec(ctx, `SELECT set_config('app.session_token_hash', $1, true)`, tokenHash); err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		UPDATE user_session SET revoked_at = NOW()
		WHERE token_hash = $1 AND revoked_at IS NULL`, tokenHash)
	if err != nil {
		return err
	}
	return tx.Commit(ctx)
}
