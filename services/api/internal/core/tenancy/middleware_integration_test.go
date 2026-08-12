package tenancy

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/gofiber/fiber/v3"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestResolveByURLUsesCanonicalSiteURLs(t *testing.T) {
	pool := testPool(t)
	resolver := NewResolver(pool, nil)

	tests := []struct {
		origin  string
		surface SiteSurface
		siteID  string
	}{
		{origin: "https://myn.tecnaa.org", surface: SiteSurfaceMember, siteID: "11"},
		{origin: "https://new.tecnaa.org", surface: SiteSurfaceWebsite, siteID: "12"},
		{origin: "http://localhost", surface: SiteSurfaceMember, siteID: "31"},
		{origin: "http://site-11.alumnicommons.localhost", surface: SiteSurfaceMember, siteID: "11"},
	}

	for _, test := range tests {
		resolved, err := resolver.ResolveByURL(context.Background(), test.origin, "/")
		if err != nil {
			t.Fatalf("resolve %s: %v", test.origin, err)
		}
		if resolved.Surface != test.surface || resolved.SiteID != test.siteID {
			t.Fatalf(
				"resolve %s = site %s surface %q, want site %s surface %q",
				test.origin,
				resolved.SiteID,
				resolved.Surface,
				test.siteID,
				test.surface,
			)
		}
	}
}

func TestResolveByURLRejectsUnknownURL(t *testing.T) {
	pool := testPool(t)
	resolver := NewResolver(pool, nil)
	_, err := resolver.ResolveByURL(context.Background(), "https://not-mapped.invalid", "/")
	if !errors.Is(err, ErrUnknownSiteURL) {
		t.Fatalf("error = %v, want ErrUnknownSiteURL", err)
	}
}

func TestMiddlewareIgnoresClientTenantURLHeader(t *testing.T) {
	pool := testPool(t)
	app := fiber.New(fiber.Config{
		TrustProxy:       true,
		TrustProxyConfig: fiber.TrustProxyConfig{Proxies: []string{"0.0.0.0"}},
	})
	app.Use(Middleware(NewResolver(pool, nil)))
	app.Get("/api/v1/info", func(c fiber.Ctx) error {
		return c.JSON(c.Locals(LocalKey))
	})
	request := httptest.NewRequest(http.MethodGet, "http://myn.atebd.com/api/v1/info", nil)
	request.Header.Set("X-Forwarded-Proto", "https")
	request.Header.Set("X-Tenant-Domain", "myn.tecnaa.org")
	response, err := app.Test(request)
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	if response.StatusCode != fiber.StatusOK {
		t.Fatalf("status = %d, want %d", response.StatusCode, fiber.StatusOK)
	}
	var tenant TenantContext
	if err := json.NewDecoder(response.Body).Decode(&tenant); err != nil {
		t.Fatal(err)
	}
	if tenant.URL != "https://myn.atebd.com" || tenant.NetworkID != "2" || tenant.SiteID != "21" {
		t.Fatalf("client header selected tenant: %+v", tenant)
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
