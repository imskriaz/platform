// Package authn implements the passwordless email OTP sign-in flow: challenge
// creation, verification, opaque-token session issuance, and revocation.
// It is a trusted Platform operation (like migrations and seeds), so its
// pre-authentication lookups run inside the platform-admin transaction context.
package authn

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/authz"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	otpTTL         = 10 * time.Minute
	otpMaxAttempts = 5
	sessionTTL     = 7 * 24 * time.Hour
)

var (
	ErrUnknownAccount  = errors.New("no active account for this email on this network")
	ErrInvalidCode     = errors.New("the sign-in code is invalid or expired")
	ErrTooManyAttempts = errors.New("too many invalid attempts; request a new code")
)

type Service struct {
	pool    *pgxpool.Pool
	devEcho bool
}

// NewService enables devEcho only for local development: without an email
// provider the OTP code is returned in the response instead of being sent.
func NewService(pool *pgxpool.Pool, devEcho bool) *Service {
	return &Service{pool: pool, devEcho: devEcho}
}

type AccountInfo struct {
	ID          string `json:"id"`
	DisplayName string `json:"display_name"`
	Email       string `json:"email"`
	Username    string `json:"username"`
}

type OTPRequestResult struct {
	Email     string `json:"email"`
	ExpiresIn int    `json:"expires_in"`
	DevCode   string `json:"dev_code,omitempty"`
}

type VerifyResult struct {
	Token     string      `json:"access_token"`
	Account   AccountInfo `json:"account"`
	Scope     string      `json:"scope"`
	NetworkID string      `json:"network_id,omitempty"`
	ExpiresAt time.Time   `json:"expires_at"`
}

type SessionInfo struct {
	Authenticated bool         `json:"authenticated"`
	Account       *AccountInfo `json:"account,omitempty"`
	Scope         string       `json:"scope,omitempty"`
	NetworkID     string       `json:"network_id,omitempty"`
	ExpiresAt     *time.Time   `json:"expires_at,omitempty"`
}

type identityRow struct {
	identityID string
	account    AccountInfo
}

func NormalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}

func generateOTP() (string, error) {
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%06d", n.Int64()), nil
}

func hashCode(code string) string {
	digest := sha256.Sum256([]byte(code))
	return hex.EncodeToString(digest[:])
}

// findIdentity resolves an email to its active account via user_identity.
// When the account's canonical email has no identity row yet (older seeds),
// the row is provisioned unverified; a successful OTP verification marks it.
// Runs inside a platform-admin transaction: this is the pre-authentication lookup.
func findIdentity(ctx context.Context, tx pgx.Tx, email string) (identityRow, error) {
	var row identityRow
	err := tx.QueryRow(ctx, `
		SELECT i.id::text, a.entity_id::text, a.display_name, COALESCE(a.email, ''), a.username
		FROM user_identity i
		JOIN account a ON a.entity_id = i.account_id
		WHERE i.identity_type = 'email' AND i.identifier = $1 AND a.status = 'active'`,
		email).Scan(&row.identityID, &row.account.ID, &row.account.DisplayName, &row.account.Email, &row.account.Username)
	if err == nil {
		return row, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return identityRow{}, err
	}
	err = tx.QueryRow(ctx, `
		SELECT entity_id::text, display_name, COALESCE(email, ''), username
		FROM account WHERE email = $1 AND status = 'active'`,
		email).Scan(&row.account.ID, &row.account.DisplayName, &row.account.Email, &row.account.Username)
	if err != nil {
		return identityRow{}, err
	}
	err = tx.QueryRow(ctx, `
		INSERT INTO user_identity (account_id, identity_type, identifier, is_verified)
		VALUES ($1::bigint, 'email', $2, false)
		ON CONFLICT (identity_type, identifier) DO NOTHING
		RETURNING id::text`, row.account.ID, email).Scan(&row.identityID)
	if errors.Is(err, pgx.ErrNoRows) {
		// Concurrent provision: re-read the identity row.
		err = tx.QueryRow(ctx, `
			SELECT id::text FROM user_identity WHERE identity_type = 'email' AND identifier = $1`,
			email).Scan(&row.identityID)
	}
	if err != nil {
		return identityRow{}, err
	}
	return row, nil
}

// markIdentityVerified records the email as verified after a successful OTP.
func markIdentityVerified(ctx context.Context, tx pgx.Tx, identityID string) error {
	_, err := tx.Exec(ctx, `
		UPDATE user_identity SET is_verified = TRUE, verified_at = NOW()
		WHERE id = $1::bigint AND is_verified = FALSE`, identityID)
	return err
}

