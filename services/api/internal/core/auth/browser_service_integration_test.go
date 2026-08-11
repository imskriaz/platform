package auth

import (
	"context"
	"errors"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5/pgxpool"
)

type staticPlatformURL string

func (value staticPlatformURL) PlatformURL(context.Context) (string, error) {
	return string(value), nil
}

func TestBrowserHandoffSecurityContract(t *testing.T) {
	pool := authTestPool(t)
	service, err := NewService(
		pool,
		true,
		"0123456789abcdef0123456789abcdef",
		staticPlatformURL("http://localhost"),
	)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	broker := tenancy.TenantContext{
		NetworkID: "3", SiteID: "31", Hostname: "localhost", PathPrefix: "/", Scope: "site",
	}
	ateb := tenancy.TenantContext{
		NetworkID: "2", SiteID: "21", Hostname: "myn.atebd.com", PathPrefix: "/", Scope: "site",
	}
	tecnaa := tenancy.TenantContext{
		NetworkID: "1", SiteID: "11", Hostname: "myn.tecnaa.org", PathPrefix: "/", Scope: "site",
	}
	atebBrokerToken := createTestSession(t, service, broker, "121")
	tecnaaBrokerToken := createTestSession(t, service, broker, "111")
	createdSessionTokens := []string{atebBrokerToken, tecnaaBrokerToken}
	t.Cleanup(func() {
		cleanupBrowserTestRows(t, service, broker, []string{"111", "121"}, createdSessionTokens)
	})

	start, err := service.StartBrowserFlow(
		ctx,
		ateb,
		"https://myn.atebd.com",
		BrowserStartInput{ReturnPath: "/admin"},
	)
	if err != nil {
		t.Fatal(err)
	}
	authorizationURL := mustURL(t, start.Result.AuthorizationURL)
	targetURL := authorizationURL.Query().Get("target_url")
	state := authorizationURL.Query().Get("state")
	challenge := authorizationURL.Query().Get("code_challenge")
	if targetURL != "https://myn.atebd.com/" || !validFlowValue(state) || !validFlowValue(challenge) {
		t.Fatalf(
			"start binding target=%q state_valid=%t challenge_valid=%t",
			targetURL,
			validFlowValue(state),
			validFlowValue(challenge),
		)
	}
	resolvedTarget, err := tenancy.ResolveByAddress(ctx, pool, "myn.atebd.com", "/")
	if err != nil || resolvedTarget.NetworkID != "2" || resolvedTarget.SiteID != "21" {
		t.Fatalf("resolve ATEB target = %+v, %v", resolvedTarget, err)
	}

	withoutSession, err := service.AuthorizeBrowserFlow(
		ctx, broker, "", targetURL, state, challenge,
	)
	if err != nil {
		t.Fatal(err)
	}
	loginURL := mustURL(t, withoutSession.RedirectURL)
	if loginURL.Scheme != "http" || loginURL.Host != "localhost" || loginURL.Path != "/login" {
		t.Fatalf("broker login redirect = %s", withoutSession.RedirectURL)
	}
	next := loginURL.Query().Get("next")
	if !strings.HasPrefix(next, "/api/v1/auth/browser/authorize?") || strings.HasPrefix(next, "//") {
		t.Fatalf("broker login next is not a safe relative authorize path: %q", next)
	}

	_, err = service.AuthorizeBrowserFlow(
		ctx,
		broker,
		tecnaaBrokerToken,
		targetURL,
		state,
		challenge,
	)
	if !errors.Is(err, ErrBrowserAccessDenied) {
		t.Fatalf("unauthorized target error = %v, want ErrBrowserAccessDenied", err)
	}
	_, err = service.AuthorizeBrowserFlow(
		ctx,
		broker,
		atebBrokerToken,
		"https://unknown.invalid/",
		state,
		challenge,
	)
	if !errors.Is(err, ErrInvalidBrowserFlow) {
		t.Fatalf("unknown target error = %v, want ErrInvalidBrowserFlow", err)
	}

	authorization, err := service.AuthorizeBrowserFlow(
		ctx, broker, atebBrokerToken, targetURL, state, challenge,
	)
	if err != nil {
		t.Fatal(err)
	}
	callback := mustURL(t, authorization.RedirectURL)
	if callback.Scheme != "https" || callback.Host != "myn.atebd.com" || callback.Path != browserCallbackPath {
		t.Fatalf("target callback redirect = %s", authorization.RedirectURL)
	}
	code := callback.Query().Get("code")

	wrongState := strings.Repeat("C", 43)
	_, err = service.ExchangeBrowserFlow(
		ctx,
		ateb,
		"https://myn.atebd.com",
		start.FlowCookie,
		BrowserExchangeInput{Code: code, State: wrongState},
	)
	if !errors.Is(err, ErrInvalidBrowserFlow) {
		t.Fatalf("wrong state error = %v, want ErrInvalidBrowserFlow", err)
	}
	_, err = service.ExchangeBrowserFlow(
		ctx,
		tecnaa,
		"https://myn.tecnaa.org",
		start.FlowCookie,
		BrowserExchangeInput{Code: code, State: state},
	)
	if !errors.Is(err, ErrInvalidBrowserFlow) {
		t.Fatalf("wrong target error = %v, want ErrInvalidBrowserFlow", err)
	}

	flow, err := verifyBrowserFlow(start.FlowCookie, service.otpPepper, time.Now().UTC())
	if err != nil {
		t.Fatal(err)
	}
	flow.Verifier = strings.Repeat("D", 43)
	wrongVerifierCookie, err := signBrowserFlow(flow, service.otpPepper)
	if err != nil {
		t.Fatal(err)
	}
	_, err = service.ExchangeBrowserFlow(
		ctx,
		ateb,
		"https://myn.atebd.com",
		wrongVerifierCookie,
		BrowserExchangeInput{Code: code, State: state},
	)
	if !errors.Is(err, ErrInvalidBrowserFlow) {
		t.Fatalf("wrong verifier error = %v, want ErrInvalidBrowserFlow", err)
	}
	_, err = service.ExchangeBrowserFlow(
		ctx,
		ateb,
		"https://myn.atebd.com",
		start.FlowCookie,
		BrowserExchangeInput{Code: code, State: state},
	)
	if !errors.Is(err, ErrInvalidBrowserFlow) {
		t.Fatalf("exhausted one-attempt handoff error = %v, want ErrInvalidBrowserFlow", err)
	}

	expiredStart, expiredState, expiredCode := createAuthorizedTestHandoff(
		t, service, ctx, broker, ateb, atebBrokerToken,
	)
	expiredID, _, err := parseHandoffCode(expiredCode)
	if err != nil {
		t.Fatal(err)
	}
	expireBrowserHandoff(t, service, broker, expiredID)
	_, err = service.ExchangeBrowserFlow(
		ctx,
		ateb,
		"https://myn.atebd.com",
		expiredStart.FlowCookie,
		BrowserExchangeInput{Code: expiredCode, State: expiredState},
	)
	if !errors.Is(err, ErrInvalidBrowserFlow) {
		t.Fatalf("expired handoff error = %v, want ErrInvalidBrowserFlow", err)
	}

	successStart, successState, successCode := createAuthorizedTestHandoff(
		t, service, ctx, broker, ateb, atebBrokerToken,
	)
	exchanged, err := service.ExchangeBrowserFlow(
		ctx,
		ateb,
		"https://myn.atebd.com",
		successStart.FlowCookie,
		BrowserExchangeInput{Code: successCode, State: successState},
	)
	if err != nil {
		t.Fatal(err)
	}
	createdSessionTokens = append(createdSessionTokens, exchanged.SessionToken)
	if exchanged.Result.ReturnPath != "/admin" || exchanged.SessionToken == "" {
		t.Fatalf("exchange result = %+v", exchanged)
	}
	_, err = service.ExchangeBrowserFlow(
		ctx,
		ateb,
		"https://myn.atebd.com",
		successStart.FlowCookie,
		BrowserExchangeInput{Code: successCode, State: successState},
	)
	if !errors.Is(err, ErrInvalidBrowserFlow) {
		t.Fatalf("replay error = %v, want ErrInvalidBrowserFlow", err)
	}
}

