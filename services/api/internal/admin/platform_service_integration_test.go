package admin

import (
	"context"
	"errors"
	"os"
	"testing"

	"github.com/alumnicommons/platform/services/api/internal/tenancy"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestPlatformPrimarySiteLifecycle(t *testing.T) {
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("TEST_DATABASE_URL is not configured")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	service := NewService(pool)
	platform := tenancy.TenantContext{
		NetworkID: "3", SiteID: "31", TenantName: "AlumniCommons", SiteName: "AlumniCommons Platform",
		Domain: "localhost", Scope: "platform", Surface: tenancy.SiteSurfaceWebsite, AccountID: "101",
	}

	dashboard, err := service.PlatformDashboard(ctx, platform)
	if err != nil {
		t.Fatal(err)
	}
	if dashboard.NetworkCount < 3 || dashboard.SiteCount < 5 {
		t.Fatalf("unexpected dashboard counts: %+v", dashboard)
	}

	const correlation = "integration-primary-site-network-2"
	defer func() {
		_, _ = pool.Exec(ctx, `UPDATE network SET primary_site_id=21 WHERE entity_id=2`)
		_, _ = pool.Exec(ctx, `DELETE FROM audit_log WHERE correlation_id=$1`, correlation)
	}()

	result, err := service.SetPrimarySite(ctx, platform, "2", PrimarySiteInput{SiteID: "22", CorrelationID: correlation})
	if err != nil {
		t.Fatal(err)
	}
	if result.PrimarySiteID != "22" || result.SurfaceRule != primarySiteSurfaceRule {
		t.Fatalf("unexpected mutation result: %+v", result)
	}

	var primarySiteID int64
	if err := pool.QueryRow(ctx, `SELECT primary_site_id FROM network WHERE entity_id=2`).Scan(&primarySiteID); err != nil {
		t.Fatal(err)
	}
	if primarySiteID != 22 {
		t.Fatalf("primary site = %d, want 22", primarySiteID)
	}

	_, err = service.SetPrimarySite(ctx, platform, "2", PrimarySiteInput{SiteID: "11", CorrelationID: correlation})
	if !errors.Is(err, ErrSiteOutsideNetwork) {
		t.Fatalf("cross-Network error = %v, want ErrSiteOutsideNetwork", err)
	}

	errorsByRequest := make(chan error, 2)
	for _, siteID := range []string{"21", "22"} {
		go func(candidate string) {
			_, changeErr := service.SetPrimarySite(ctx, platform, "2", PrimarySiteInput{SiteID: candidate, CorrelationID: correlation})
			errorsByRequest <- changeErr
		}(siteID)
	}
	for range 2 {
		if changeErr := <-errorsByRequest; changeErr != nil {
			t.Fatalf("concurrent primary-Site change: %v", changeErr)
		}
	}
	if err := pool.QueryRow(ctx, `SELECT primary_site_id FROM network WHERE entity_id=2`).Scan(&primarySiteID); err != nil {
		t.Fatal(err)
	}
	if primarySiteID != 21 && primarySiteID != 22 {
		t.Fatalf("concurrent final primary site = %d, want 21 or 22", primarySiteID)
	}
}
