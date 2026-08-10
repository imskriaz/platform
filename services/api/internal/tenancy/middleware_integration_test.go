package tenancy

import (
	"context"
	"errors"
	"os"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func TestResolveByDomainUsesNetworkPrimarySite(t *testing.T) {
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

	assertSurface := func(host string, want SiteSurface) {
		t.Helper()
		resolved, resolveErr := ResolveByAddress(ctx, pool, host, "/")
		if resolveErr != nil {
			t.Fatalf("resolve %s: %v", host, resolveErr)
		}
		if resolved.Surface != want {
			t.Fatalf("resolve %s surface = %q, want %q", host, resolved.Surface, want)
		}
	}

	assertSurface("myn.tecnaa.org", SiteSurfaceMember)
	assertSurface("new.tecnaa.org", SiteSurfaceWebsite)
	assertSurface("localhost", SiteSurfaceWebsite)
	assertSurface("new.alumnicommons.com", SiteSurfaceWebsite)

	const alias = "primary-site-alias.test"
	if _, err := pool.Exec(ctx, `DELETE FROM site_domain WHERE LOWER(hostname)=LOWER($1)`, alias); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO site_domain (network_id, site_id, hostname, status, is_primary, verified_at)
		VALUES (1, 11, $1, 'active', false, NOW())`, alias); err != nil {
		t.Fatal(err)
	}
	defer func() { _, _ = pool.Exec(ctx, `DELETE FROM site_domain WHERE hostname=$1`, alias) }()
	assertSurface(alias, SiteSurfaceMember)

	if _, err := pool.Exec(ctx, `UPDATE network SET primary_site_id=12 WHERE entity_id=1`); err != nil {
		t.Fatal(err)
	}
	defer func() { _, _ = pool.Exec(ctx, `UPDATE network SET primary_site_id=11 WHERE entity_id=1`) }()
	assertSurface("myn.tecnaa.org", SiteSurfaceWebsite)
	assertSurface("new.tecnaa.org", SiteSurfaceMember)
}

func TestResolveByDomainRejectsUnknownHostname(t *testing.T) {
	databaseURL := os.Getenv("TEST_DATABASE_URL")
	if databaseURL == "" {
		t.Skip("TEST_DATABASE_URL is not configured")
	}
	pool, err := pgxpool.New(context.Background(), databaseURL)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	_, err = ResolveByAddress(context.Background(), pool, "not-mapped.invalid", "/")
	if !errors.Is(err, ErrUnknownAddress) {
		t.Fatalf("error = %v, want ErrUnknownAddress", err)
	}
}

func TestResolveByAddressUsesLongestMatchingPath(t *testing.T) {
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

	const host = "path-routing.test"
	if _, err := pool.Exec(ctx, `DELETE FROM site_domain WHERE LOWER(hostname)=LOWER($1)`, host); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO site_domain (network_id, site_id, hostname, path_prefix, status, is_primary, verified_at)
		VALUES (1, 12, $1, '/', 'active', false, NOW()),
		       (1, 11, $1, '/alumni', 'active', false, NOW())`, host); err != nil {
		t.Fatal(err)
	}
	defer func() { _, _ = pool.Exec(ctx, `DELETE FROM site_domain WHERE LOWER(hostname)=LOWER($1)`, host) }()

	root, err := ResolveByAddress(ctx, pool, host, "/news")
	if err != nil || root.SiteID != "12" || root.PathPrefix != "/" {
		t.Fatalf("root resolution = %+v, %v", root, err)
	}
	nested, err := ResolveByAddress(ctx, pool, host, "/alumni/admin/sites")
	if err != nil || nested.SiteID != "11" || nested.PathPrefix != "/alumni" {
		t.Fatalf("nested resolution = %+v, %v", nested, err)
	}
}
