package auth

import (
	"context"
	"errors"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/core/tenancy"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestSourceSiteHandoffSecurityContract(t *testing.T) {
	pool := authTestPool(t)
	service := newAuthTestService(t, pool)
	ctx := context.Background()
	source := testTenant("2", "21", "https://myn.atebd.com")
	target := testTenant("1", "11", "https://myn.tecnaa.org")
	sourceToken := createTestSession(t, service, source, "101")
	createdTokens := []string{sourceToken}
	t.Cleanup(func() {
		cleanupBrowserTestRows(t, service, target, []string{"101"}, createdTokens)
	})

	start, authorizeInput := startTestFlow(t, service, ctx, source, target, "/admin")
	if _, err := service.AuthorizeBrowserFlow(ctx, source, "", authorizeInput); !errors.Is(err, ErrBrowserAuthenticationRequired) {
		t.Fatalf("missing source session error = %v, want ErrBrowserAuthenticationRequired", err)
	}

	authorization, err := service.AuthorizeBrowserFlow(ctx, source, sourceToken, authorizeInput)
	if err != nil {
		t.Fatal(err)
	}
	callback := mustURL(t, authorization.Result.RedirectURL)
	if urlOrigin(callback) != target.Origin || callback.Path != "/login" || callback.Query().Get("handoff") != "exchange" {
		t.Fatalf("callback = %s, want target Site /login", callback.String())
	}
	input := BrowserExchangeInput{
		Code:  callback.Query().Get("code"),
		State: callback.Query().Get("state"),
	}
	if _, err := service.ExchangeBrowserFlow(
		ctx,
		target,
		target.Origin,
		start.FlowCookie,
		BrowserExchangeInput{Code: input.Code, State: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"},
	); !errors.Is(err, ErrInvalidBrowserFlow) {
		t.Fatalf("wrong-state error = %v, want ErrInvalidBrowserFlow", err)
	}
	exchange, err := service.ExchangeBrowserFlow(ctx, target, target.Origin, start.FlowCookie, input)
	if err != nil {
		t.Fatal(err)
	}
	createdTokens = append(createdTokens, exchange.SessionToken)
	if exchange.Result.ReturnPath != "/admin" {
		t.Fatalf("return path = %q, want /admin", exchange.Result.ReturnPath)
	}
	resolved, err := service.Session(ctx, target, exchange.SessionToken)
	if err != nil || !resolved.Authenticated || resolved.User == nil || !resolved.User.PlatformAdmin {
		t.Fatalf("target session = %+v, %v; want Platform administrator", resolved, err)
	}
	if _, err := service.ExchangeBrowserFlow(ctx, target, target.Origin, start.FlowCookie, input); !errors.Is(err, ErrInvalidBrowserFlow) {
		t.Fatalf("replay error = %v, want ErrInvalidBrowserFlow", err)
	}
}

func TestBrowserFlowReturnsImmediatelyForAnExistingTargetSession(t *testing.T) {
	pool := authTestPool(t)
	service := newAuthTestService(t, pool)
	ctx := context.Background()
	source := testTenant("2", "21", "https://myn.atebd.com")
	target := testTenant("1", "11", "https://myn.tecnaa.org")
	targetToken := createTestSession(t, service, target, "101")
	t.Cleanup(func() {
		cleanupBrowserTestRows(t, service, target, []string{"101"}, []string{targetToken})
	})

	start, err := service.StartBrowserFlow(
		ctx,
		target,
		target.Origin,
		targetToken,
		BrowserStartInput{SourceURL: source.URL, ReturnPath: "/admin"},
	)
	if err != nil {
		t.Fatal(err)
	}
	if !start.Result.Authenticated || start.Result.AuthorizationURL != "" || start.FlowCookie != "" {
		t.Fatalf("start result = %+v, cookie = %q; want authenticated direct return", start.Result, start.FlowCookie)
	}
}

func TestSourceSiteHandoffRejectsWrongSourceAndTargetAccess(t *testing.T) {
	pool := authTestPool(t)
	service := newAuthTestService(t, pool)
	ctx := context.Background()
	source := testTenant("2", "21", "https://myn.atebd.com")
	wrongSource := testTenant("1", "11", "https://myn.tecnaa.org")
	target := testTenant("1", "12", "https://new.tecnaa.org")
	memberToken := createTestSession(t, service, source, "121")
	t.Cleanup(func() {
		cleanupBrowserTestRows(t, service, target, []string{"121"}, []string{memberToken})
	})

	_, input := startTestFlow(t, service, ctx, source, target, "/")
	if _, err := service.AuthorizeBrowserFlow(ctx, wrongSource, memberToken, input); !errors.Is(err, ErrBrowserAuthenticationRequired) {
		t.Fatalf("wrong-source session error = %v, want ErrBrowserAuthenticationRequired", err)
	}
	if _, err := service.AuthorizeBrowserFlow(ctx, source, memberToken, input); !errors.Is(err, ErrBrowserAccessDenied) {
		t.Fatalf("target membership error = %v, want ErrBrowserAccessDenied", err)
	}
}

func TestSourceSiteHandoffBindsVerifierExpiryAndTarget(t *testing.T) {
	pool := authTestPool(t)
	service := newAuthTestService(t, pool)
	ctx := context.Background()
	source := testTenant("2", "21", "https://myn.atebd.com")
	target := testTenant("1", "11", "https://myn.tecnaa.org")
	wrongTarget := testTenant("2", "21", "https://myn.atebd.com")
	token := createTestSession(t, service, source, "101")
	t.Cleanup(func() {
		cleanupBrowserTestRows(t, service, target, []string{"101"}, []string{token})
	})

	start, input := startTestFlow(t, service, ctx, source, target, "/")
	authorization, err := service.AuthorizeBrowserFlow(ctx, source, token, input)
	if err != nil {
		t.Fatal(err)
	}
	callback := mustURL(t, authorization.Result.RedirectURL)
	exchangeInput := BrowserExchangeInput{Code: callback.Query().Get("code"), State: callback.Query().Get("state")}
	if _, err := service.ExchangeBrowserFlow(ctx, wrongTarget, wrongTarget.Origin, start.FlowCookie, exchangeInput); !errors.Is(err, ErrInvalidBrowserFlow) {
		t.Fatalf("wrong-target error = %v, want ErrInvalidBrowserFlow", err)
	}
	handoffID, _, err := parseHandoffCode(exchangeInput.Code)
	if err != nil {
		t.Fatal(err)
	}
	expireBrowserHandoff(t, service, target, handoffID)
	if _, err := service.ExchangeBrowserFlow(ctx, target, target.Origin, start.FlowCookie, exchangeInput); !errors.Is(err, ErrInvalidBrowserFlow) {
		t.Fatalf("expired error = %v, want ErrInvalidBrowserFlow", err)
	}

	start, input = startTestFlow(t, service, ctx, source, target, "/")
	authorization, err = service.AuthorizeBrowserFlow(ctx, source, token, input)
	if err != nil {
		t.Fatal(err)
	}
	callback = mustURL(t, authorization.Result.RedirectURL)
	flow, err := verifyBrowserFlow(start.FlowCookie, service.otpPepper, time.Now().UTC())
	if err != nil {
		t.Fatal(err)
	}
	flow.Verifier = "CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC"
	tamperedVerifierCookie, err := signBrowserFlow(flow, service.otpPepper)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := service.ExchangeBrowserFlow(
		ctx,
		target,
		target.Origin,
		tamperedVerifierCookie,
		BrowserExchangeInput{Code: callback.Query().Get("code"), State: callback.Query().Get("state")},
	); !errors.Is(err, ErrInvalidBrowserFlow) {
		t.Fatalf("wrong-verifier error = %v, want ErrInvalidBrowserFlow", err)
	}
}

func TestCommonOTPSessionWorksForMemberAndPlatformAdmin(t *testing.T) {
	pool := authTestPool(t)
	service := newAuthTestService(t, pool)
	tenant := testTenant("2", "21", "https://myn.atebd.com")
	tests := []struct {
		name          string
		email         string
		userID        string
		platformAdmin bool
		clientType    ClientType
	}{
		{name: "Network administrator web", email: "admin@atebd.com", userID: "121", clientType: ClientTypeWeb},
		{name: "Platform administrator web", email: "skriaz@live.com", userID: "101", platformAdmin: true, clientType: ClientTypeWeb},
		{name: "Network administrator mobile", email: "admin@atebd.com", userID: "121", clientType: ClientTypeMobile},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			deleteLoginOTPs(t, service, tenant, test.email)
			result, err := service.RequestOTP(context.Background(), tenant, test.email)
			if err != nil {
				t.Fatal(err)
			}
			session, err := service.VerifyOTP(
				context.Background(),
				tenant,
				OTPVerify{Email: result.Email, Code: result.DevCode, ClientType: test.clientType},
			)
			if err != nil {
				t.Fatal(err)
			}
			// A process restart creates a fresh Service while the opaque session remains
			// authoritative in PostgreSQL. Resolve through the fresh instance so this
			// regression test fails if session validity ever depends on process memory.
			restartedService := newAuthTestService(t, pool)
			resolved, err := restartedService.Session(context.Background(), tenant, session.AccessToken)
			if err != nil || !resolved.Authenticated || resolved.User == nil ||
				resolved.User.ID != test.userID || resolved.User.PlatformAdmin != test.platformAdmin {
				t.Fatalf("resolved session = %+v, %v", resolved, err)
			}
			t.Cleanup(func() {
				cleanupBrowserTestRows(t, service, tenant, []string{test.userID}, []string{session.AccessToken})
				deleteLoginOTPs(t, service, tenant, test.email)
			})
		})
	}
}

