package auth

import (
	"context"
	"crypto/hmac"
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

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	otpTTL           = 10 * time.Minute
	otpMaxAttempts   = 5
	otpRequestWait   = time.Minute
	otpRequestLimit  = 5
	otpRequestWindow = time.Hour
	sessionTTL       = 7 * 24 * time.Hour
)

var (
	ErrInvalidCredentials     = errors.New("invalid email or sign-in code")
	ErrTooManyAttempts        = errors.New("too many invalid attempts; request a new code")
	ErrOTPRequestThrottled    = errors.New("wait before requesting another sign-in code")
	ErrOTPRequestLimited      = errors.New("too many sign-in code requests; try again later")
	ErrOTPDeliveryUnavailable = errors.New("sign-in code delivery is not configured")
)

type Service struct {
	repository          repository
	devEcho             bool
	otpPepper           []byte
	platformURLProvider platformURLProvider
}

type platformURLProvider interface {
	PlatformURL(context.Context) (string, error)
}

func NewService(pool *pgxpool.Pool, devEcho bool, configuredPepper string, provider platformURLProvider) (*Service, error) {
	pepper := []byte(configuredPepper)
	if len(pepper) < 32 {
		if !devEcho {
			return nil, errors.New("AUTH_OTP_PEPPER must contain at least 32 characters")
		}
		pepper = make([]byte, 32)
		if _, err := rand.Read(pepper); err != nil {
			return nil, fmt.Errorf("generate development OTP pepper: %w", err)
		}
	}
	if provider == nil {
		return nil, errors.New("platform URL provider is required")
	}
	return &Service{
		repository:          repository{pool: pool},
		devEcho:             devEcho,
		otpPepper:           pepper,
		platformURLProvider: provider,
	}, nil
}

func NormalizeEmail(value string) string {
	return strings.ToLower(strings.TrimSpace(value))
}

func HashToken(value string) string {
	digest := sha256.Sum256([]byte(value))
	return hex.EncodeToString(digest[:])
}

func (s *Service) hashOTP(value string) string {
	digest := hmac.New(sha256.New, s.otpPepper)
	_, _ = digest.Write([]byte(value))
	return hex.EncodeToString(digest.Sum(nil))
}

func (s *Service) RequestOTP(
	ctx context.Context,
	tenant tenancy.TenantContext,
	email string,
) (OTPResult, error) {
	email = NormalizeEmail(email)
	if email == "" || !strings.Contains(email, "@") {
		return OTPResult{}, ErrInvalidCredentials
	}
	if !s.devEcho {
		return OTPResult{}, ErrOTPDeliveryUnavailable
	}
	brokerOrigin, err := s.platformURLProvider.PlatformURL(ctx)
	if err != nil {
		return OTPResult{}, err
	}
	global := isBrokerTenant(tenant, brokerOrigin)
	tx, err := s.repository.transactionWithBroker(ctx, tenant, global)
	if err != nil {
		return OTPResult{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	_, err = s.repository.userByEmail(ctx, tx, tenant, email, global)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return OTPResult{Email: email, ExpiresIn: int(otpTTL.Seconds())}, nil
		}
		return OTPResult{}, err
	}
	code, err := generateOTP()
	if err != nil {
		return OTPResult{}, err
	}
	if err := s.repository.storeOTP(ctx, tx, tenant, email, s.hashOTP(code), time.Now().UTC().Add(otpTTL)); err != nil {
		return OTPResult{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return OTPResult{}, err
	}
	result := OTPResult{Email: email, ExpiresIn: int(otpTTL.Seconds())}
	if s.devEcho {
		result.DevCode = code
	}
	return result, nil
}

func (s *Service) VerifyOTP(
	ctx context.Context,
	tenant tenancy.TenantContext,
	input OTPVerify,
) (Session, error) {
	email := NormalizeEmail(input.Email)
	code := strings.TrimSpace(input.Code)
	if email == "" || len(code) != 6 || (input.ClientType != ClientTypeWeb && input.ClientType != ClientTypeMobile) {
		return Session{}, ErrInvalidCredentials
	}
	brokerOrigin, err := s.platformURLProvider.PlatformURL(ctx)
	if err != nil {
		return Session{}, err
	}
	global := isBrokerTenant(tenant, brokerOrigin)
	tx, err := s.repository.transactionWithBroker(ctx, tenant, global)
	if err != nil {
		return Session{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	user, challengeID, expectedHash, expiresAt, attempts, maxAttempts, err :=
		s.repository.verifyState(ctx, tx, tenant, email, global)
	if err != nil {
		return Session{}, ErrInvalidCredentials
	}
	if attempts >= maxAttempts {
		return Session{}, ErrTooManyAttempts
	}
	actualHash := s.hashOTP(code)
	valid := expiresAt.After(time.Now().UTC()) && expectedHash != "" &&
		subtle.ConstantTimeCompare([]byte(actualHash), []byte(expectedHash)) == 1
	if !valid {
		if err := s.repository.recordFailedAttempt(ctx, tx, challengeID); err != nil {
			return Session{}, err
		}
		if err := tx.Commit(ctx); err != nil {
			return Session{}, err
		}
		return Session{}, ErrInvalidCredentials
	}
	if err := s.repository.consumeOTP(ctx, tx, challengeID); err != nil {
		return Session{}, err
	}
	token, err := generateToken()
	if err != nil {
		return Session{}, err
	}
	sessionExpires := time.Now().UTC().Add(sessionTTL)
	if err := s.repository.createSession(ctx, tx, user.ID, HashToken(token), input.ClientType, sessionExpires); err != nil {
		return Session{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return Session{}, err
	}
	return Session{Authenticated: true, AccessToken: token, User: &user, ExpiresAt: &sessionExpires}, nil
}

func isBrokerTenant(tenant tenancy.TenantContext, brokerOrigin string) bool {
	return tenant.PathPrefix == "/" && tenant.Hostname == originHostname(brokerOrigin)
}

func (s *Service) Session(ctx context.Context, tenant tenancy.TenantContext, token string) (Session, error) {
	if strings.TrimSpace(token) == "" {
		return Session{Authenticated: false}, nil
	}
	user, expiresAt, err := s.repository.sessionByHash(ctx, tenant, HashToken(token))
	if errors.Is(err, pgx.ErrNoRows) {
		return Session{Authenticated: false}, nil
	}
	if err != nil {
		return Session{}, err
	}
	return Session{Authenticated: true, User: &user, ExpiresAt: &expiresAt}, nil
}

func (s *Service) Logout(ctx context.Context, tenant tenancy.TenantContext, token string) error {
	if strings.TrimSpace(token) == "" {
		return nil
	}
	return s.repository.revoke(ctx, tenant, HashToken(token))
}

func generateOTP() (string, error) {
	value, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%06d", value.Int64()), nil
}

func generateToken() (string, error) {
	value := make([]byte, 32)
	if _, err := rand.Read(value); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(value), nil
}
