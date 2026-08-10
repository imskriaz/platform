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
	"net/url"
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
	ssoTicketTTL   = 60 * time.Second
)

var (
	ErrUnknownAccount   = errors.New("no active account exists for this email")
	ErrInvalidCode      = errors.New("the sign-in code is invalid or expired")
	ErrTooManyAttempts  = errors.New("too many invalid attempts; request a new code")
	ErrInvalidSSOTarget = errors.New("the SSO destination is not an active Site origin")
	ErrInvalidSSOTicket = errors.New("the SSO ticket is invalid, expired, or already used")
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
	ExpiresAt time.Time   `json:"expires_at"`
}

type SessionInfo struct {
	Authenticated bool         `json:"authenticated"`
	Account       *AccountInfo `json:"account,omitempty"`
	Scope         string       `json:"scope,omitempty"`
	ExpiresAt     *time.Time   `json:"expires_at,omitempty"`
}

type SSOTicketResult struct {
	Ticket    string    `json:"ticket"`
	ExpiresAt time.Time `json:"expires_at"`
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

func generateToken() (string, error) {
	value := make([]byte, 32)
	if _, err := rand.Read(value); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(value), nil
}

// findIdentity resolves an email to its active account via user_identity.
// When the account's canonical email has no identity row yet (older seeds),
// the row is provisioned unverified; a successful OTP verification marks it.
// Runs inside a platform-admin transaction: this is the pre-authentication lookup.
func findIdentity(ctx context.Context, tx pgx.Tx, email string) (identityRow, error) {
	var row identityRow
	err := tx.QueryRow(ctx, `
		SELECT i.id::text, a.entity_id::text, a.display_name, COALESCE(a.email, ''), COALESCE(a.username, '')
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
		SELECT entity_id::text, display_name, COALESCE(email, ''), COALESCE(username, '')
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

	token, err := generateToken()
	if err != nil {
		return VerifyResult{}, err
	}
	expiresAt := time.Now().Add(sessionTTL)

	if _, err := tx.Exec(ctx, `SELECT set_config('app.account_id', $1, true)`, identity.account.ID); err != nil {
		return VerifyResult{}, err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO auth_session
			(account_id, network_id, site_id, scope_type, access_token_hash, token_prefix, ip_address, user_agent, expires_at)
		VALUES ($1::bigint, NULL, NULL, 'account', $2, $3, $4, $5, $6)`,
		identity.account.ID, authz.HashAccessToken(token), token[:8], ip, userAgent, expiresAt)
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
		Scope:     "account",
		ExpiresAt: expiresAt,
	}
	return result, nil
}

func (s *Service) IssueSSOTicket(ctx context.Context, tenant tenancy.TenantContext, accountID, targetOrigin string) (SSOTicketResult, error) {
	target, err := url.Parse(strings.TrimSpace(targetOrigin))
	if err != nil || target.Host == "" || target.User != nil || target.Port() != "" || (target.Scheme != "https" && target.Scheme != "http") ||
		target.Path != "" && target.Path != "/" || target.RawQuery != "" || target.Fragment != "" {
		return SSOTicketResult{}, ErrInvalidSSOTarget
	}
	host := tenancy.NormalizeHost(target.Hostname())
	if target.Scheme == "http" && host != "localhost" && host != "127.0.0.1" {
		return SSOTicketResult{}, ErrInvalidSSOTarget
	}
	active, err := tenancy.ActiveSiteHostname(ctx, s.pool, host)
	if err != nil {
		return SSOTicketResult{}, err
	}
	if !active {
		return SSOTicketResult{}, ErrInvalidSSOTarget
	}
	parsedAccountID := strings.TrimSpace(accountID)
	if parsedAccountID == "" {
		return SSOTicketResult{}, ErrInvalidSSOTarget
	}
	ticket, err := generateToken()
	if err != nil {
		return SSOTicketResult{}, err
	}
	expiresAt := time.Now().Add(ssoTicketTTL)
	tx, err := s.beginAuthTx(ctx, tenant)
	if err != nil {
		return SSOTicketResult{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `
		INSERT INTO auth_sso_ticket (account_id, token_hash, target_hostname, expires_at)
		VALUES ($1::bigint, $2, $3, $4)`, parsedAccountID, authz.HashAccessToken(ticket), host, expiresAt); err != nil {
		return SSOTicketResult{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return SSOTicketResult{}, err
	}
	return SSOTicketResult{Ticket: ticket, ExpiresAt: expiresAt}, nil
}

func (s *Service) ExchangeSSOTicket(ctx context.Context, tenant tenancy.TenantContext, ticket, ip, userAgent string) (VerifyResult, error) {
	ticket = strings.TrimSpace(ticket)
	if _, present, err := authz.ParseBearerHeader("Bearer " + ticket); err != nil || !present {
		return VerifyResult{}, ErrInvalidSSOTicket
	}
	tx, err := s.beginAuthTx(ctx, tenant)
	if err != nil {
		return VerifyResult{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var ticketID, accountID string
	err = tx.QueryRow(ctx, `
		SELECT id::text, account_id::text
		FROM auth_sso_ticket
		WHERE token_hash = $1
		  AND target_hostname = $2
		  AND consumed_at IS NULL
		  AND expires_at > NOW()
		FOR UPDATE`, authz.HashAccessToken(ticket), tenancy.NormalizeHost(tenant.Domain)).Scan(&ticketID, &accountID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return VerifyResult{}, ErrInvalidSSOTicket
		}
		return VerifyResult{}, err
	}
	if _, err := tx.Exec(ctx, `UPDATE auth_sso_ticket SET consumed_at = NOW() WHERE id = $1::bigint`, ticketID); err != nil {
		return VerifyResult{}, err
	}
	var account AccountInfo
	if err := tx.QueryRow(ctx, `
		SELECT entity_id::text, display_name, COALESCE(email, ''), COALESCE(username, '')
		FROM account WHERE entity_id = $1::bigint AND status = 'active'`, accountID).Scan(
		&account.ID, &account.DisplayName, &account.Email, &account.Username,
	); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return VerifyResult{}, ErrInvalidSSOTicket
		}
		return VerifyResult{}, err
	}
	sessionToken, err := generateToken()
	if err != nil {
		return VerifyResult{}, err
	}
	expiresAt := time.Now().Add(sessionTTL)
	if _, err := tx.Exec(ctx, `
		INSERT INTO auth_session
			(account_id, network_id, site_id, scope_type, access_token_hash, token_prefix, ip_address, user_agent, expires_at)
		VALUES ($1::bigint, NULL, NULL, 'account', $2, $3, $4, $5, $6)`,
		accountID, authz.HashAccessToken(sessionToken), sessionToken[:8], ip, userAgent, expiresAt); err != nil {
		return VerifyResult{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return VerifyResult{}, err
	}
	return VerifyResult{Token: sessionToken, Account: account, Scope: "account", ExpiresAt: expiresAt}, nil
}

func (s *Service) CurrentSession(ctx context.Context, tenant tenancy.TenantContext, token string) (SessionInfo, error) {
	principal, err := authz.NewDatabaseAuthenticator(s.pool).Authenticate(ctx, tenant, token)
	if err != nil {
		return SessionInfo{Authenticated: false}, nil
	}
	info := SessionInfo{Authenticated: true, Scope: string(principal.SessionScope)}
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