func startTestFlow(
	t *testing.T,
	service *Service,
	ctx context.Context,
	source tenancy.TenantContext,
	target tenancy.TenantContext,
	returnPath string,
) (browserStart, BrowserAuthorizeInput) {
	t.Helper()
	start, err := service.StartBrowserFlow(
		ctx,
		target,
		target.Origin,
		"",
		BrowserStartInput{SourceURL: source.URL, ReturnPath: returnPath},
	)
	if err != nil {
		t.Fatal(err)
	}
	authorizationURL := mustURL(t, start.Result.AuthorizationURL)
	if urlOrigin(authorizationURL) != source.Origin || authorizationURL.Path != "/login" ||
		authorizationURL.Query().Get("handoff") != "authorize" {
		t.Fatalf("authorization URL = %s, want source Site /login", authorizationURL.String())
	}
	return start, BrowserAuthorizeInput{
		TargetURL:     authorizationURL.Query().Get("target_url"),
		State:         authorizationURL.Query().Get("state"),
		CodeChallenge: authorizationURL.Query().Get("code_challenge"),
	}
}

func newAuthTestService(t *testing.T, pool *pgxpool.Pool) *Service {
	t.Helper()
	service, err := NewService(
		pool,
		tenancy.NewResolver(pool, nil),
		true,
		"0123456789abcdef0123456789abcdef",
	)
	if err != nil {
		t.Fatal(err)
	}
	return service
}

