package auth

import (
	"context"
	"crypto/subtle"
	"errors"
	"net/url"
	"strings"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5"
)

type browserStart struct {
	Result     BrowserStartResult
	FlowCookie string
	ExpiresAt  time.Time
}

type browserAuthorization struct {
	Result BrowserAuthorizeResult
}

type browserExchange struct {
	Result       BrowserExchangeResult
	SessionToken string
	ExpiresAt    time.Time
}

func (s *Service) StartBrowserFlow(
	ctx context.Context,
	tenant tenancy.TenantContext,
	requestOrigin string,
	sessionToken string,
	input BrowserStartInput,
) (browserStart, error) {
	ctx, cancel := context.WithTimeout(ctx, authTimeout)
	defer cancel()
	origin, err := normalizeOrigin(requestOrigin)
	if err != nil || origin != requestOrigin {
		return browserStart{}, ErrInvalidBrowserFlow
	}
	returnPath, err := safeLocalReturnPath(input.ReturnPath)
	if err != nil {
		return browserStart{}, err
	}
	targetURL, targetOrigin, targetPath, err := normalizeTargetURL(tenant.URL)
	if err != nil || targetOrigin != origin || targetPath != tenant.PathPrefix ||
		targetURL != tenant.URL {
		return browserStart{}, ErrInvalidBrowserFlow
	}
	sourceURL, sourceOrigin, sourcePath, err := normalizeTargetURL(input.SourceURL)
	if err != nil || sourceURL == targetURL {
		return browserStart{}, ErrInvalidBrowserFlow
	}
	source, err := s.resolver.ResolveByURL(ctx, sourceOrigin, sourcePath)
	if err != nil || source.URL != sourceURL || source.Origin != sourceOrigin ||
		source.PathPrefix != sourcePath {
		return browserStart{}, ErrInvalidBrowserFlow
	}
	session, err := s.Session(ctx, tenant, sessionToken)
	if err != nil {
		return browserStart{}, err
	}
	if session.Authenticated {
		return browserStart{Result: BrowserStartResult{Authenticated: true}}, nil
	}
	state, err := generateToken()
	if err != nil {
		return browserStart{}, err
	}
	verifier, err := generateToken()
	if err != nil {
		return browserStart{}, err
	}
	expiresAt := time.Now().UTC().Add(browserFlowTTL)
	flow := browserFlow{
		Version:      1,
		ExpiresAt:    expiresAt.Unix(),
		State:        state,
		Verifier:     verifier,
		ReturnPath:   returnPath,
		SourceURL:    sourceURL,
		TargetURL:    targetURL,
		TargetOrigin: targetOrigin,
		NetworkID:    tenant.NetworkID,
		SiteID:       tenant.SiteID,
	}
	flowCookie, err := signBrowserFlow(flow, s.otpPepper)
	if err != nil {
		return browserStart{}, err
	}
	authorizationURL, err := url.Parse(sourceOrigin + sitePath(sourcePath, browserLoginPath))
	if err != nil {
		return browserStart{}, err
	}
	query := authorizationURL.Query()
	query.Set("target_url", targetURL)
	query.Set("state", state)
	query.Set("code_challenge", pkceChallenge(verifier))
	query.Set("handoff", "authorize")
	authorizationURL.RawQuery = query.Encode()
	return browserStart{
		Result: BrowserStartResult{
			Authenticated:    false,
			AuthorizationURL: authorizationURL.String(),
		},
		FlowCookie: flowCookie,
		ExpiresAt:  expiresAt,
	}, nil
}

func (s *Service) AuthorizeBrowserFlow(
	ctx context.Context,
	source tenancy.TenantContext,
	sessionToken string,
	input BrowserAuthorizeInput,
) (browserAuthorization, error) {
	ctx, cancel := context.WithTimeout(ctx, authTimeout)
	defer cancel()
	if !source.Valid() || !validOpaqueValue(input.State) || !validOpaqueValue(input.CodeChallenge) {
		return browserAuthorization{}, ErrInvalidBrowserFlow
	}
	targetURL, targetOrigin, targetPath, err := normalizeTargetURL(input.TargetURL)
	if err != nil {
		return browserAuthorization{}, err
	}
	target, err := s.resolver.ResolveByURL(ctx, targetOrigin, targetPath)
	if err != nil || target.URL != targetURL || target.Origin != targetOrigin ||
		target.PathPrefix != targetPath {
		return browserAuthorization{}, ErrInvalidBrowserFlow
	}
	if target.URL == source.URL {
		return browserAuthorization{}, ErrInvalidBrowserFlow
	}

	sessionToken = strings.TrimSpace(sessionToken)
	if !validOpaqueValue(sessionToken) {
		return browserAuthorization{}, ErrBrowserAuthenticationRequired
	}
	user, _, err := s.repository.sessionByHash(ctx, source, HashToken(sessionToken))
	if errors.Is(err, pgx.ErrNoRows) {
		return browserAuthorization{}, ErrBrowserAuthenticationRequired
	}
	if err != nil {
		return browserAuthorization{}, err
	}
	secret, err := generateToken()
	if err != nil {
		return browserAuthorization{}, err
	}
	expiresAt := time.Now().UTC().Add(browserHandoffTTL)
	handoffID, err := s.repository.createBrowserHandoff(
		ctx,
		target,
		user.ID,
		target.Origin,
		s.hashOTP(secret),
		input.CodeChallenge,
		expiresAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return browserAuthorization{}, ErrBrowserAccessDenied
	}
	if err != nil {
		return browserAuthorization{}, err
	}
	callbackURL, err := url.Parse(targetOrigin + sitePath(targetPath, browserLoginPath))
	if err != nil {
		return browserAuthorization{}, err
	}
	query := callbackURL.Query()
	query.Set("code", handoffID+"."+secret)
	query.Set("state", input.State)
	query.Set("handoff", "exchange")
	callbackURL.RawQuery = query.Encode()
	return browserAuthorization{Result: BrowserAuthorizeResult{RedirectURL: callbackURL.String()}}, nil
}

