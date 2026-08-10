package tenancy

import (
	"context"
	"errors"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestResolveByAddressUsesCanonicalSiteAddresses(t *testing.T) {
	pool := testPool(t)

	tests := []struct {
		hostname string
		surface  SiteSurface
		siteID   string
	}{
		{hostname: "myn.tecnaa.org", surface: SiteSurfaceMember, siteID: "11"},
		{hostname: "new.tecnaa.org", surface: SiteSurfaceWebsite, siteID: "12"},
		{hostname: "localhost", surface: SiteSurfaceMember, siteID: "31"},
		{hostname: "site-11.alumnicommons.localhost", surface: SiteSurfaceMember, siteID: "11"},
	}

	for _, test := range tests {
		resolved, err := ResolveByAddress(context.Background(), pool, test.hostname, "/")
		if err != nil {
			t.Fatalf("resolve %s: %v", test.hostname, err)
		}
		if resolved.Surface != test.surface || resolved.SiteID != test.siteID {
			t.Fatalf(
				"resolve %s = site %s surface %q, want site %s surface %q",
				test.hostname,
				resolved.SiteID,
				resolved.Surface,
				test.siteID,
				test.surface,
			)
		}
	}
}

func TestResolveByAddressRejectsUnknownHostname(t *testing.T) {
	pool := testPool(t)
	_, err := ResolveByAddress(context.Background(), pool, "not-mapped.invalid", "/")
	if !errors.Is(err, ErrUnknownAddress) {
		t.Fatalf("error = %v, want ErrUnknownAddress", err)
	}
}

func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("TEST_DATABASE_URL is not configured")
	}
	pool, err := pgxpool.New(context.Background(), databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}