func hasPlatformRole(ctx context.Context, tx pgx.Tx, accountID string) (bool, error) {
	var ok bool
	err := tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM role_assignment ra
			JOIN role r ON r.id = ra.role_id AND r.scope_type = 'platform'
			WHERE ra.account_id = $1::bigint
			  AND ra.membership_id IS NULL
			  AND ra.assigned_at <= NOW()
			  AND (ra.expires_at IS NULL OR ra.expires_at > NOW())
		)`, accountID).Scan(&ok)
	return ok, err
}

func hasMembership(ctx context.Context, tx pgx.Tx, accountID, networkID string) (bool, error) {
	var ok bool
	err := tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM membership m
			WHERE m.account_id = $1::bigint AND m.network_id = $2::bigint AND m.status = 'active'
		)`, accountID, networkID).Scan(&ok)
	return ok, err
}

// networkSlug is used to recognize the platform operator network, which hosts
// only the platform landing site; operator sessions use the platform scope.
func networkSlug(ctx context.Context, tx pgx.Tx, networkID string) (string, error) {
	var slug string
	err := tx.QueryRow(ctx, `SELECT slug FROM network WHERE entity_id = $1::bigint`, networkID).Scan(&slug)
	return slug, err
}

// beginAuthTx opens the trusted authentication transaction: tenant scope is set
// and the platform-admin flag permits the pre-authentication identity lookups.
func (s *Service) beginAuthTx(ctx context.Context, tenant tenancy.TenantContext) (pgx.Tx, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	// Pre-authentication: no account context exists yet.
	tenant.AccountID = ""
	if err := tenancy.SetTransactionContext(ctx, tx, tenant, true); err != nil {
		_ = tx.Rollback(ctx)
		return nil, err
	}
	return tx, nil
}