func TestVerifyOTPReturnsResolvedMembership(t *testing.T) {
	pool := authTestPool(t)
	service, err := NewService(
		pool,
		true,
		"abcdef0123456789abcdef0123456789",
		staticPlatformURL("http://localhost"),
	)
	if err != nil {
		t.Fatal(err)
	}
	tenant := tenancy.TenantContext{
		NetworkID: "2", SiteID: "21", Hostname: "myn.atebd.com", PathPrefix: "/", Scope: "site",
	}
	result, err := service.RequestOTP(
		context.Background(), tenant, "admin@atebd.com",
	)
	if err != nil {
		t.Fatal(err)
	}
	session, err := service.VerifyOTP(
		context.Background(),
		tenant,
		OTPVerify{Email: result.Email, Code: result.DevCode, ClientType: ClientTypeMobile},
	)
	if err != nil {
		t.Fatal(err)
	}
	if session.User == nil || !session.User.NetworkMember || session.User.NetworkRole != "administrator" {
		t.Fatalf("VerifyOTP user = %+v, want active administrator membership", session.User)
	}
	t.Cleanup(func() {
		cleanupBrowserTestRows(t, service, tenant, []string{"121"}, []string{session.AccessToken})
	})
}

func TestBrokerOTPAuthenticatesActiveGlobalUser(t *testing.T) {
	pool := authTestPool(t)
	service, err := NewService(
		pool,
		true,
		"fedcba9876543210fedcba9876543210",
		staticPlatformURL("http://localhost"),
	)
	if err != nil {
		t.Fatal(err)
	}
	broker := tenancy.TenantContext{
		NetworkID: "3", SiteID: "31", Hostname: "localhost", PathPrefix: "/", Scope: "site",
	}
	result, err := service.RequestOTP(
		context.Background(), broker, "admin@tecnaa.org",
	)
	if err != nil {
		t.Fatal(err)
	}
	session, err := service.VerifyOTP(
		context.Background(),
		broker,
		OTPVerify{Email: result.Email, Code: result.DevCode, ClientType: ClientTypeWeb},
	)
	if err != nil {
		t.Fatal(err)
	}
	if session.User == nil || session.User.ID != "111" || session.User.NetworkMember ||
		session.User.NetworkRole != "" {
		t.Fatalf("broker VerifyOTP user = %+v, want global user without broker-Network membership", session.User)
	}
	t.Cleanup(func() {
		cleanupBrowserTestRows(t, service, broker, []string{"111"}, []string{session.AccessToken})
	})
}

