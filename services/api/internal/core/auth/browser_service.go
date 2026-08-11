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
	RedirectURL string
}

type browserExchange struct {
	Result       BrowserExchangeResult
	SessionToken string
	ExpiresAt    time.Time
}

func (s *Service) BrowserConfig(ctx context.Context, tenant tenancy.TenantContext) (BrowserAuthConfig, error) {
	brokerOrigin, err := s.platformURLProvider.PlatformURL(ctx)
	if err != nil {
		return BrowserAuthConfig{}, err
	}
	return BrowserAuthConfig{
		BrokerOrigin: brokerOrigin,
		IsBroker:     isBrokerTenant(tenant, brokerOrigin),
	}, nil
}

func (s *Service) StartBrowserFlow(
	ctx context.Context,
	tenant tenancy.TenantContext,
	requestOrigin string,
	input BrowserStartInput,
) (browserStart, error) {
	origin, err := normalizeOrigin(requestOrigin)
	if err != nil || origin != requestOrigin {
		return browserStart{}, ErrInvalidBrowserFlow
	}
	returnPath, err := safeLocalReturnPath(input.ReturnPath)
	if err != nil {
		return browserStart{}, err
	}
	targetURL, targetOrigin, targetPath, err := normalizeTargetURL(origin + tenant.PathPrefix)
	if err != nil || targetOrigin != origin || targetPath != tenant.PathPrefix {
		return browserStart{}, ErrInvalidBrowserFlow
	}
	brokerOrigin, err := s.platformURLProvider.PlatformURL(ctx)
	if err != nil {
		return browserStart{}, err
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
		TargetURL:    targetURL,
		TargetOrigin: targetOrigin,
		NetworkID:    tenant.NetworkID,
		SiteID:       tenant.SiteID,
	}
	flowCookie, err := signBrowserFlow(flow, s.otpPepper)
	if err != nil {
		return browserStart{}, err
	}
	authorizationURL, err := url.Parse(brokerOrigin + "/api/v1/auth/browser/authorize")
	if err != nil {
		return browserStart{}, err
	}
	query := authorizationURL.Query()
	query.Set("target_url", targetURL)
	query.Set("state", state)
	query.Set("code_challenge", pkceChallenge(verifier))
	authorizationURL.RawQuery = query.Encode()
	return browserStart{
		Result:     BrowserStartResult{AuthorizationURL: authorizationURL.String()},
		FlowCookie: flowCookie,
		ExpiresAt:  expiresAt,
	}, nil
}

func (s *Service) AuthorizeBrowserFlow(
	ctx context.Context,
	brokerTenant tenancy.TenantContext,
	sessionToken string,
	targetURLValue string,
	state string,
	codeChallenge string,
) (browserAuthorization, error) {
	brokerOrigin, err := s.platformURLProvider.PlatformURL(ctx)
	if err != nil {
		return browserAuthorization{}, err
	}
	if !isBrokerTenant(brokerTenant, brokerOrigin) ||
		!validFlowValue(state) || !validFlowValue(codeChallenge) {
		return browserAuthorization{}, ErrInvalidBrowserFlow
	}
	targetURL, targetOrigin, targetPath, err := normalizeTargetURL(targetURLValue)
	if err != nil {
		return browserAuthorization{}, err
	}
	parsedTarget, err := url.Parse(targetURL)
	if err != nil {
		return browserAuthorization{}, ErrInvalidBrowserFlow
	}
	target, err := tenancy.ResolveByAddress(ctx, s.repository.pool, parsedTarget.Hostname(), targetPath)
	if err != nil || target.PathPrefix != targetPath || target.Hostname != strings.ToLower(parsedTarget.Hostname()) {
		return browserAuthorization{}, ErrInvalidBrowserFlow
	}

	if strings.TrimSpace(sessionToken) == "" {
		return browserAuthorization{RedirectURL: brokerLoginURL(brokerOrigin, targetURL, state, codeChallenge)}, nil
	}
	user, authenticated, err := s.repository.globalSession(ctx, brokerTenant, HashToken(sessionToken))
	if err != nil {
		return browserAuthorization{}, err
	}
	if !authenticated {
		return browserAuthorization{RedirectURL: brokerLoginURL(brokerOrigin, targetURL, state, codeChallenge)}, nil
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
		target.Hostname,
		s.hashOTP(secret),
		codeChallenge,
		expiresAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return browserAuthorization{}, ErrBrowserAccessDenied
	}
	if err != nil {
		return browserAuthorization{}, err
	}
	callbackURL, err := url.Parse(targetOrigin + sitePath(targetPath, browserCallbackPath))
	if err != nil {
		return browserAuthorization{}, err
	}
	query := callbackURL.Query()
	query.Set("code", handoffID+"."+secret)
	query.Set("state", state)
	callbackURL.RawQuery = query.Encode()
	return browserAuthorization{RedirectURL: callbackURL.String()}, nil
}

func brokerLoginURL(brokerOrigin, targetURL, state, codeChallenge string) string {
	authorizeQuery := url.Values{}
	authorizeQuery.Set("target_url", targetURL)
	authorizeQuery.Set("state", state)
	authorizeQuery.Set("code_challenge", codeChallenge)
	next := "/api/v1/auth/browser/authorize?" + authorizeQuery.Encode()
	loginQuery := url.Values{}
	loginQuery.Set("next", next)
	return brokerOrigin + "/login?" + loginQuery.Encode()
}

func (s *Service) ExchangeBrowserFlow(
	ctx context.Context,
	target tenancy.TenantContext,
	requestOrigin string,
	flowCookie string,
	input BrowserExchangeInput,
) (browserExchange, error) {
	now := time.Now().UTC()
	flow, err := verifyBrowserFlow(flowCookie, s.otpPepper, now)
	if err != nil || !constantTimeEqual(flow.State, input.State) {
		return browserExchange{}, ErrInvalidBrowserFlow
	}
	origin, err := normalizeOrigin(requestOrigin)
	if err != nil || origin != flow.TargetOrigin ||
		flow.NetworkID != target.NetworkID || flow.SiteID != target.SiteID ||
		target.Hostname != originHostname(origin) || target.PathPrefix != targetURLPath(flow.TargetURL) {
		return browserExchange{}, ErrInvalidBrowserFlow
	}
	handoffID, secret, err := parseHandoffCode(input.Code)
	if err != nil {
		return browserExchange{}, err
	}
	tx, err := s.repository.transaction(ctx, target)
	if err != nil {
		return browserExchange{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	handoff, err := s.repository.lockBrowserHandoff(ctx, tx, target, handoffID, target.Hostname)
	if errors.Is(err, pgx.ErrNoRows) {
		return browserExchange{}, ErrInvalidBrowserFlow
	}
	if err != nil {
		return browserExchange{}, err
	}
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

func originHostname(origin string) string {
	parsed, _ := url.Parse(origin)
	return strings.ToLower(parsed.Hostname())
}

func targetURLPath(targetURL string) string {
	parsed, _ := url.Parse(targetURL)
	return normalizeSiteBasePath(parsed.EscapedPath())
}