func (s *Service) RequestOTP(ctx context.Context, tenant tenancy.TenantContext, email, ip, userAgent string) (OTPRequestResult, error) {
	email = NormalizeEmail(email)
	if email == "" || !strings.Contains(email, "@") {
		return OTPRequestResult{}, ErrUnknownAccount
	}
	tx, err := s.beginAuthTx(ctx, tenant)
	if err != nil {
		return OTPRequestResult{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	identity, err := findIdentity(ctx, tx, email)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return OTPRequestResult{}, ErrUnknownAccount
		}
		return OTPRequestResult{}, err
	}
	platformAdmin, err := hasPlatformRole(ctx, tx, identity.account.ID)
	if err != nil {
		return OTPRequestResult{}, err
	}
	member, err := hasMembership(ctx, tx, identity.account.ID, tenant.NetworkID)
	if err != nil {
		return OTPRequestResult{}, err
	}
	if !platformAdmin && !member {
		return OTPRequestResult{}, ErrUnknownAccount
	}

	code, err := generateOTP()
	if err != nil {
		return OTPRequestResult{}, err
	}
	// One active challenge per identity: expire any previous unverified codes.
	if _, err := tx.Exec(ctx, `
		UPDATE auth_challenge SET expires_at = NOW()
		WHERE user_identity_id = $1::bigint AND challenge_type = 'email_otp'
		  AND verified_at IS NULL AND expires_at > NOW()`, identity.identityID); err != nil {
		return OTPRequestResult{}, err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO auth_challenge (user_identity_id, challenge_type, code_hash, expires_at)
		VALUES ($1::bigint, 'email_otp', $2, NOW() + $3::interval)`,
		identity.identityID, hashCode(code), otpTTL.String()); err != nil {
		return OTPRequestResult{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return OTPRequestResult{}, err
	}
	result := OTPRequestResult{Email: email, ExpiresIn: int(otpTTL.Seconds())}
	if s.devEcho {
		result.DevCode = code
	}
	return result, nil
}

func (s *Service) VerifyOTP(ctx context.Context, tenant tenancy.TenantContext, email, code, ip, userAgent string) (VerifyResult, error) {
	email = NormalizeEmail(email)
	code = strings.TrimSpace(code)
	if email == "" || code == "" {
		return VerifyResult{}, ErrInvalidCode
	}
	tx, err := s.beginAuthTx(ctx, tenant)
	if err != nil {
		return VerifyResult{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	identity, err := findIdentity(ctx, tx, email)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return VerifyResult{}, ErrUnknownAccount
		}
		return VerifyResult{}, err
	}

	var challengeID, storedHash string
	var attempts int
	err = tx.QueryRow(ctx, `
		SELECT id::text, code_hash, attempts FROM auth_challenge
		WHERE user_identity_id = $1::bigint AND challenge_type = 'email_otp'
		  AND verified_at IS NULL AND expires_at > NOW()
		ORDER BY id DESC LIMIT 1`, identity.identityID).Scan(&challengeID, &storedHash, &attempts)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return VerifyResult{}, ErrInvalidCode
		}
		return VerifyResult{}, err
	}
	if attempts >= otpMaxAttempts {
		return VerifyResult{}, ErrTooManyAttempts
	}
	if subtle.ConstantTimeCompare([]byte(hashCode(code)), []byte(storedHash)) != 1 {
		if _, err := tx.Exec(ctx, `UPDATE auth_challenge SET attempts = attempts + 1 WHERE id = $1::bigint`, challengeID); err != nil {
			return VerifyResult{}, err
		}
		_ = tx.Commit(ctx)
		return VerifyResult{}, ErrInvalidCode
	}
	if _, err := tx.Exec(ctx, `UPDATE auth_challenge SET verified_at = NOW() WHERE id = $1::bigint`, challengeID); err != nil {
		return VerifyResult{}, err
	}
	if err := markIdentityVerified(ctx, tx, identity.identityID); err != nil {
		return VerifyResult{}, err
	}

	platformAdmin, err := hasPlatformRole(ctx, tx, identity.account.ID)
	if err != nil {
		return VerifyResult{}, err
	}
	slug, err := networkSlug(ctx, tx, tenant.NetworkID)
	if err != nil {
		return VerifyResult{}, err
	}
	platformScope := platformAdmin && slug == "alumnicommons"
	if !platformScope {
		member, err := hasMembership(ctx, tx, identity.account.ID, tenant.NetworkID)
		if err != nil {
			return VerifyResult{}, err
		}
		if !member {
			return VerifyResult{}, ErrUnknownAccount
		}
	}

	tokenBytes := make([]byte, 32)
	if _, err := rand.Read(tokenBytes); err != nil {
		return VerifyResult{}, err
	}
	token := base64.RawURLEncoding.EncodeToString(tokenBytes)
	expiresAt := time.Now().Add(sessionTTL)

	if _, err := tx.Exec(ctx, `SELECT set_config('app.account_id', $1, true)`, identity.account.ID); err != nil {
		return VerifyResult{}, err
	}
	if platformScope {
		_, err = tx.Exec(ctx, `
			INSERT INTO auth_session
				(account_id, network_id, site_id, scope_type, access_token_hash, token_prefix, ip_address, user_agent, expires_at)
			VALUES ($1::bigint, NULL, NULL, 'platform', $2, $3, $4, $5, $6)`,
			identity.account.ID, authz.HashAccessToken(token), token[:8], ip, userAgent, expiresAt)
	} else {
		_, err = tx.Exec(ctx, `
			INSERT INTO auth_session
				(account_id, network_id, site_id, scope_type, access_token_hash, token_prefix, ip_address, user_agent, expires_at)
			VALUES ($1::bigint, $2::bigint, NULL, 'network', $3, $4, $5, $6, $7)`,
			identity.account.ID, tenant.NetworkID, authz.HashAccessToken(token), token[:8], ip, userAgent, expiresAt)
	}
	if err != nil {
		return VerifyResult{}, err
	}
	if _, err := tx.Exec(ctx, `UPDATE account SET last_login_at = NOW() WHERE entity_id = $1::bigint`, identity.account.ID); err != nil {
		return VerifyResult{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return VerifyResult{}, err
	}

	result := VerifyResult{
		Token:     token,
		Account:   identity.account,
		ExpiresAt: expiresAt,
	}
	if platformScope {
		result.Scope = "platform"
	} else {
		result.Scope = "network"
		result.NetworkID = tenant.NetworkID
	}
	return result, nil
}

func (s *Service) CurrentSession(ctx context.Context, tenant tenancy.TenantContext, token string) (SessionInfo, error) {
	principal, err := authz.NewDatabaseAuthenticator(s.pool).Authenticate(ctx, tenant, token)
	if err != nil {
		return SessionInfo{Authenticated: false}, nil
	}
	info := SessionInfo{Authenticated: true, Scope: string(principal.SessionScope), NetworkID: principal.SessionNetworkID}
	tx, err := s.beginAuthTx(ctx, tenant)
	if err != nil {
		return SessionInfo{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var account AccountInfo
	var expiresAt time.Time
	if err := tx.QueryRow(ctx, `
		SELECT a.entity_id::text, a.display_name, COALESCE(a.email, ''), a.username, s.expires_at
		FROM auth_session s JOIN account a ON a.entity_id = s.account_id
		WHERE s.id = $1::bigint`, principal.SessionID).Scan(
		&account.ID, &account.DisplayName, &account.Email, &account.Username, &expiresAt); err != nil {
		return SessionInfo{}, err
	}
	_ = tx.Commit(ctx)
	info.Account = &account
	info.ExpiresAt = &expiresAt
	return info, nil
}

func (s *Service) Logout(ctx context.Context, tenant tenancy.TenantContext, token string) error {
	tx, err := s.beginAuthTx(ctx, tenant)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	hash := authz.HashAccessToken(token)
	if _, err := tx.Exec(ctx, `SELECT set_config('app.access_token_hash', $1, true)`, hash); err != nil {
		return err
	}
	var sessionID, accountID string
	err = tx.QueryRow(ctx, `
		SELECT id::text, account_id::text FROM auth_session
		WHERE access_token_hash = $1 AND is_revoked = FALSE AND revoked_at IS NULL AND expires_at > NOW()`,
		hash).Scan(&sessionID, &accountID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		return err
	}
	if _, err := tx.Exec(ctx, `SELECT set_config('app.account_id', $1, true)`, accountID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE auth_session SET is_revoked = TRUE, revoked_at = NOW() WHERE id = $1::bigint`, sessionID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