func TestBrokerAuthorityRejectsSameOriginNonRootSiteContext(t *testing.T) {
	pool := authTestPool(t)
	service, err := NewService(
		pool,
		true,
		"00112233445566778899aabbccddeeff",
		staticPlatformURL("http://localhost"),
	)
	if err != nil {
		t.Fatal(err)
	}
	broker := tenancy.TenantContext{
		NetworkID: "3", SiteID: "31", Hostname: "localhost", PathPrefix: "/", Scope: "site",
	}
	config, err := service.BrowserConfig(context.Background(), broker)
	if err != nil {
		t.Fatal(err)
	}
	if !config.IsBroker {
		t.Fatal("exact root Site context was not identified as the broker")
	}
	nonRoot := tenancy.TenantContext{
		NetworkID:  "3",
		SiteID:     "31",
		Hostname:   "localhost",
		PathPrefix: "/shadow",
		Scope:      "site",
	}
	config, err = service.BrowserConfig(context.Background(), nonRoot)
	if err != nil {
		t.Fatal(err)
	}
	if config.IsBroker {
		t.Fatal("same-origin non-root Site context was identified as the broker")
	}
	result, err := service.RequestOTP(
		context.Background(), nonRoot, "admin@tecnaa.org",
	)
	if err != nil {
		t.Fatal(err)
	}
	if result.DevCode != "" {
		t.Fatal("same-origin non-root Site received global broker OTP authority")
	}
	_, err = service.AuthorizeBrowserFlow(
		context.Background(),
		nonRoot,
		"",
		"https://myn.tecnaa.org/",
		strings.Repeat("A", 43),
		strings.Repeat("B", 43),
	)
	if !errors.Is(err, ErrInvalidBrowserFlow) {
		t.Fatalf("same-origin non-root authorize error = %v, want ErrInvalidBrowserFlow", err)
	}
}