func createTestSession(t *testing.T, service *Service, tenant tenancy.TenantContext, userID string) string {
	t.Helper()
	token, err := generateToken()
	if err != nil {
		t.Fatal(err)
	}
	tx, err := service.repository.transactionWithAuthentication(context.Background(), tenant, true)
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
	tx, err := service.repository.transactionWithAuthentication(ctx, tenant, true)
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

func deleteLoginOTPs(t *testing.T, service *Service, tenant tenancy.TenantContext, email string) {
	t.Helper()
	ctx := context.Background()
	tx, err := service.repository.transactionWithAuthentication(ctx, tenant, true)
	if err != nil {
		t.Errorf("open OTP cleanup transaction: %v", err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `
		DELETE FROM otp
		WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
		  AND purpose = 'login' AND channel_type = 'email'
		  AND LOWER(recipient) = LOWER($3)`, tenant.NetworkID, tenant.SiteID, email); err != nil {
		t.Errorf("delete login OTPs: %v", err)
		return
	}
	if err := tx.Commit(ctx); err != nil {
		t.Errorf("commit OTP cleanup: %v", err)
	}
}

func expireBrowserHandoff(t *testing.T, service *Service, tenant tenancy.TenantContext, handoffID string) {
	t.Helper()
	ctx := context.Background()
	tx, err := service.repository.transactionWithAuthentication(ctx, tenant, true)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `
		UPDATE otp
		SET created_at = NOW() - INTERVAL '2 minutes',
		    expires_at = NOW() - INTERVAL '1 minute'
		WHERE id = $1::BIGINT`, handoffID); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
}

func testTenant(networkID, siteID, siteURL string) tenancy.TenantContext {
	parsed, err := tenancy.ParseAbsoluteSiteURL(siteURL)
	if err != nil {
		panic(err)
	}
	return tenancy.TenantContext{
		NetworkID:  networkID,
		SiteID:     siteID,
		URL:        parsed.URL,
		Origin:     parsed.Origin,
		PathPrefix: parsed.PathPrefix,
		Scope:      "site",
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

func urlOrigin(value *url.URL) string {
	return value.Scheme + "://" + value.Host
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
