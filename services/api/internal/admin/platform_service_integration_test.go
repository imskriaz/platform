package admin

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strconv"
	"testing"
	"time"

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
		Domain: "localhost", PathPrefix: "/", Scope: "platform", Surface: tenancy.SiteSurfaceWebsite, AccountID: "101",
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

func TestPlatformSiteCanMoveBetweenNetworksWithoutDuplicatingAccount(t *testing.T) {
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
		Domain: "localhost", PathPrefix: "/", Scope: "platform", Surface: tenancy.SiteSurfaceWebsite, AccountID: "101",
	}
	suffix := strconv.FormatInt(time.Now().UnixNano(), 36)
	email := fmt.Sprintf("site-move-%s@example.test", suffix)
	address := fmt.Sprintf("move-%s.example.test", suffix)
	correlation := "integration-site-move-" + suffix

	created, err := service.CreatePlatformSite(ctx, platform, CreatePlatformSiteInput{
		NetworkID: "1", Name: "Movable Site", Slug: "move-" + suffix,
		SiteAddress: address, AdminEmail: email, DefaultLocale: "en", CorrelationID: correlation,
	})
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		var accountID int64
		_ = pool.QueryRow(ctx, `SELECT entity_id FROM account WHERE email=$1`, email).Scan(&accountID)
		_, _ = pool.Exec(ctx, `ALTER TABLE audit_log DISABLE TRIGGER audit_log_immutable`)
		_, _ = pool.Exec(ctx, `DELETE FROM audit_log WHERE correlation_id=$1 OR site_id=$2::bigint`, correlation, created.ID)
		_, _ = pool.Exec(ctx, `ALTER TABLE audit_log ENABLE TRIGGER audit_log_immutable`)
		_, _ = pool.Exec(ctx, `DELETE FROM role_assignment WHERE role_id IN (SELECT id FROM role WHERE site_id=$1::bigint)`, created.ID)
		_, _ = pool.Exec(ctx, `DELETE FROM role WHERE site_id=$1::bigint`, created.ID)
		_, _ = pool.Exec(ctx, `DELETE FROM site_domain WHERE site_id=$1::bigint`, created.ID)
		_, _ = pool.Exec(ctx, `DELETE FROM site WHERE entity_id=$1::bigint`, created.ID)
		_, _ = pool.Exec(ctx, `DELETE FROM entity WHERE id=$1::bigint`, created.ID)
		if accountID != 0 {
			_, _ = pool.Exec(ctx, `DELETE FROM membership WHERE account_id=$1`, accountID)
			_, _ = pool.Exec(ctx, `DELETE FROM account WHERE entity_id=$1`, accountID)
			_, _ = pool.Exec(ctx, `DELETE FROM entity WHERE id=$1`, accountID)
		}
	}()

	_, err = service.UpdatePlatformSite(ctx, platform, created.ID, UpdatePlatformSiteInput{
		NetworkID: "2", Name: "Movable Site", Slug: "move-" + suffix,
		SiteAddress: address, Status: "active", DefaultLocale: "en", CorrelationID: correlation,
	})
	if err != nil {
		t.Fatal(err)
	}

	var siteNetworkID, entityNetworkID, domainNetworkID int64
	if err := pool.QueryRow(ctx, `
		SELECT s.network_id, e.network_id, d.network_id
		FROM site s
		JOIN entity e ON e.id=s.entity_id
		JOIN site_domain d ON d.site_id=s.entity_id AND d.is_primary
		WHERE s.entity_id=$1::bigint`, created.ID).Scan(&siteNetworkID, &entityNetworkID, &domainNetworkID); err != nil {
		t.Fatal(err)
	}
	if siteNetworkID != 2 || entityNetworkID != 2 || domainNetworkID != 2 {
		t.Fatalf("moved ownership = Site %d, entity %d, address %d; want Network 2", siteNetworkID, entityNetworkID, domainNetworkID)
	}

	var accountCount, assignmentCount int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM account WHERE email=$1`, email).Scan(&accountCount); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `
		SELECT COUNT(*)
		FROM role_assignment ra
		JOIN role r ON r.id=ra.role_id
		JOIN membership m ON m.id=ra.membership_id
		JOIN account a ON a.entity_id=ra.account_id
		WHERE r.site_id=$1::bigint AND r.network_id=2 AND m.network_id=2 AND a.email=$2`, created.ID, email).Scan(&assignmentCount); err != nil {
		t.Fatal(err)
	}
	if accountCount != 1 || assignmentCount != 1 {
		t.Fatalf("central accounts=%d moved access assignments=%d; want 1 and 1", accountCount, assignmentCount)
	}
}