func createAuthorizedTestHandoff(
	t *testing.T,
	service *Service,
	ctx context.Context,
	broker tenancy.TenantContext,
	target tenancy.TenantContext,
	brokerToken string,
) (browserStart, string, string) {
	t.Helper()
	start, err := service.StartBrowserFlow(
		ctx,
		target,
		"https://myn.atebd.com",
		BrowserStartInput{ReturnPath: "/admin"},
	)
	if err != nil {
		t.Fatal(err)
	}
	authorizationURL := mustURL(t, start.Result.AuthorizationURL)
	result, err := service.AuthorizeBrowserFlow(
		ctx,
		broker,
		brokerToken,
		authorizationURL.Query().Get("target_url"),
		authorizationURL.Query().Get("state"),
		authorizationURL.Query().Get("code_challenge"),
	)
	if err != nil {
		t.Fatal(err)
	}
	callback := mustURL(t, result.RedirectURL)
	return start, callback.Query().Get("state"), callback.Query().Get("code")
}

func createTestSession(t *testing.T, service *Service, tenant tenancy.TenantContext, userID string) string {
	t.Helper()
	token, err := generateToken()
	if err != nil {
		t.Fatal(err)
	}
	tx, err := service.repository.transactionWithBroker(context.Background(), tenant, true)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(context.Background()) }()
	if err := service.repository.createSession(
		context.Background(), tx, userID, HashToken(token), ClientTypeWeb, time.Now().UTC().Add(time.Hour),
	); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(context.Background()); err != nil {
		t.Fatal(err)
	}
	return token
}

func cleanupBrowserTestRows(
	t *testing.T,
	service *Service,
	tenant tenancy.TenantContext,
	userIDs []string,
	tokens []string,
) {
	t.Helper()
	ctx := context.Background()
	tx, err := service.repository.transactionWithBroker(ctx, tenant, true)
	if err != nil {
		t.Errorf("cleanup transaction: %v", err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `DELETE FROM otp WHERE purpose = 'session_handoff'`); err != nil {
		t.Errorf("cleanup handoffs: %v", err)
		return
	}
	for _, userID := range userIDs {
		if _, err := tx.Exec(ctx, `SELECT set_config('app.user_id', $1, true)`, userID); err != nil {
			t.Errorf("cleanup user context: %v", err)
			return
		}
		for _, token := range tokens {
			if _, err := tx.Exec(ctx, `DELETE FROM user_session WHERE token_hash = $1`, HashToken(token)); err != nil {
				t.Errorf("cleanup session: %v", err)
				return
			}
		}
	}
	if err := tx.Commit(ctx); err != nil {
		t.Errorf("commit cleanup: %v", err)
	}
}

func expireBrowserHandoff(t *testing.T, service *Service, tenant tenancy.TenantContext, handoffID string) {
	t.Helper()
	ctx := context.Background()
	tx, err := service.repository.transactionWithBroker(ctx, tenant, true)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	command, err := tx.Exec(ctx, `
		UPDATE otp
		SET created_at = NOW() - INTERVAL '2 minutes',
		    expires_at = NOW() - INTERVAL '1 minute'
		WHERE id = $1::BIGINT`, handoffID)
	if err != nil {
		t.Fatal(err)
	}
	if command.RowsAffected() != 1 {
		t.Fatalf("expire handoff %s updated %d rows", handoffID, command.RowsAffected())
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
}

func mustURL(t *testing.T, value string) *url.URL {
	t.Helper()
	parsed, err := url.Parse(value)
	if err != nil {
		t.Fatal(err)
	}
	return parsed
}

func authTestPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("TEST_DATABASE_URL is not configured")
	}
	pool, err := pgxpool.New(context.Background(), databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	if err := pool.Ping(context.Background()); err != nil {
		pool.Close()
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}