func (s *Service) ExchangeBrowserFlow(
	ctx context.Context,
	target tenancy.TenantContext,
	requestOrigin string,
	flowCookie string,
	input BrowserExchangeInput,
) (browserExchange, error) {
	ctx, cancel := context.WithTimeout(ctx, authTimeout)
	defer cancel()
	now := time.Now().UTC()
	flow, err := verifyBrowserFlow(flowCookie, s.otpPepper, now)
	if err != nil || !constantTimeEqual(flow.State, input.State) {
		return browserExchange{}, ErrInvalidBrowserFlow
	}
	origin, err := normalizeOrigin(requestOrigin)
	if err != nil || origin != flow.TargetOrigin ||
		flow.NetworkID != target.NetworkID || flow.SiteID != target.SiteID ||
		target.Origin != origin || target.URL != flow.TargetURL || target.PathPrefix != targetURLPath(flow.TargetURL) {
		return browserExchange{}, ErrInvalidBrowserFlow
	}
	handoffID, secret, err := parseHandoffCode(input.Code)
	if err != nil {
		return browserExchange{}, err
	}
	tx, err := s.repository.transactionWithAuthentication(ctx, target, true)
	if err != nil {
		return browserExchange{}, err
	}
	defer rollbackTransaction(tx)
	handoff, err := s.repository.lockBrowserHandoff(ctx, tx, target, handoffID, target.Origin)
	if errors.Is(err, pgx.ErrNoRows) {
		return browserExchange{}, ErrInvalidBrowserFlow
	}
	if err != nil {
		return browserExchange{}, err
	}
	now = time.Now().UTC()
	valid := handoff.Attempts < handoff.MaxAttempts && handoff.ExpiresAt.After(now) &&
		constantTimeEqual(handoff.CodeHash, s.hashOTP(secret)) &&
		constantTimeEqual(handoff.CodeChallenge, pkceChallenge(flow.Verifier))
	if !valid {
		if err := recordBrowserHandoffFailure(ctx, tx, handoff.ID); err != nil {
			return browserExchange{}, err
		}
		if err := tx.Commit(ctx); err != nil {
			return browserExchange{}, err
		}
		return browserExchange{}, ErrInvalidBrowserFlow
	}
	if _, err := browserTargetUser(ctx, tx, target.NetworkID, handoff.UserID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			if failureErr := recordBrowserHandoffFailure(ctx, tx, handoff.ID); failureErr != nil {
				return browserExchange{}, failureErr
			}
			if commitErr := tx.Commit(ctx); commitErr != nil {
				return browserExchange{}, commitErr
			}
			return browserExchange{}, ErrBrowserAccessDenied
		}
		return browserExchange{}, err
	}
	if err := consumeBrowserHandoff(ctx, tx, handoff.ID); err != nil {
		return browserExchange{}, err
	}
	sessionToken, err := generateToken()
	if err != nil {
		return browserExchange{}, err
	}
	sessionExpiresAt := now.Add(sessionTTL)
	if err := s.repository.createSession(
		ctx,
		tx,
		handoff.UserID,
		HashToken(sessionToken),
		ClientTypeWeb,
		sessionExpiresAt,
	); err != nil {
		return browserExchange{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return browserExchange{}, err
	}
	return browserExchange{
		Result:       BrowserExchangeResult{ReturnPath: flow.ReturnPath},
		SessionToken: sessionToken,
		ExpiresAt:    sessionExpiresAt,
	}, nil
}

func constantTimeEqual(left, right string) bool {
	return len(left) == len(right) && subtle.ConstantTimeCompare([]byte(left), []byte(right)) == 1
}

func targetURLPath(targetURL string) string {
	parsed, err := tenancy.ParseAbsoluteSiteURL(targetURL)
	if err != nil {
		return ""
	}
	return parsed.PathPrefix
}
