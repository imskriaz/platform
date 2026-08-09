package authn

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestPlatformAdministratorCanAuthenticateFromAnySite(t *testing.T) {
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
		_, _ = pool.Exec(ctx, `DELETE FROM auth_session WHERE account_id = 101 AND user_agent = 'integration-test'`)
		_, _ = pool.Exec(ctx, `DELETE FROM auth_challenge WHERE created_at >= $1 AND user_identity_id = (
			SELECT id FROM user_identity WHERE identity_type = 'email' AND identifier = 'skriaz@live.com'
		)`, startedAt)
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

	for _, tenant := range tenants {
		request, err := service.RequestOTP(ctx, tenant, "skriaz@live.com", "127.0.0.1", "integration-test")
		if err != nil {
			t.Fatalf("request OTP from %s: %v", tenant.Domain, err)
		}
		if request.DevCode == "" {
			t.Fatalf("request OTP from %s did not return the test code", tenant.Domain)
		}

		verified, err := service.VerifyOTP(ctx, tenant, "skriaz@live.com", request.DevCode, "127.0.0.1", "integration-test")
		if err != nil {
			t.Fatalf("verify OTP from %s: %v", tenant.Domain, err)
		}
		if verified.Scope != "platform" || verified.NetworkID != "" {
			t.Fatalf("session from %s = scope %q, Network %q; want Platform scope", tenant.Domain, verified.Scope, verified.NetworkID)
		}
	}
}
