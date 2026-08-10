package authn

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/authz"
	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestCentralAccountsCanAuthenticateFromAnySite(t *testing.T) {
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("TEST_DATABASE_URL is not configured")
	}

	ctx := context.Background()
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	startedAt := time.Now()
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `DELETE FROM auth_session WHERE user_agent = 'integration-test'`)
		_, _ = pool.Exec(ctx, `DELETE FROM auth_sso_ticket WHERE created_at >= $1`, startedAt)
		_, _ = pool.Exec(ctx, `DELETE FROM auth_challenge WHERE created_at >= $1`, startedAt)
	})

	service := NewService(pool, true)
	tenants := []tenancy.TenantContext{
		{
			NetworkID: "1", SiteID: "12", TenantName: "TECN Alumni Association",
			SiteName: "TECNAA Public Site", Domain: "new.tecnaa.org", Scope: "site",
			Surface: tenancy.SiteSurfaceWebsite,
		},
		{
			NetworkID: "2", SiteID: "21", TenantName: "Association of Textile Engineers, Bangladesh",
			SiteName: "ATEB Member Area", Domain: "myn.atebd.com", Scope: "site",
			Surface: tenancy.SiteSurfaceMember,
		},
	}

	for _, email := range []string{"skriaz@live.com", "member@tecnaa.org"} {
		for _, tenant := range tenants {
			request, err := service.RequestOTP(ctx, tenant, email, "127.0.0.1", "integration-test")
			if err != nil {
				t.Fatalf("request OTP for %s from %s: %v", email, tenant.Domain, err)
			}
			if request.DevCode == "" {
				t.Fatalf("request OTP for %s from %s did not return the test code", email, tenant.Domain)
			}

			verified, err := service.VerifyOTP(ctx, tenant, email, request.DevCode, "127.0.0.1", "integration-test")
			if err != nil {
				t.Fatalf("verify OTP for %s from %s: %v", email, tenant.Domain, err)
			}
			if verified.Scope != "account" {
				t.Fatalf("session for %s from %s = scope %q; want account scope", email, tenant.Domain, verified.Scope)
			}
		}
	}
}

func TestCrossDomainSSOTicketIsSingleUseAndAccessRemainsRoleBased(t *testing.T) {
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("TEST_DATABASE_URL is not configured")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	startedAt := time.Now()
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `DELETE FROM auth_session WHERE user_agent = 'sso-integration-test'`)
		_, _ = pool.Exec(ctx, `DELETE FROM auth_sso_ticket WHERE created_at >= $1`, startedAt)
	})

	service := NewService(pool, true)
	source := tenancy.TenantContext{NetworkID: "1", SiteID: "11", TenantName: "TECN Alumni Association", SiteName: "TECNAA Member Area", Domain: "myn.tecnaa.org", PathPrefix: "/", Scope: "site", Surface: tenancy.SiteSurfaceMember}
	target := tenancy.TenantContext{NetworkID: "2", SiteID: "21", TenantName: "Association of Textile Engineers, Bangladesh", SiteName: "ATEB Member Area", Domain: "myn.atebd.com", PathPrefix: "/", Scope: "site", Surface: tenancy.SiteSurfaceMember}

	ticket, err := service.IssueSSOTicket(ctx, source, "112", "https://myn.atebd.com")
	if err != nil {
		t.Fatalf("issue SSO ticket: %v", err)
	}
	exchanged, err := service.ExchangeSSOTicket(ctx, target, ticket.Ticket, "127.0.0.1", "sso-integration-test")
	if err != nil {
		t.Fatalf("exchange SSO ticket: %v", err)
	}
	principal, err := authz.NewDatabaseAuthenticator(pool).Authenticate(ctx, target, exchanged.Token)
	if err != nil {
		t.Fatalf("authenticate exchanged session: %v", err)
	}
	if !principal.Authenticated() || principal.MemberAccess {
		t.Fatalf("principal authenticated=%v member_access=%v; want central login without destination Network access", principal.Authenticated(), principal.MemberAccess)
	}
	if _, err := service.ExchangeSSOTicket(ctx, target, ticket.Ticket, "127.0.0.1", "sso-integration-test"); !errors.Is(err, ErrInvalidSSOTicket) {
		t.Fatalf("second exchange error = %v, want ErrInvalidSSOTicket", err)
	}
}
