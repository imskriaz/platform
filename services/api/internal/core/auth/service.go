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
	authTimeout      = 5 * time.Second
)

var (
	ErrInvalidCredentials     = errors.New("invalid email or sign-in code")
	ErrTooManyAttempts        = errors.New("too many invalid attempts; request a new code")
	ErrOTPRequestThrottled    = errors.New("wait before requesting another sign-in code")
	ErrOTPRequestLimited      = errors.New("too many sign-in code requests; try again later")
	ErrOTPDeliveryUnavailable = errors.New("sign-in code delivery is not configured")
)

type Service struct {
	repository repository
	resolver   *tenancy.Resolver
	devEcho    bool
	otpPepper  []byte
}

func NewService(
	pool *pgxpool.Pool,
	resolver *tenancy.Resolver,
	devEcho bool,
	configuredPepper string,
) (*Service, error) {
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
	return &Service{
		repository: repository{pool: pool},
		resolver:   resolver,
		devEcho:    devEcho,
		otpPepper:  pepper,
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
	ctx, cancel := context.WithTimeout(ctx, authTimeout)
	defer cancel()
	email = NormalizeEmail(email)
	if !validEmail(email) {
		return OTPResult{}, ErrInvalidCredentials
	}
	if !s.devEcho {
		return OTPResult{}, ErrOTPDeliveryUnavailable
	}
	tx, err := s.repository.transactionWithAuthentication(ctx, tenant, true)
	if err != nil {
		return OTPResult{}, err
	}
	defer rollbackTransaction(tx)
	_, err = s.repository.userByEmail(ctx, tx, tenant, email)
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
	ctx, cancel := context.WithTimeout(ctx, authTimeout)
	defer cancel()
	email := NormalizeEmail(input.Email)
	code := strings.TrimSpace(input.Code)
	if !validEmail(email) || len(code) != 6 || (input.ClientType != ClientTypeWeb && input.ClientType != ClientTypeMobile) {
		return Session{}, ErrInvalidCredentials
	}
	tx, err := s.repository.transactionWithAuthentication(ctx, tenant, true)
	if err != nil {
		return Session{}, err
	}
	defer rollbackTransaction(tx)
	user, challengeID, expectedHash, expiresAt, attempts, maxAttempts, err :=
		s.repository.verifyState(ctx, tx, tenant, email)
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

func (s *Service) Session(ctx context.Context, tenant tenancy.TenantContext, token string) (Session, error) {
	ctx, cancel := context.WithTimeout(ctx, authTimeout)
	defer cancel()
	token = strings.TrimSpace(token)
	if !validOpaqueValue(token) {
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
	ctx, cancel := context.WithTimeout(ctx, authTimeout)
	defer cancel()
	token = strings.TrimSpace(token)
	if !validOpaqueValue(token) {
		return nil
	}
	return s.repository.revoke(ctx, tenant, HashToken(token))
}

func validEmail(value string) bool {
	if value == "" || len(value) > 254 || strings.Count(value, "@") != 1 || containsASCIIControl(value) {
		return false
	}
	at := strings.IndexByte(value, '@')
	return at > 0 && at < len(value)-1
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
